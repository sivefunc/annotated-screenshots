import { describe, expect, it } from 'vitest';

import { Android, fixAndroidStatusBar, parseDump } from '../../../src/picture/phone/android.js';
import type { Shell } from '../../../src/picture/phone/shell.js';

const target = { device: 'emulator-5554', app: 'com.example.chat', url: 'example://' };

const node = (attributes: string, inside = ''): string =>
  `<node index="0" ${attributes}>${inside}</node>`;
const screen = (inside: string): string =>
  `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation="0">${node('text="" resource-id="android:id/content" content-desc="" bounds="[0,0][1080,2400]"', inside)}</hierarchy>UI hierchary dumped to: /dev/tty`;
const field = node(
  'text="Hello &amp; bye" resource-id="field" content-desc="" bounds="[40,1000][1040,1120]"',
);
const button = node(
  'text="" resource-id="com.example.chat:id/send" content-desc="Send&#10;now" bounds="[900,2200][1040,2340]"',
);

/** A phone that answers what the test says, and remembers what it was asked. */
function fakePhone(answers: Record<string, string | (() => string)> = {}): {
  run: Shell;
  asked: string[];
} {
  const asked: string[] = [];
  const known: Record<string, string | (() => string)> = {
    'get-state': 'device\n',
    'shell wm size': 'Physical size: 1440x3200\nOverride size: 1080x2400\n',
    'exec-out uiautomator dump /dev/tty': screen(field + button),
    'exec-out screencap -p': 'a picture',
    'shell settings get global sysui_demo_allowed': 'null\n',
    ...answers,
  };
  return {
    asked,
    run: async (command, args) => {
      expect([command, ...args.slice(0, 2)]).toEqual(['adb', '-s', target.device]);
      const question = args.slice(2).join(' ');
      asked.push(question);
      const answer = known[question] ?? '';
      return Promise.resolve(Buffer.from(typeof answer === 'string' ? answer : answer()));
    },
  };
}

const start = async (phone: { run: Shell }): Promise<Android> =>
  Android.start({ target, version: 'before', timeout: 50 }, phone.run);

describe('parseDump', () => {
  it('reads what it says, its id without the package, and where it is', () => {
    const [content] = parseDump(screen(field + button)).children;
    expect(content).toMatchObject({ id: 'content', box: { width: 1080, height: 2400 } });
    expect(content?.children).toEqual([
      {
        id: 'field',
        text: 'Hello & bye',
        box: { x: 40, y: 1000, width: 1000, height: 120 },
        children: [],
      },
      {
        id: 'send',
        text: 'Send\nnow',
        box: { x: 900, y: 2200, width: 140, height: 140 },
        children: [],
      },
    ]);
  });

  it('reads the ones that close themselves', () => {
    const root = parseDump('<hierarchy><node text="A"><node text="B" /></node><node text="C" />');
    expect(root.children.map(({ text }) => text)).toEqual(['A', 'C']);
    expect(root.children[0]?.children[0]?.text).toBe('B');
  });
});

describe('Android', () => {
  it('opens a link from nothing, with quotes for its shell', async () => {
    const phone = fakePhone();
    const android = await start(phone);
    expect(android.size).toEqual({ width: 1080, height: 2400 });
    await android.open("chat?messages=60&who=o'neil");
    expect(phone.asked.slice(-2)).toEqual([
      "shell am force-stop 'com.example.chat'",
      `shell am start -W -a android.intent.action.VIEW -d 'example://chat?messages=60&who=o'\\''neil' 'com.example.chat'`,
    ]);
  });

  it('touches the middle of things, and drags in percentages of the screen', async () => {
    const phone = fakePhone();
    const android = await start(phone);
    await android.run({ click: { text: 'send now' } });
    await android.run({ drag: { from: ['38%', '33%'], to: ['38%', '73%'], ms: 480, times: 2 } });
    expect(phone.asked).toContain('shell input tap 970 2270');
    const swipes = phone.asked.filter((question) => question.includes('swipe'));
    expect(swipes).toEqual([
      'shell input swipe 410 792 410 1752 480',
      'shell input swipe 410 792 410 1752 480',
    ]);
  });

  it('erases what a field says before typing, and checks what it says after', async () => {
    let says = 'Hello &amp; bye';
    const phone = fakePhone({
      'exec-out uiautomator dump /dev/tty': () =>
        // What is around the field starts at the same point, and says nothing.
        screen(
          node(
            'text="" resource-id="footer" content-desc="" bounds="[40,1000][1080,1120]"',
            field.replace('Hello &amp; bye', says),
          ),
        ),
      "shell input text 'two%swords'": () => {
        says = 'two words';
        return '';
      },
      "shell input text 'more'": () => {
        says = 'two wordsmore';
        return '';
      },
    });
    const android = await start(phone);
    await android.run({ fill: { id: 'field' }, value: 'two words' });
    const erase = Array.from({ length: 'Hello & bye'.length + 1 }, () => '67').join(' ');
    expect(phone.asked.slice(-4, -1)).toEqual([
      'shell input tap 540 1060',
      `shell input keyevent 123 ${erase}`,
      "shell input text 'two%swords'",
    ]);
    await expect(android.run({ fill: { id: 'field' }, value: 'more' })).rejects.toThrow(
      /"more" was typed in the id "field", and it says "two wordsmore"/,
    );
    await expect(android.run({ fill: { id: 'field' }, value: 'ignored' })).rejects.toThrow(
      /and it says "two wordsmore"/,
    );
    await expect(android.run({ fill: { id: 'field' }, value: 'ñandú' })).rejects.toThrow(
      /adb can only type plain letters/,
    );
  });

  it('looks for something down to the end of a list, and then up', async () => {
    // Five screens, and it starts on the last one.
    let at = 4;
    const phone = fakePhone({
      'exec-out uiautomator dump /dev/tty': () =>
        screen(node(`text="Screen ${at}" content-desc="" bounds="[0,300][1080,400]"`)),
      'shell input swipe 540 1680 540 840 500': () => {
        at = Math.min(4, at + 1);
        return '';
      },
      'shell input swipe 540 840 540 1680 500': () => {
        at = Math.max(0, at - 1);
        return '';
      },
    });
    const android = await start(phone);
    await android.run({ scrollTo: { text: 'Screen 1' } });
    expect(at).toBe(1);
    await expect(android.run({ scrollTo: { text: 'Screen 9' } })).rejects.toThrow(
      /the text "Screen 9" is not there to scroll to/,
    );
  });

  it('starts over when the screen changes while its picture is being taken', async () => {
    let asked = 0;
    // The third list, the one after the first picture, is different.
    const phone = fakePhone({
      'exec-out uiautomator dump /dev/tty': () => screen(++asked < 3 ? field : field + button),
    });
    const android = await start(phone);
    const { boxes } = await android.capture([{ id: 'send' }]);
    expect(boxes).toEqual([{ x: 900, y: 2200, width: 140, height: 140 }]);
    expect(phone.asked.filter((question) => question.includes('screencap'))).toHaveLength(2);
  });

  it('puts the keyboard away before a picture, and only if it is up', async () => {
    const down = fakePhone({ 'shell dumpsys input_method': 'mInputShown=false' });
    await (await start(down)).capture([]);
    expect(down.asked).not.toContain('shell input keyevent 111');
    const up = fakePhone({ 'shell dumpsys input_method': 'mInputShown=true' });
    await (await start(up)).capture([]);
    expect(up.asked).toContain('shell input keyevent 111');
  });

  it('says what never showed up, and what is there', async () => {
    const android = await start(fakePhone());
    await expect(android.run({ waitFor: { id: 'messages' } })).rejects.toThrow(
      /android before: before going on, the id "messages" never showed up.*"Hello & bye"/,
    );
    await expect(android.run({ wheel: { by: 100 } })).rejects.toThrow(/has no mouse wheel/);
  });
});

describe('which phone', () => {
  it('has to be on', async () => {
    await expect(start(fakePhone({ 'get-state': 'offline' }))).rejects.toThrow(
      /there is no "emulator-5554" on. Start it first/,
    );
  });

  it('has to be an emulator, unless the config says otherwise', async () => {
    const real = { ...target, device: 'R58M12' };
    const asked: string[] = [];
    const run: Shell = async (_, args) => {
      asked.push(args.slice(2).join(' '));
      return Promise.resolve(Buffer.from(args[2] === 'get-state' ? 'device' : ''));
    };
    await expect(fixAndroidStatusBar(real, '9:41', run)).rejects.toThrow(/is a real phone/);
    // Nothing was changed on it.
    expect(asked).toEqual(['get-state', 'shell getprop ro.boot.qemu; getprop ro.kernel.qemu']);
    await expect(
      Android.start({ target: { ...real, physical: true }, version: undefined }, run),
    ).resolves.toBeInstanceOf(Android);
  });
});

describe('the status bar', () => {
  it('goes back to how it was', async () => {
    const phone = fakePhone();
    const restore = await fixAndroidStatusBar(target, '9:41', phone.run);
    expect(phone.asked).toContain(
      'shell am broadcast -a com.android.systemui.demo -e command clock -e hhmm 0941',
    );
    await restore();
    expect(phone.asked.slice(-2)).toEqual([
      'shell am broadcast -a com.android.systemui.demo -e command exit',
      'shell settings delete global sysui_demo_allowed',
    ]);
  });
});
