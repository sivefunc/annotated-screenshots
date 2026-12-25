import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { findSimulator, fixIPhoneStatusBar, IPhone } from '../../../src/picture/phone/iphone.js';
import { Maestro } from '../../../src/picture/phone/maestro.js';
import type { Shell } from '../../../src/picture/phone/shell.js';

const target = { device: 'iPhone 18 Pro', app: 'com.example.chat', url: 'example://' };
const server = fileURLToPath(new URL('./fake-maestro.mjs', import.meta.url));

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

describe('IPhone', () => {
  it('opens a link, says yes to iOS, and finds and touches things', async () => {
    const log = join(mkdtempSync(join(tmpdir(), 'maestro-')), 'log');
    const mac = fakeMac([booted]);
    const options = { target, version: 'after', timeout: 50 } as const;
    const phone = await IPhone.start(options, mac.run, [process.execPath, server, log]);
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
  const log = join(mkdtempSync(join(tmpdir(), 'maestro-')), 'log');

  it('says why a command failed', async () => {
    const maestro = await Maestro.start('AAAA', [process.execPath, server, log]);
    await expect(maestro.run('app', [{ inputText: 'fails' }])).rejects.toThrow('No such field');
    await maestro.close();
  });

  it('says when it is too old, or not there', async () => {
    await expect(Maestro.start('AAAA', [process.execPath, server, log, 'run'])).rejects.toThrow(
      /doesn't have inspect_screen: it takes 2.13/,
    );
    await expect(Maestro.start('AAAA', ['/nowhere/maestro'])).rejects.toThrow(
      /an iPhone needs Maestro, and Java/,
    );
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
