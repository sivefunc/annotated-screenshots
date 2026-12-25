/** From a picture in the config to its PNG, in every place it runs. */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import type { Browser, Page } from 'playwright';

import type { RunOptions } from '../index.js';
import { decodePng } from '../place/pixels.js';
import { describe } from '../place/problems.js';
import { contextOptions, DEFAULT_VIEWPORT, Sessions } from '../sessions.js';
import type { Config } from '../types.js';
import { captureDevices, captureName, checkNotes } from './capture.js';
import { keyOf } from './device.js';
import { drawPicture } from './draw.js';
import { panelOf } from './panel.js';
import { openSaved, type Screen } from './saved.js';
import type { Capture, Picture, SavedImage, TargetName, Version } from './types.js';
import { addressesOf, checkAnswers, WebDevice } from './web.js';

const VERSIONS = ['before', 'after'] as const;

/** Everything a picture needs to run. */
type Job = {
  browser: Browser;
  config: Config;
  picture: Picture;
  sessions: Sessions;
  baseDir: string;
  rawDir: string;
  options: RunOptions;
};

/** One image for the picture, or one for each side. */
async function savedScreens(job: Job, image: NonNullable<Picture['image']>): Promise<Screen[]> {
  const { browser, picture, baseDir } = job;
  const isPair = typeof image !== 'string' && 'before' in image;
  const saved: [Version | undefined, SavedImage][] = isPair
    ? VERSIONS.map((version) => [version, image[version]])
    : [[undefined, image]];
  checkNotes(
    picture,
    saved.map(([version]) => version),
  );
  return Promise.all(
    saved.map(([version, file]) => openSaved(browser, file, version, baseDir)),
  ).catch((error: unknown) => {
    throw new Error(`${picture.name}: ${error instanceof Error ? error.message : String(error)}`);
  });
}

/** What was captured before, or nothing if it never was. */
async function readScreen(
  job: Job,
  target: string,
  version: Version | undefined,
): Promise<(Screen & { taken: string }) | undefined> {
  const name = captureName(job.picture.name, target, version);
  const file = resolve(job.rawDir, name);
  const text = await readFile(`${file}.json`, 'utf8').catch(() => undefined);
  if (text === undefined) return undefined;
  const { size, boxes, taken } = JSON.parse(text) as Capture;
  const image = await readFile(`${file}.png`);
  return {
    version,
    taken,
    image,
    pixels: decodePng(image),
    size,
    find: (at) => {
      const box = boxes[keyOf(at)];
      if (box === undefined) {
        throw new Error(`${name}: ${keyOf(at)} was not captured. Capture it again.`);
      }
      return box;
    },
  };
}

/** Takes every version that was asked for, all up and with the same steps done at once. */
async function captureWeb(job: Job, versions: (Version | undefined)[]): Promise<void> {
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
    await captureDevices(devices, picture, 'web', rawDir);
  } finally {
    await Promise.all(devices.map((device) => device.close()));
  }
}

/** The versions a target has: two, or a single one with no name. */
function versionsOf(config: Config, target: TargetName): (Version | undefined)[] {
  const written = config.targets?.[target];
  return typeof written === 'object' && 'before' in written ? [...VERSIONS] : [undefined];
}

/** The screens of a picture on one target. None, if the other side is still to be captured. */
async function targetScreens(job: Job, target: TargetName): Promise<Screen[]> {
  const { config, picture, options } = job;
  const versions = versionsOf(config, target);
  checkNotes(picture, versions);
  const { side } = options;
  if (side !== undefined && !versions.includes(side)) {
    throw new Error(
      `${picture.name}: --side needs \`before\` and \`after\` in \`targets.${target}\``,
    );
  }
  const wanted = side === undefined ? versions : [side];
  if (options.sheetsOnly !== true) await captureWeb(job, wanted);

  const screens: Screen[] = [];
  for (const version of versions) {
    const screen = await readScreen(job, target, version);
    const name = captureName(picture.name, target, version);
    if (screen !== undefined) {
      if (!wanted.includes(version)) options.log?.(`${name} is from ${screen.taken}`);
      screens.push(screen);
    } else if (side === undefined) {
      throw new Error(`${name} has not been captured yet`);
    } else {
      options.log?.(`${picture.name}: now change the version and run it with --side ${version}`);
      return [];
    }
  }
  return screens;
}

/** Draws the screens, and says what is still wrong. */
async function finish(job: Job, screens: Screen[], name: string): Promise<string> {
  const { browser, config, picture, baseDir, options } = job;
  const panels = screens.map((screen) => panelOf(config, picture, screen, screens));
  const { image, problems } = await drawPicture(browser, panels, config);
  const [first, second] = screens;
  if (first !== undefined && second !== undefined && first.image.equals(second.image)) {
    const message =
      'before and after are the same screen: check that each one runs the version you think';
    problems.push({ message });
  }
  const file = resolve(baseDir, config.outDir, `${name}.png`);
  await writeFile(file, image);
  options.log?.(`picture ${file}`);
  for (const problem of problems) {
    options.log?.(`  ${describe(problem)}`);
    options.onProblem?.(name, problem);
  }
  return file;
}

export async function runPictures(
  browser: Browser,
  config: Config,
  pictures: Picture[],
  options: RunOptions,
): Promise<string[]> {
  const baseDir = options.baseDir ?? process.cwd();
  const rawDir = resolve(baseDir, config.outDir, 'raw');
  await mkdir(rawDir, { recursive: true });
  const sessions = new Sessions(browser, config, baseDir);
  const written: string[] = [];
  for (const picture of pictures) {
    const job: Job = { browser, config, picture, sessions, baseDir, rawDir, options };
    if (picture.image !== undefined) {
      written.push(await finish(job, await savedScreens(job, picture.image), picture.name));
      continue;
    }
    const targets = picture.on ?? (Object.keys(config.targets ?? {}) as TargetName[]);
    if (targets.length === 0) {
      throw new Error(`${picture.name}: it needs an \`image\`, or \`targets\` in the config`);
    }
    for (const target of targets) {
      const screens = await targetScreens(job, target);
      if (screens.length > 0) {
        written.push(await finish(job, screens, `${picture.name}.${target}`));
      }
    }
  }
  return written;
}
