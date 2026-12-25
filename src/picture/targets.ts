/** Captures a picture on each kind of target: both versions at once on the web, and one after the other on a phone. */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import type { Browser, Page } from 'playwright';

import type { RunOptions } from '../index.js';
import { contextOptions, DEFAULT_VIEWPORT, type Sessions } from '../sessions.js';
import type { Config } from '../types.js';
import { captureDevices, type Filmed } from './capture.js';
import { Android, fixAndroidStatusBar } from './phone/android.js';
import { fixIPhoneStatusBar, IPhone } from './phone/iphone.js';
import type { PhoneTarget, Picture, TargetName, Version } from './types.js';
import { addressesOf, checkAnswers, WebDevice } from './web.js';

export const VERSIONS = ['before', 'after'] as const;

/** Everything a picture needs to run. */
export type Job = {
  browser: Browser;
  config: Config;
  picture: Picture;
  sessions: Sessions;
  baseDir: string;
  rawDir: string;
  options: RunOptions;
};

/** The versions a target has: two, or a single one with no name. */
export function versionsOf({ config, options }: Job, target: TargetName): (Version | undefined)[] {
  const written = config.targets?.[target];
  const isPair = typeof written === 'object' && ('before' in written || 'after' in written);
  // A phone with no builds in the config can still be captured one side at a time.
  const isPhone = target !== 'web' && options.side !== undefined;
  return isPair || isPhone ? [...VERSIONS] : [undefined];
}

export async function captureTarget(
  job: Job,
  target: TargetName,
  versions: (Version | undefined)[],
): Promise<Filmed[]> {
  return target === 'web' ? captureWeb(job, versions) : capturePhone(job, target, versions);
}

/** Takes every version that was asked for, all up and with the same steps done at once. */
async function captureWeb(job: Job, versions: (Version | undefined)[]): Promise<Filmed[]> {
  const { browser, config, picture, sessions, rawDir } = job;
  const target = config.targets?.web;
  if (target === undefined) throw new Error(`${picture.name}: the config has no \`targets.web\``);
  const addresses = addressesOf(target, config.viewport ?? DEFAULT_VIEWPORT).filter((address) =>
    versions.includes(address.version),
  );
  await Promise.all(addresses.map(checkAnswers));
  const hide = config.hide ?? [];
  const afterOpen = async (page: Page): Promise<void> => {
    if (hide.length > 0) {
      await page.addStyleTag({ content: `${hide.join(',')}{display:none!important}` });
    }
    await config.beforeShot?.(page, picture);
  };
  const devices: WebDevice[] = [];
  try {
    for (const address of addresses) {
      const state = await sessions.contextState(picture.session, address.url);
      devices.push(
        await WebDevice.start(browser, address, {
          context: {
            ...contextOptions(config),
            ...(state === undefined ? {} : { storageState: state }),
          },
          ...(config.clock === undefined ? {} : { clock: config.clock }),
          timeout: config.timeout,
          prepare: (page) => sessions.prepare(picture.session, page.context()),
          afterOpen,
        }),
      );
    }
    return await captureDevices(devices, picture, 'web', rawDir);
  } finally {
    await Promise.all(devices.map((device) => device.close()));
  }
}

/** `9:41`, or the time in the config. */
function timeOf(clock: string | undefined): string {
  if (clock === undefined) return '9:41';
  const date = new Date(clock);
  return `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** The build to install for a version, if the config has one. */
function buildOf(
  { picture, baseDir }: Job,
  name: string,
  target: PhoneTarget,
  version: Version | undefined,
): string | undefined {
  const written = version === undefined ? undefined : target[version];
  if (written === undefined) return undefined;
  const build = resolve(baseDir, written);
  if (existsSync(build)) return build;
  throw new Error(`${picture.name}: \`targets.${name}.${String(version)}\` is not there: ${build}`);
}

/** A phone holds one version at a time: it installs one, takes its picture, and then the next. */
async function capturePhone(
  job: Job,
  name: 'iphone' | 'android',
  versions: (Version | undefined)[],
): Promise<Filmed[]> {
  const { config, picture, rawDir } = job;
  const target = config.targets?.[name];
  if (target === undefined)
    throw new Error(`${picture.name}: the config has no \`targets.${name}\``);
  if (picture.video !== undefined && picture.video !== false) {
    throw new Error(`${picture.name}: a video can only be made on the web for now: on: ['web']`);
  }
  // Before touching the phone, that everything it needs is there.
  const builds = versions.map((version) => buildOf(job, name, target, version));
  const time = timeOf(config.clock);
  const restore =
    name === 'android'
      ? await fixAndroidStatusBar(target, time)
      : await fixIPhoneStatusBar(target, time);
  try {
    const options = { target, version: undefined, timeout: config.timeout, log: job.options.log };
    const phone = await (name === 'android' ? Android.start(options) : IPhone.start(options));
    try {
      const filmed: Filmed[] = [];
      for (const [i, version] of versions.entries()) {
        const build = builds[i];
        if (build !== undefined) await phone.install(build);
        filmed.push(...(await captureDevices([phone.as(version)], picture, name, rawDir)));
      }
      return filmed;
    } finally {
      await phone.close();
    }
  } finally {
    await restore();
  }
}
