import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  findSimulator,
  fixIPhoneStatusBar,
  IPhone,
  openButtonOf,
} from '../../../src/picture/phone/iphone.js';
import { MaestroDriver } from '../../../src/picture/phone/maestro.js';
import type { Shell } from '../../../src/picture/phone/shell.js';
import { parseHierarchy, XcodeDriver } from '../../../src/picture/phone/xcode.js';

const target = { device: 'iPhone 18 Pro', app: 'com.example.chat', url: 'example://' };
const maestro = fileURLToPath(new URL('./fake-maestro.mjs', import.meta.url));
const xcode = fileURLToPath(new URL('./fake-xcode.mjs', import.meta.url));
const newLog = (): string => join(mkdtempSync(join(tmpdir(), 'driver-')), 'log');

function fakeMac(simulators: { name: string; udid: string; state: string }[]): {
  run: Shell;
  asked: string[];
} {
  const asked: string[] = [];
  return {
    asked,
    run: async (command, args) => {
      const question = [command, ...args].join(' ');
      asked.push(question);
      if (question.includes('list devices')) {
        return Promise.resolve(Buffer.from(JSON.stringify({ devices: { iOS: simulators } })));
      }
      if (question.includes('terminate')) throw new Error('found nothing to terminate');
      if (question.includes('screenshot')) writeFileSync(args.at(-1) ?? '', 'a picture');
      return Promise.resolve(Buffer.alloc(0));
    },
  };
}
const booted = { name: 'iPhone 18 Pro', udid: 'AAAA', state: 'Booted' };

describe('an iPhone with Maestro', () => {
  it('opens a link, says yes to iOS, and finds and touches things', async () => {
    const log = newLog();
    const mac = fakeMac([booted]);
    const options = { target, version: 'after', timeout: 50 } as const;
    const phone = await IPhone.start(options, mac.run, (driver) =>
      MaestroDriver.start(driver, [process.execPath, maestro, log]),
    );
    try {
      expect(phone.size).toEqual({ width: 402, height: 874 });
      await phone.open('chat?messages=60');
      expect(mac.asked.slice(-1)).toEqual(['xcrun simctl openurl AAAA example://chat?messages=60']);
      // The button, and not the word in it. A switch goes by its name and not by how it is.
      expect(await phone.find({ text: 'Send' })).toMatchObject({ width: 362 });
      expect(await phone.find({ text: 'Notifications' })).toMatchObject({ y: 600 });
      await phone.run({ drag: { from: ['50%', '25%'], to: ['50%', '75%'] } });
      const { boxes, image } = await phone.capture([{ id: 'send' }]);
      expect(boxes).toEqual([{ x: 20, y: 700, width: 362, height: 40 }]);
      expect(image.toString()).toBe('a picture');
      expect(mac.asked.at(-1)).toMatch(/^xcrun simctl io AAAA screenshot --type=png \/.+\.png$/);
      await expect(phone.run({ waitFor: { id: 'gone' } })).rejects.toThrow(
        /iphone after: before going on, the id "gone" never showed up/,
      );
    } finally {
      await phone.close();
    }
    const flows = readFileSync(log, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as { arguments: { device_id: string; yaml?: string } });
    expect(flows.every((flow) => flow.arguments.device_id === 'AAAA')).toBe(true);
    expect(flows.flatMap((flow) => flow.arguments.yaml ?? [])).toEqual([
      'appId: com.example.chat\n---\n- {"tapOn":{"point":"275,420"}}\n',
      'appId: com.example.chat\n---\n- {"swipe":{"start":"201,219","end":"201,656","duration":400}}\n',
    ]);
  });
});

describe('Maestro', () => {
  const start = (...args: string[]): Promise<MaestroDriver> =>
    MaestroDriver.start({ udid: 'AAAA', app: 'app' }, args);

  it('says why a command failed', async () => {
    const driver = await start(process.execPath, maestro, newLog());
    await expect(driver.type('fails', '')).rejects.toThrow('No such field');
    await driver.close();
  });

  it('says when it is too old, or not there', async () => {
    await expect(start(process.execPath, maestro, newLog(), 'run')).rejects.toThrow(
      /doesn't have inspect_screen: it takes 2.13/,
    );
    await expect(start('/nowhere/maestro')).rejects.toThrow(/needs Maestro, and Java/);
  });
});

describe('an iPhone with Xcode', () => {
  type Call = { name: string; arguments: Record<string, string> };
  const callsIn = (log: string): Call[] =>
    readFileSync(log, 'utf8')
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as Call);
  const startDriver = (log: string, ...mode: string[]): Promise<XcodeDriver> =>
    XcodeDriver.start({ udid: 'AAAA', app: target.app }, [process.execPath, xcode, log, ...mode]);

  it('opens a link, says yes to iOS, and types over what a field said', async () => {
    const log = newLog();
    const mac = fakeMac([booted]);
    const options = { target, version: 'after', timeout: 500 } as const;
    const phone = await IPhone.start(options, mac.run, (driver) =>
      XcodeDriver.start(driver, [process.execPath, xcode, log]),
    );
    await phone.open('chat?messages=60');
    // So long that it comes cut, and that it can't be erased at once.
    const long = 'Mañana llevo el carbón, ¿alguien trae hielo? '.repeat(5);
    await phone.run({ fill: { id: 'field' }, value: long });
    await phone.run({ fill: { id: 'field' }, value: 'Short' });
    expect(await phone.find({ text: 'Short' })).toMatchObject({ x: 12, width: 330 });
    // The button, and not the word in it.
    await phone.run({ click: { text: 'Send' } });
    await phone.run({ drag: { from: ['50%', '25%'], to: ['50%', '75%'], ms: 480 } });
    await phone.close();
    const calls = callsIn(log);
    const orders = calls.flatMap((call) => call.arguments['interactionCommand'] ?? []);
    expect(orders[0]).toBe('t 275 474');
    expect(orders).toContain('sender keyboard kbd Short');
    expect(orders.some((order) => order.includes('Ma\\u{00f1}ana'))).toBe(true);
    expect(orders.slice(-2)).toEqual(['t 372 521', 't 201 219 f 201 656 0.48']);
    // It lets go of the phone at the end.
    expect(calls.at(-1)?.name).toBe('DeviceInteractionEndSession');
  });

  it('has Xcode ask for permission the first time, with an empty project', async () => {
    const log = newLog();
    const lines: string[] = [];
    const driver = await XcodeDriver.start(
      { udid: 'AAAA', app: target.app, log: (line) => lines.push(line) },
      [process.execPath, xcode, log, 'unapproved'],
    );
    await driver.close();
    expect(lines).toEqual([expect.stringMatching(/Xcode is asking on your screen/)]);
    const names = callsIn(log).map((call) => call.name.replace('DeviceInteraction', ''));
    expect(names).toEqual([
      'StartSession',
      'XcodeOpenWorkspace',
      'XcodeCloseWorkspace',
      'StartSession',
      'EndSession',
    ]);
    await expect(startDriver(newLog(), 'unapproved-no')).rejects.toThrow(
      /has not given permission.*The user said no.*driver: 'maestro'/,
    );
  });

  it('takes the phone back from a run that died, and from nobody else', async () => {
    const log = newLog();
    // No process has this number.
    const dead = 'annotated-screenshots 99999999 1';
    await (await startDriver(log, 'held', dead)).close();
    expect(callsIn(log)[1]).toEqual({
      name: 'DeviceInteractionEndSession',
      arguments: { interactionSessionKey: dead },
    });
    for (const other of [`annotated-screenshots ${process.ppid} 1`, 'Verify Login Flow']) {
      await expect(startDriver(newLog(), 'held', other)).rejects.toThrow(
        `something else is using this simulator through Xcode: "${other}"`,
      );
    }
  });

  it('says what to do with an older Xcode, or with none', async () => {
    const instead = /Xcode 27 or newer, or driver: 'maestro'/;
    await expect(startDriver(newLog(), 'old')).rejects.toThrow(instead);
    const nowhere = XcodeDriver.start({ udid: 'AAAA', app: 'app' }, ['/nowhere/xcrun']);
    await expect(nowhere).rejects.toThrow(instead);
  });
});

describe('parseHierarchy', () => {
  const read = (...lines: string[]): ReturnType<typeof parseHierarchy>['children'] =>
    parseHierarchy(lines.join('\n')).children;
  const size = '{{1.0, 2.5}, {30.0, 40.0}}';
  const hit = 'hitPoint: {16.0, 22.5}';

  it('reads texts with quotes, commas and line breaks, which come as they are', () => {
    const says = "It's 'quoted', label: 'no', and {1, 2}";
    expect(read(`StaticText, ${size}, label: '${says}', ${hit}`)).toEqual([
      { text: says, box: { x: 1, y: 2.5, width: 30, height: 40 }, children: [] },
    ]);
    const [first, second] = read(
      `StaticText, ${size}, identifier: 'note', label: 'One`,
      `two, and three', ${hit}`,
      `Button, ${size}, label: 'Next', Selected, ${hit}`,
    );
    expect(first).toMatchObject({ id: 'note', text: 'One\ntwo, and three' });
    expect(second).toMatchObject({ text: 'Next', kind: 'button' });
  });

  it('tells what a field says from what it asks for', () => {
    const field = `TextField, ${size}, identifier: 'field', placeholderValue: 'Type here'`;
    expect(read(`${field}, ${hit}`)[0]).toMatchObject({ text: 'Type here', isEmpty: true });
    const [full] = read(`${field}, value: Hello, World, Keyboard Focused, ${hit}`);
    expect(full).toMatchObject({ text: 'Hello, World', isFocused: true });
    expect(full).not.toHaveProperty('isEmpty');
    // How a switch is, is not its name.
    expect(read(`Switch, ${size}, label: 'Alerts', value: 1, ${hit}`)[0]?.text).toBe('Alerts');
  });

  it('puts each element inside the one it belongs to', () => {
    const [bar, next] = read(
      `NavigationBar, ${size}, identifier: 'Trip', ${hit}`,
      ` Other, ${size}, ${hit}`,
      `  StaticText, ${size}, label: 'Trip', ${hit}`,
      `Keyboard, ${size}, ${hit}`,
    );
    expect(bar).toMatchObject({ kind: 'bar', children: [{ children: [{ text: 'Trip' }] }] });
    expect(next).toMatchObject({ kind: 'keyboard', children: [] });
  });
});

describe('what iOS asks', () => {
  const question = readFileSync(new URL('./lists/iphone-question.txt', import.meta.url), 'utf8');
  const answer = (file: string): ReturnType<typeof openButtonOf> =>
    openButtonOf(parseHierarchy(file), target.app);

  it('gets a yes when it is about the link, in any language', () => {
    expect(answer(question)).toEqual({ x: 205, y: 450, width: 140, height: 48 });
    const spanish = question
      .replaceAll('Open in “Chat”?', '¿Abrir en “Chat”?')
      .replaceAll("'Open'", "'Abrir'");
    expect(answer(spanish)).toMatchObject({ x: 205 });
  });

  it('gets no answer when it is about anything else', () => {
    expect(
      answer(question.replaceAll('Open in “Chat”?', '“Chat” Would Like to Send You Notifications')),
    ).toBeUndefined();
    // About the location, with the app already there.
    const location = question.replaceAll('Open in “Chat”?', 'Allow “Chat” to use your location?');
    const app = `------------------------\nApplication bundle identifier: ${target.app}\nApplication, pid: 2, label: 'Chat'`;
    expect(answer(`${location}\n${app}`)).toBeUndefined();
  });
});

describe('which simulator', () => {
  it.each([
    [[], /there is no simulator named "iPhone 18 Pro"/],
    [[{ ...booted, state: 'Shutdown' }], /is off. Start it first: xcrun simctl boot/],
    [
      [booted, { ...booted, udid: 'BBBB' }],
      /2 simulators named .* are on. Write its id: AAAA, BBBB/,
    ],
  ])('is not chosen for you: %#', async (simulators, message) => {
    await expect(findSimulator('iPhone 18 Pro', fakeMac(simulators).run)).rejects.toThrow(message);
  });

  it('can be named by its id', async () => {
    expect(await findSimulator('AAAA', fakeMac([booted]).run)).toBe('AAAA');
  });
});

describe('the status bar', () => {
  it('is cleared at the end', async () => {
    const mac = fakeMac([booted]);
    await (
      await fixIPhoneStatusBar(target, '9:41', mac.run)
    )();
    expect(mac.asked[1]).toMatch(/^xcrun simctl status_bar AAAA override --time 9:41 /);
    expect(mac.asked[2]).toBe('xcrun simctl status_bar AAAA clear');
  });
});
