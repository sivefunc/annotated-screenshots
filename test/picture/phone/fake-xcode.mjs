/**
 * Stands in for `xcrun mcpbridge`: the question of iOS about the link first, and
 * after saying yes, a screen with a field. As the real one, it cuts what a long
 * field says, and leaves what is on the screen in a file.
 */
import { appendFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const [log, mode = '', detail = ''] = process.argv.slice(2);
const folder = mkdtempSync(join(tmpdir(), 'fake-xcode-'));
const question = readFileSync(new URL('./lists/iphone-question.txt', import.meta.url), 'utf8');
let isApproved = !mode.startsWith('unapproved');
let holder = mode === 'held' ? detail : undefined;
let isOpen = false;
let isTyping = false;
let says = '';
let looks = 0;

function screen() {
  if (!isOpen) return question;
  const value =
    says === '' ? '' : `, value: ${says.length > 19 ? `${says.slice(0, 18)}...` : says}`;
  return `Device orientation: Portrait
------------------------
Application bundle identifier: com.example.chat
Application, pid: 1, label: 'Chat'
 Window, {{0.0, 0.0}, {402.0, 874.0}}, hitPoint: {201.0, 437.0}
  TextField, {{12.0, 504.0}, {330.0, 34.0}}, identifier: 'field', placeholderValue: 'Type here'${value}${isTyping ? ', Keyboard Focused' : ''}, hitPoint: {177.0, 521.0}
  Button, {{354.0, 504.0}, {36.0, 34.0}}, identifier: 'send', label: 'Send', hitPoint: {372.0, 521.0}
   StaticText, {{354.0, 512.0}, {36.0, 18.0}}, label: 'Send', hitPoint: {372.0, 521.0}`;
}

function act(order = '') {
  if (order.startsWith('t 275 474')) isOpen = true;
  if (/^t \d+ 521/.test(order)) isTyping = true;
  const typed = /kbd (.*)$/s.exec(order)?.[1];
  if (typed === undefined) return;
  for (const [, code, letter] of typed.matchAll(/\\u\{([\da-f]+)\}|(.)/gs)) {
    if (code === '0008') says = says.slice(0, -1);
    else says += letter ?? String.fromCodePoint(Number.parseInt(code, 16));
  }
}

const send = (id, result) => console.log(JSON.stringify({ jsonrpc: '2.0', id, result }));
const reply = (id, value) => send(id, { content: [{ type: 'text', text: JSON.stringify(value) }] });
const refuse = (id, data) =>
  send(id, {
    isError: true,
    content: [{ type: 'text', text: JSON.stringify({ type: 'error', data }) }],
  });
const tools = ['StartSession', 'Synthesize', 'EndSession'].map(
  (name) => `DeviceInteraction${name}`,
);

createInterface(process.stdin).on('line', (line) => {
  const { id, method, params } = JSON.parse(line);
  if (method === 'initialize') send(id, { capabilities: {} });
  if (method === 'tools/list') {
    send(id, { tools: (mode === 'old' ? ['BuildProject'] : tools).map((name) => ({ name })) });
  }
  if (method !== 'tools/call') return;
  appendFileSync(log, `${JSON.stringify(params)}\n`);
  const { name, arguments: args } = params;
  if (name === 'XcodeOpenWorkspace') {
    if (mode === 'unapproved-no') return refuse(id, 'The user said no.');
    isApproved = true;
    return reply(id, { workspaceIdentifier: 'workspace1' });
  }
  if (name === 'XcodeCloseWorkspace') return reply(id, {});
  if (name === tools[0]) {
    if (!isApproved) {
      const text =
        "This agent isn't approved to use Xcode's tools yet. Call XcodeOpenWorkspace first";
      return send(id, { isError: true, content: [{ type: 'text', text }] });
    }
    if (holder !== undefined) {
      return refuse(
        id,
        `The target device is already in use by a different session with key '${holder}'. Stop it first.`,
      );
    }
    holder = args.sessionIdentifier;
    return reply(id, { interactionSessionKey: holder });
  }
  if (name === tools[2]) {
    if (args.interactionSessionKey === holder) holder = undefined;
    return reply(id, { userMessage: 'Session stopped' });
  }
  act(args.interactionCommand);
  const hierarchyPath = join(folder, `${++looks}-hierarchy.txt`);
  // Now and then, the real one leaves it empty.
  writeFileSync(hierarchyPath, looks % 5 === 0 ? '' : screen());
  reply(id, { hierarchyPath, screenshotPath: '', thumbnailScreenshotPath: '', logsPath: '' });
});
