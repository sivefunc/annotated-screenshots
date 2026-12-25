/**
 * An iPhone simulator. `simctl` opens links and takes the picture. It can't
 * touch the screen and doesn't know where anything is: that is what Maestro is
 * for.
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Box } from '../../layout.js';
import { linkTo } from '../device.js';
import { allOf, type Element, findIn } from '../elements.js';
import type { At, PhoneTarget, Version } from '../types.js';
import { Maestro } from './maestro.js';
import { middleOf, Phone, type PhoneOptions, wait } from './phone.js';
import { type Shell, shell } from './shell.js';

type Node = Record<string, unknown>;

/** Bars that Maestro lists over large parts of the screen, and nobody means. */
const NOISE = /^(Vertical|Horizontal) scroll bar, \d+ pages?$/;

/**
 * What Maestro's `inspect_screen` answers, as elements. It shortens its names,
 * and says how in the same answer.
 */
export function parseInspection(json: string): Element {
  const { ui_schema: schema, elements } = JSON.parse(json) as {
    ui_schema?: { abbreviations?: Record<string, string> };
    elements?: Node | Node[];
  };
  const short = new Map(
    Object.entries(schema?.abbreviations ?? {}).map(([abbreviation, name]) => [name, abbreviation]),
  );
  const read = (node: Node, name: string): string | undefined => {
    const value = node[short.get(name) ?? name];
    return typeof value === 'string' && value.trim() !== '' ? value : undefined;
  };
  const elementOf = (node: Node): Element => {
    const children = node[short.get('children') ?? 'children'];
    const element: Element = {
      children: Array.isArray(children) ? (children as Node[]).map(elementOf) : [],
    };
    const label = read(node, 'accessibilityText');
    const text = read(node, 'text');
    // The `text` of a switch is how it is ("off"), and it says so twice. Its name is the label.
    const isState = text !== undefined && text === read(node, 'value');
    const says =
      (isState ? label : undefined) ??
      text ??
      label ??
      read(node, 'value') ??
      // What an empty field asks for.
      read(node, 'hintText');
    const id = read(node, 'resource-id');
    const bounds = /^\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]$/.exec(read(node, 'bounds') ?? '');
    if (id !== undefined) element.id = id;
    if (says !== undefined && !NOISE.test(says)) element.text = says;
    if (bounds !== null) {
      const [x = 0, y = 0, right = 0, bottom = 0] = bounds.slice(1).map(Number);
      element.box = { x, y, width: right - x, height: bottom - y };
    }
    return element;
  };
  const tops = Array.isArray(elements) ? elements : elements === undefined ? [] : [elements];
  return { children: tops.map(elementOf) };
}

/** The simulator with this name or id. It has to be on: the tool never turns one on. */
export async function findSimulator(device: string, run: Shell = shell): Promise<string> {
  const answer = await run('xcrun', ['simctl', 'list', 'devices', '--json']);
  const { devices } = JSON.parse(answer.toString()) as {
    devices: Record<string, { name: string; udid: string; state: string }[]>;
  };
  const named = Object.values(devices)
    .flat()
    .filter(({ name, udid }) => name === device || udid === device);
  const on = named.filter(({ state }) => state === 'Booted');
  const [first, second] = on;
  if (second !== undefined) {
    const ids = on.map(({ udid }) => udid).join(', ');
    throw new Error(
      `iphone: ${on.length} simulators named "${device}" are on. Write its id: ${ids}`,
    );
  }
  if (first !== undefined) return first.udid;
  throw new Error(
    named.length === 0
      ? `iphone: there is no simulator named "${device}"`
      : `iphone: "${device}" is off. Start it first: xcrun simctl boot "${device}"`,
  );
}

export class IPhone extends Phone {
  private constructor(
    options: PhoneOptions,
    private readonly udid: string,
    private readonly maestro: Maestro,
    private readonly command: Shell,
  ) {
    super('iphone', options);
  }

  static async start(
    options: Omit<PhoneOptions, 'size'>,
    run: Shell = shell,
    maestroCommand?: string[],
  ): Promise<IPhone> {
    const udid = await findSimulator(options.target.device, run);
    const maestro = await Maestro.start(udid, maestroCommand);
    try {
      // The first element with a size is the app, as big as the screen.
      const list = parseInspection(await maestro.inspect());
      const screen = allOf(list).find(({ box }) => (box?.width ?? 0) > 0)?.box;
      if (screen === undefined) throw new Error('iphone: Maestro says there is nothing on it');
      const size = { width: screen.width, height: screen.height };
      return new IPhone({ ...options, size }, udid, maestro, run);
    } catch (error) {
      await maestro.close();
      throw error;
    }
  }

  /** The same phone, for another version of the app: Maestro stays open. */
  as(version: Version | undefined): IPhone {
    const { target, size } = this;
    return new IPhone(
      { target, size, version, timeout: this.timeout },
      this.udid,
      this.maestro,
      this.command,
    );
  }

  protected override findOn(list: Element, at: At): Box {
    return findIn(list, at, this.size, this.label, true);
  }

  private async simctl(command: string, ...args: string[]): Promise<Buffer> {
    return this.command('xcrun', ['simctl', command, this.udid, ...args], 300_000);
  }

  /** Puts a build over the one that is there. Its data stays. */
  async install(build: string): Promise<void> {
    await this.simctl('install', build);
  }

  async open(link: string): Promise<void> {
    const { app, url } = this.target;
    // It fails when the app wasn't open, and that is fine.
    await this.simctl('terminate', app).catch(() => undefined);
    await this.simctl('openurl', linkTo(url, link));
    await wait(500);
    await this.acceptLink();
  }

  /** The first time, iOS asks if the link may open the app, and lists nothing but its question. */
  private async acceptLink(): Promise<void> {
    const list = allOf(await this.list());
    if (!list.some(({ text }) => text?.startsWith('Open in “') === true)) return;
    const button = list.find(({ text, box }) => text === 'Open' && box !== undefined)?.box;
    if (button !== undefined) await this.tap(middleOf(button));
  }

  async list(): Promise<Element> {
    return parseInspection(await this.maestro.inspect());
  }

  async screenshot(): Promise<Buffer> {
    // Its help says that `-` is the standard output. It writes a file with that name.
    const folder = await mkdtemp(join(tmpdir(), 'annotated-screenshots-'));
    try {
      const file = join(folder, 'screen.png');
      await this.simctl('io', 'screenshot', '--type=png', file);
      return await readFile(file);
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  protected async tap({ x, y }: { x: number; y: number }): Promise<void> {
    await this.maestro.run(this.target.app, [{ tapOn: { point: `${x},${y}` } }]);
  }

  protected async swipe(
    from: { x: number; y: number },
    to: { x: number; y: number },
    ms: number,
  ): Promise<void> {
    const swipe = { start: `${from.x},${from.y}`, end: `${to.x},${to.y}`, duration: ms };
    await this.maestro.run(this.target.app, [{ swipe }]);
  }

  protected async type(text: string, current: string): Promise<void> {
    const erase = current === '' ? [] : [{ eraseText: current.length }];
    const write = text === '' ? [] : [{ inputText: text }];
    if (erase.length + write.length > 0)
      await this.maestro.run(this.target.app, [...erase, ...write]);
  }

  protected async clear(): Promise<void> {
    const isUp = allOf(await this.list()).some(
      ({ id }) => id === 'inputView' || id?.startsWith('UIKeyboardLayout') === true,
    );
    if (isUp) {
      throw new Error(
        `${this.label}: the keyboard is up, over part of the screen. End the steps touching something that closes it`,
      );
    }
  }

  async close(): Promise<void> {
    await this.maestro.close();
  }
}

/** Shows this time and full battery in the status bar, and gives back how to undo it. */
export async function fixIPhoneStatusBar(
  target: PhoneTarget,
  time: string,
  run: Shell = shell,
): Promise<() => Promise<void>> {
  const udid = await findSimulator(target.device, run);
  const bar = (...args: string[]): Promise<Buffer> =>
    run('xcrun', ['simctl', 'status_bar', udid, ...args]);
  const look = '--batteryState charged --batteryLevel 100 --wifiBars 3 --cellularBars 4';
  await bar('override', '--time', time, ...look.split(' '));
  return async () => {
    await bar('clear');
  };
}
