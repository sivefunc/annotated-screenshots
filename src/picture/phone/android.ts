import { linkTo } from '../device.js';
/** An Android phone or emulator, with nothing but `adb`. */
import type { Element } from '../elements.js';
import type { PhoneTarget, Version } from '../types.js';
import { Phone, type PhoneOptions, wait } from './phone.js';
import { type Shell, shell } from './shell.js';

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
};

const decode = (text: string): string =>
  text.replace(
    /&(?:#(\d+)|#x([\da-f]+)|\w+);/gi,
    (entity, decimal?: string, hexadecimal?: string) => {
      if (decimal !== undefined) return String.fromCodePoint(Number(decimal));
      if (hexadecimal !== undefined) return String.fromCodePoint(Number.parseInt(hexadecimal, 16));
      return ENTITIES[entity] ?? entity;
    },
  );

/** What `uiautomator dump` prints, as elements. */
export function parseDump(xml: string): Element {
  const root: Element = { children: [] };
  const open: Element[] = [root];
  for (const [tag, attributes = '', end] of xml.matchAll(/<node\b([^>]*?)(\/?)>|<\/node>/g)) {
    if (tag === '</node>') {
      open.pop();
      continue;
    }
    const read = (name: string): string | undefined => {
      const value = new RegExp(` ${name}="([^"]*)"`).exec(attributes)?.[1];
      return value === undefined || value.trim() === '' ? undefined : decode(value);
    };
    const element: Element = { children: [] };
    // React Native leaves its `testID` as it is. Android's own ones start with the package.
    const id = read('resource-id')?.replace(/^[\w.]+:id\//, '');
    const text = read('text') ?? read('content-desc') ?? read('hint');
    const bounds = /\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(attributes)?.slice(1).map(Number);
    if (id !== undefined) element.id = id;
    if (text !== undefined) element.text = text;
    if (bounds !== undefined) {
      const [x = 0, y = 0, right = 0, bottom = 0] = bounds;
      element.box = { x, y, width: right - x, height: bottom - y };
    }
    open.at(-1)?.children.push(element);
    if (end !== '/') open.push(element);
  }
  return root;
}

/** For the phone's own shell, where a link's `&` would end the command. */
const quote = (text: string): string => `'${text.replaceAll("'", `'\\''`)}'`;

export class Android extends Phone {
  private constructor(
    options: PhoneOptions,
    private readonly adb: (args: string[], timeout?: number) => Promise<Buffer>,
  ) {
    super('android', options);
  }

  static async start(options: Omit<PhoneOptions, 'size'>, run: Shell = shell): Promise<Android> {
    const { device } = options.target;
    const adb = (args: string[], timeout?: number): Promise<Buffer> =>
      run('adb', ['-s', device, ...args], timeout);
    await checkAndroid(options.target, adb);
    const sizes = (await adb(['shell', 'wm size'])).toString();
    const [, width, height] = /Override size: (\d+)x(\d+)/.exec(sizes) ??
      /(\d+)x(\d+)/.exec(sizes) ?? ['', '0', '0'];
    const size = { width: Number(width), height: Number(height) };
    return new Android({ ...options, size }, adb);
  }

  /** The same phone, for another version of the app. */
  as(version: Version | undefined): Android {
    const { target, size } = this;
    return new Android({ target, size, version, timeout: this.timeout }, this.adb);
  }

  /** Puts a build over the one that is there. Its data stays. */
  async install(build: string): Promise<void> {
    await this.adb(['install', '-r', build], 300_000);
  }

  async open(link: string): Promise<void> {
    const { app, url } = this.target;
    await this.adb(['shell', `am force-stop ${quote(app)}`]);
    const start = `am start -W -a android.intent.action.VIEW -d ${quote(linkTo(url, link))} ${quote(app)}`;
    const answer = (await this.adb(['shell', start])).toString();
    if (/^Error/m.test(answer)) throw new Error(`${this.label}: ${answer.trim()}`);
  }

  async list(): Promise<Element> {
    // It gives up when something on the screen never stops moving.
    for (let i = 0; i < 3; i++) {
      const xml = (await this.adb(['exec-out', 'uiautomator', 'dump', '/dev/tty'])).toString();
      if (xml.includes('<hierarchy')) return parseDump(xml);
      await wait(500);
    }
    throw new Error(
      `${this.label}: Android can't say what is on the screen while something on it keeps moving`,
    );
  }

  async screenshot(): Promise<Buffer> {
    return this.adb(['exec-out', 'screencap', '-p']);
  }

  protected async tap({ x, y }: { x: number; y: number }): Promise<void> {
    await this.adb(['shell', `input tap ${x} ${y}`]);
  }

  protected async swipe(
    from: { x: number; y: number },
    to: { x: number; y: number },
    ms: number,
  ): Promise<void> {
    await this.adb(['shell', `input swipe ${from.x} ${from.y} ${to.x} ${to.y} ${ms}`]);
  }

  protected async type(text: string, current: string): Promise<void> {
    if (!/^[\x20-\x7e]*$/.test(text)) {
      throw new Error(`${this.label}: adb can only type plain letters, and "${text}" has others`);
    }
    // To the end of what it says, and back over all of it.
    const erase = Array.from({ length: current.length + 1 }, () => '67').join(' ');
    await this.adb(['shell', `input keyevent 123 ${erase}`]);
    if (text !== '') await this.adb(['shell', `input text ${quote(text.replaceAll(' ', '%s'))}`]);
  }

  protected async clear(): Promise<void> {
    const state = (await this.adb(['shell', 'dumpsys input_method'])).toString();
    // Escape only closes the keyboard. Back would leave the screen if it wasn't there.
    if (/mInputShown=true/.test(state)) await this.adb(['shell', 'input keyevent 111']);
  }

  async close(): Promise<void> {
    // Nothing stays open.
  }
}

/** It has to be on, and not be someone's phone. The tool never turns one on. */
async function checkAndroid(
  { device, physical }: PhoneTarget,
  adb: (args: string[]) => Promise<Buffer>,
): Promise<void> {
  const state = await adb(['get-state']).catch((error: unknown) => {
    if (error instanceof Error && error.message.includes('not installed')) throw error;
    return Buffer.alloc(0);
  });
  if (state.toString().trim() !== 'device') {
    throw new Error(
      `android: there is no "${device}" on. Start it first: \`adb devices\` lists them`,
    );
  }
  if (physical === true || device.startsWith('emulator-')) return;
  const answer = await adb(['shell', 'getprop ro.boot.qemu; getprop ro.kernel.qemu']);
  if (!/^1\s*$/m.test(answer.toString())) {
    throw new Error(
      `android: "${device}" is a real phone. Write \`physical: true\` in its target if it is yours to use`,
    );
  }
}

/** Shows this time and full battery in the status bar, and gives back how to undo it. */
export async function fixAndroidStatusBar(
  target: PhoneTarget,
  time: string,
  run: Shell = shell,
): Promise<() => Promise<void>> {
  // Before changing anything on it: it could be someone's phone.
  await checkAndroid(target, (args) => run('adb', ['-s', target.device, ...args]));
  const adb = async (command: string): Promise<string> =>
    (await run('adb', ['-s', target.device, 'shell', command])).toString().trim();
  const demo = (command: string): Promise<string> =>
    adb(`am broadcast -a com.android.systemui.demo -e command ${command}`);
  const allowed = await adb('settings get global sysui_demo_allowed');
  await adb('settings put global sysui_demo_allowed 1');
  await demo('enter');
  await demo(`clock -e hhmm ${time.replace(':', '').padStart(4, '0')}`);
  await demo('battery -e level 100 -e plugged false');
  await demo('network -e wifi show -e level 4 -e fully true');
  await demo('notifications -e visible false');
  return async () => {
    await demo('exit');
    await adb(
      allowed === 'null' || allowed === ''
        ? 'settings delete global sysui_demo_allowed'
        : `settings put global sysui_demo_allowed ${allowed}`,
    );
  };
}
