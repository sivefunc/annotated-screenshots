/** From a picture in the config to its PNG, in every place it runs. */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import type { Browser, Page } from 'playwright';

import type { RunOptions } from '../index.js';
import type { Box } from '../layout.js';
import { decodePng } from '../place/pixels.js';
import { describe, type Problem } from '../place/problems.js';
import { contextOptions, DEFAULT_VIEWPORT, Sessions } from '../sessions.js';
import type { Config } from '../types.js';
import { captureDevices, captureName, checkNotes, notesOf } from './capture.js';
import { keyOf, listOf } from './device.js';
import { drawPicture, type Panel } from './draw.js';
import type { Capture, Note, Picture, TargetName, Version } from './types.js';
import { addressesOf, checkAnswers, WebDevice } from './web.js';

const PADDING = 16;

/** The smallest box around some others. */
function around(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  return { x, y, width: right - x, height: bottom - y };
}

function grow(box: Box, pad: Note['pad']): Box {
  if (pad === undefined) return box;
  const {
    top = 0,
    right = 0,
    bottom = 0,
    left = 0,
  } = typeof pad === 'number' ? { top: pad, right: pad, bottom: pad, left: pad } : pad;
  return {
    x: box.x - left,
    y: box.y - top,
    width: box.width + left + right,
    height: box.height + top + bottom,
  };
}

/** The boxes come from the capture, and the texts from the config: fixing a text doesn't need a new capture. */
function panelOf(
  config: Config,
  picture: Picture,
  capture: Capture,
  captures: Capture[],
  image: Buffer,
): Panel {
  const { size, version } = capture;
  const boxOf = (at: Note['at'], from: Capture): Box =>
    around(
      listOf(at).map((one) => {
        const box = from.boxes[keyOf(one)];
        if (box === undefined) {
          const name = captureName(picture.name, capture.target, capture.version);
          throw new Error(`${name}: ${keyOf(one)} was not captured. Capture it again.`);
        }
        return box;
      }),
    );
  const notes = notesOf(picture, version).map((note) => {
    const from = captures.find((other) => other.version === (note.boxFrom ?? version)) ?? capture;
    return { box: grow(boxOf(note.at, from), note.pad), text: note.note };
  });
  let view: Box = { x: 0, y: 0, ...size };
  if (picture.crop !== undefined) {
    const wanted = grow(boxOf(picture.crop, capture), picture.padding ?? PADDING);
    const x = Math.max(0, wanted.x);
    const y = Math.max(0, wanted.y);
    view = {
      x,
      y,
      width: Math.min(size.width, wanted.x + wanted.width) - x,
      height: Math.min(size.height, wanted.y + wanted.height) - y,
    };
  }
  const titles: Record<Version, string> = {
    before: config.labels?.before ?? 'Before',
    after: config.labels?.after ?? 'After',
  };
  return {
    ...(version === undefined ? {} : { title: titles[version] }),
    palette: version ?? 'plain',
    source: `data:image/png;base64,${image.toString('base64')}`,
    pixels: decodePng(image),
    size,
    view,
    notes,
  };
}

/** Both versions, up and with the same steps done, on the web. */
async function captureWeb(
  browser: Browser,
  config: Config,
  picture: Picture,
  sessions: Sessions,
  rawDir: string,
): Promise<Capture[]> {
  const target = config.targets?.web;
  if (target === undefined) throw new Error(`${picture.name}: the config has no \`targets.web\``);
  const addresses = addressesOf(target, config.viewport ?? DEFAULT_VIEWPORT);
  checkNotes(
    picture,
    addresses.map((address) => address.version),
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

async function readCaptures(rawDir: string, picture: Picture, target: string): Promise<Capture[]> {
  const versions: (Version | undefined)[] =
    picture.notes === undefined ? ['before', 'after'] : [undefined];
  return Promise.all(
    versions.map(async (version) => {
      const name = captureName(picture.name, target, version);
      const text = await readFile(resolve(rawDir, `${name}.json`), 'utf8').catch(() => {
        throw new Error(`${name} has not been captured yet`);
      });
      return JSON.parse(text) as Capture;
    }),
  );
}

export async function runPictures(
  browser: Browser,
  config: Config,
  pictures: Picture[],
  options: RunOptions,
): Promise<string[]> {
  const baseDir = options.baseDir ?? process.cwd();
  const outDir = resolve(baseDir, config.outDir);
  const rawDir = resolve(outDir, 'raw');
  await mkdir(rawDir, { recursive: true });
  const sessions = new Sessions(browser, config, baseDir);
  const written: string[] = [];
  for (const picture of pictures) {
    const targets = picture.on ?? (Object.keys(config.targets ?? {}) as TargetName[]);
    if (targets.length === 0) {
      throw new Error(`${picture.name}: the config has no \`targets\` to run it on`);
    }
    for (const target of targets) {
      const captures =
        options.sheetsOnly === true
          ? await readCaptures(rawDir, picture, target)
          : await captureWeb(browser, config, picture, sessions, rawDir);
      const images = await Promise.all(
        captures.map((capture) =>
          readFile(resolve(rawDir, `${captureName(picture.name, target, capture.version)}.png`)),
        ),
      );
      const panels = captures.map((capture, i) =>
        panelOf(config, picture, capture, captures, images[i] ?? Buffer.alloc(0)),
      );
      const { image, problems } = await drawPicture(browser, panels, config);
      const [first, second] = images;
      if (first !== undefined && second !== undefined && first.equals(second)) {
        const message =
          'before and after are the same screen: check that each one runs the version you think';
        problems.push({ message });
      }
      const file = resolve(outDir, `${picture.name}.${target}.png`);
      await writeFile(file, image);
      written.push(file);
      report(`${picture.name}.${target}`, file, problems, options);
    }
  }
  return written;
}

function report(name: string, file: string, problems: Problem[], options: RunOptions): void {
  options.log?.(`picture ${file}`);
  for (const problem of problems) {
    options.log?.(`  ${describe(problem)}`);
    options.onProblem?.(name, problem);
  }
}
