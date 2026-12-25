/**
 * Stands in for `maestro mcp`: one line in, one line out. First there is only
 * the question of iOS about the link, until something touches "Open".
 */
import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const [log, tools = 'run,inspect_screen'] = process.argv.slice(2);
const abbreviations = {
  b: 'bounds',
  txt: 'text',
  rid: 'resource-id',
  a11y: 'accessibilityText',
  val: 'value',
  c: 'children',
};
const question = [
  { b: '[0,0][402,874]', a11y: ' ' },
  { b: '[60,300][340,360]', a11y: 'Open in “Chat”?' },
  { b: '[210,400][340,440]', a11y: 'Open' },
];
const app = [
  {
    b: '[0,0][402,874]',
    a11y: 'Chat',
    c: [
      {
        b: '[20,700][382,740]',
        a11y: 'Send',
        rid: 'send',
        c: [{ b: '[180,710][220,730]', a11y: 'Send' }],
      },
      { b: '[20,600][382,640]', a11y: 'Notifications', txt: 'off', val: 'off' },
      { b: '[390,0][402,874]', a11y: 'Vertical scroll bar, 3 pages' },
    ],
  },
];
let isOpen = false;

const answer = (id, result) => console.log(JSON.stringify({ jsonrpc: '2.0', id, result }));
console.log('A new version of Maestro is available');
createInterface(process.stdin).on('line', (line) => {
  const { id, method, params } = JSON.parse(line);
  if (method === 'initialize') answer(id, { capabilities: {} });
  if (method === 'tools/list') answer(id, { tools: tools.split(',').map((name) => ({ name })) });
  if (method !== 'tools/call') return;
  appendFileSync(log, `${JSON.stringify(params)}\n`);
  let text = JSON.stringify({ success: true });
  if (params.name === 'inspect_screen') {
    text = JSON.stringify({ ui_schema: { abbreviations }, elements: isOpen ? app : question });
  } else if (params.arguments.yaml.includes('275,420')) isOpen = true;
  else if (params.arguments.yaml.includes('fails'))
    text = JSON.stringify({ success: false, error: 'No such field' });
  answer(id, { content: [{ type: 'text', text }] });
});
