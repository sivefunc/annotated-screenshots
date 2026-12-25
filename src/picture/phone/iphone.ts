/**
 * An iPhone simulator. `simctl` opens links and takes the picture. It can't
 * touch the screen and doesn't know where anything is: that is the driver's.
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Box } from '../../layout.js';
import { linkTo } from '../device.js';
import { allOf, type Element, findIn } from '../elements.js';
import type { At, IPhoneTarget, PhoneTarget, Version } from '../types.js';
import type { Driver, DriverOptions, Point } from './driver.js';
import { MaestroDriver } from './maestro.js';
import { middleOf, Phone, type PhoneOptions } from './phone.js';
import { type Shell, shell } from './shell.js';
import { XcodeDriver } from './xcode.js';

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

/**
 * Where to say yes to iOS when it asks if a link can open the app, in any
 * language: `Open in “Chat”?`. Only that question: one about the location or the
 * notifications comes with the app already on the screen, and is not for this
 * tool to answer.
 */
export function openButtonOf(list: Element, app: string): Box | undefined {
  const all = allOf(list);
  if (all.some((element) => element.app === app)) return undefined;
  const system = all.find((element) => element.app === 'com.apple.springboard');
  if (system !== undefined) {
    const alert = allOf(system).find(({ kind, text }) => kind === 'alert' && text !== undefined);
    if (alert === undefined || !/["“«„「].+["”»“」]\s*[?？]$/.test(alert.text ?? ''))
      return undefined;
    // Yes is the last one.
    return allOf(alert).findLast(({ kind, box }) => kind === 'button' && box !== undefined)?.box;
  }
  // Maestro doesn't say whose screen it is, and it lists nothing but the question.
  if (!all.some(({ text }) => text?.startsWith('Open in “') === true)) return undefined;
  return all.find(({ text, box }) => text === 'Open' && box !== undefined)?.box;
}

/** How long an app has to open, in ms. */
const OPENING = 20_000;

export class IPhone extends Phone {
  private opening = 0;

  private constructor(
    options: PhoneOptions,
    private readonly udid: string,
    private readonly driver: Driver,
    private readonly command: Shell,
  ) {
    super('iphone', options);
  }

  static async start(
    { log, ...options }: Omit<PhoneOptions, 'size'> & { log?: DriverOptions['log'] },
    run: Shell = shell,
    startDriver?: (options: DriverOptions) => Promise<Driver>,
  ): Promise<IPhone> {
    const { device, app, driver: name = 'xcode' } = options.target as IPhoneTarget;
    const udid = await findSimulator(device, run);
    const start =
      startDriver ??
      ((driverOptions: DriverOptions): Promise<Driver> =>
        name === 'maestro' ? MaestroDriver.start(driverOptions) : XcodeDriver.start(driverOptions));
    const driver = await start({ udid, app, log });
    try {
      // The first element with a size is as big as the screen.
      const screen = allOf(await driver.list()).find(({ box }) => (box?.width ?? 0) > 0)?.box;
      if (screen === undefined) throw new Error('iphone: there is nothing on it');
      const size = { width: screen.width, height: screen.height };
      return new IPhone({ ...options, size }, udid, driver, run);
    } catch (error) {
      await driver.close();
      throw error;
    }
  }

  /** The same phone, for another version of the app. The driver stays open. */
  as(version: Version | undefined): IPhone {
    const { target, size } = this;
    return new IPhone(
      { target, size, version, timeout: this.timeout },
      this.udid,
      this.driver,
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
    this.opening = Date.now() + OPENING;
  }

  /**
   * The first time, iOS asks if the link may open the app. On a new simulator it
   * takes a few seconds to ask, so it is looked for until the app has had time to
   * open.
   */
  async list(): Promise<Element> {
    const list = await this.driver.list();
    const button = Date.now() < this.opening ? openButtonOf(list, this.target.app) : undefined;
    if (button === undefined) return list;
    this.opening = 0;
    await this.driver.tap(middleOf(button));
    return this.driver.list();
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

  protected async tap(point: Point): Promise<void> {
    await this.driver.tap(point);
  }

  protected async swipe(from: Point, to: Point, ms: number): Promise<void> {
    await this.driver.swipe(from, to, ms);
  }

  protected async type(text: string, current: string): Promise<void> {
    await this.driver.type(text, current);
  }

  protected async clear(): Promise<void> {
    if (allOf(await this.list()).some(({ kind }) => kind === 'keyboard')) {
      throw new Error(
        `${this.label}: the keyboard is up, over part of the screen. End the steps touching something that closes it`,
      );
    }
  }

  async close(): Promise<void> {
    await this.driver.close();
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
