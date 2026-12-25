/** From a picture in the config to its PNG, in every place it runs. */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import type { Browser } from 'playwright';

import type { RunOptions } from '../index.js';
import { decodePng } from '../place/pixels.js';
import { describe, type Problem } from '../place/problems.js';
import { Sessions } from '../sessions.js';
import type { Config } from '../types.js';
import { captureName, checkNotes, type Filmed } from './capture.js';
import { keyOf } from './device.js';
import { drawPicture } from './draw.js';
import { panelOf, titleOf, viewOf } from './panel.js';
import { openSaved, type Screen } from './saved.js';
import { captureTarget, type Job, VERSIONS, versionsOf } from './targets.js';
import type { Capture, Picture, SavedImage, TargetName, Version } from './types.js';
import { checkFfmpeg, writeVideo } from './video.js';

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

/** The screens of a picture on one target, and what was filmed. No screens, if the other side is still to be captured. */
async function targetScreens(
  job: Job,
  target: TargetName,
): Promise<{ screens: Screen[]; filmed: Filmed[] }> {
  const { picture, options } = job;
  const versions = versionsOf(job, target);
  checkNotes(picture, versions);
  const { side } = options;
  if (side !== undefined && !versions.includes(side)) {
    throw new Error(
      `${picture.name}: --side needs \`before\` and \`after\` in \`targets.${target}\``,
    );
  }
  const wanted = side === undefined ? versions : [side];
  const isFilmed = picture.video !== undefined && picture.video !== false;
  if (isFilmed && side !== undefined) {
    throw new Error(`${picture.name}: a video needs both versions in the same run, without --side`);
  }
  if (isFilmed && options.sheetsOnly !== true) await checkFfmpeg();
  const filmed = options.sheetsOnly === true ? [] : await captureTarget(job, target, wanted);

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
      return { screens: [], filmed };
    }
  }
  return { screens, filmed };
}

/** Draws the screens, and says what is still wrong. */
async function finish(job: Job, screens: Screen[], name: string): Promise<string> {
  const { browser, config, picture, baseDir } = job;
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
  report(job, name, `picture ${file}`, problems);
  return file;
}

function report({ options }: Job, name: string, line: string, problems: Problem[]): void {
  options.log?.(line);
  for (const problem of problems) {
    options.log?.(`  ${describe(problem)}`);
    options.onProblem?.(name, problem);
  }
}

/** The steps, playing on both sides at once. */
async function film(job: Job, screens: Screen[], filmed: Filmed[], name: string): Promise<string> {
  const { browser, config, picture, baseDir } = job;
  const panels = filmed.map(({ version, size, recording }) => {
    const screen = screens.find((one) => one.version === version);
    const title = titleOf(config, version);
    return {
      ...(title === undefined ? {} : { title }),
      tone: version ?? 'plain',
      size,
      view: screen === undefined ? { x: 0, y: 0, ...size } : viewOf(picture, screen),
      recording,
    };
  });
  const file = resolve(baseDir, config.outDir, `${name}.mp4`);
  const { problems, seconds } = await writeVideo(browser, panels, file, {
    ...(typeof picture.video === 'string' ? { caption: picture.video } : {}),
    endLabel: config.labels?.end ?? 'How it ends',
  });
  report(job, name, `video ${file} (${seconds.toFixed(1)} s)`, problems);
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
    const { on } = options;
    for (const target of on === undefined ? targets : targets.filter((one) => on.includes(one))) {
      const { screens, filmed } = await targetScreens(job, target);
      if (screens.length === 0) continue;
      const name = `${picture.name}.${target}`;
      written.push(await finish(job, screens, name));
      if (filmed.length > 0) written.push(await film(job, screens, filmed, name));
    }
  }
  return written;
}
