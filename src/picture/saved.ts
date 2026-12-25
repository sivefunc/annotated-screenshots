/** Images that already exist: a version that can't run any more, a design, or a screenshot someone sent. */
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import type { Browser } from 'playwright';

import type { Box } from '../layout.js';
import { decodePng, type Pixels } from '../place/pixels.js';
import { keyOf } from './device.js';
import { allOf, boxOnly, type Element, findIn } from './elements.js';
import { readTrazo } from './trazo.js';
import type { At, Capture, SavedImage, Version } from './types.js';

export type Screen = {
  version: Version | undefined;
  /** A PNG with 8 bits per channel, whatever the file was. */
  image: Buffer;
  pixels: Pixels;
  /** In the units its boxes are in. */
  size: { width: number; height: number };
  find: (at: At) => Box;
};

/** Reads a PNG here, and anything else in the browser that draws the picture. */
export async function readImage(
  browser: Browser,
  bytes: Buffer,
  name: string,
): Promise<{ image: Buffer; pixels: Pixels }> {
  try {
    return { image: bytes, pixels: decodePng(bytes) };
  } catch {
    const page = await browser.newPage();
    try {
      await page.setContent('<img><canvas></canvas>');
      const png = await page.evaluate(async (base64) => {
        const image = document.querySelector('img');
        const canvas = document.querySelector('canvas');
        if (image === null || canvas === null) return '';
        // The browser looks at what is inside, not at the type written here.
        image.src = `data:image/png;base64,${base64}`;
        await image.decode();
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        canvas.getContext('2d')?.drawImage(image, 0, 0);
        return canvas.toDataURL('image/png').split(',')[1] ?? '';
      }, bytes.toString('base64'));
      const image = Buffer.from(png, 'base64');
      return { image, pixels: decodePng(image) };
    } catch {
      throw new Error(`${name} is not an image that can be read`);
    } finally {
      await page.close();
    }
  }
}

/**
 * How many px of the image each unit of its list is: 3 on most iPhones, 1 on
 * Android. The first element with a box is the whole screen.
 */
export function densityOf(root: Element, image: { width: number }, label: string): number {
  const screen = allOf(root).find((element) => (element.box?.width ?? 0) > 0)?.box;
  const density = screen === undefined ? 0 : image.width / (screen.x * 2 + screen.width);
  if (density < 0.5 || density > 5) {
    throw new Error(`${label}: its list of elements is not from the same screen as its image`);
  }
  return density;
}

/** What was captured by this tool has its boxes beside it. */
async function captureBeside(file: string): Promise<Capture | undefined> {
  if (!file.endsWith('.png')) return undefined;
  const text = await readFile(`${file.slice(0, -4)}.json`, 'utf8').catch(() => undefined);
  if (text === undefined) return undefined;
  try {
    const capture = JSON.parse(text) as Partial<Capture>;
    return capture.boxes === undefined || capture.size === undefined
      ? undefined
      : (capture as Capture);
  } catch {
    return undefined;
  }
}

export async function openSaved(
  browser: Browser,
  saved: SavedImage,
  version: Version | undefined,
  baseDir: string,
): Promise<Screen> {
  if (typeof saved !== 'string') {
    const label = `the Trazo screen "${saved.screen}"`;
    const { image: bytes, elements } = await readTrazo(resolve(baseDir, saved.trazo), saved);
    const { image, pixels } = await readImage(browser, bytes, label);
    if (elements === undefined) {
      const size = { width: pixels.width, height: pixels.height };
      return { version, image, pixels, size, find: (at) => boxOnly(at, label) };
    }
    const density = densityOf(elements, pixels, label);
    const size = { width: pixels.width / density, height: pixels.height / density };
    return { version, image, pixels, size, find: (at) => findIn(elements, at, size, label) };
  }

  const file = resolve(baseDir, saved);
  const bytes = await readFile(file).catch(() => {
    throw new Error(`there is no image at ${file}`);
  });
  const { image, pixels } = await readImage(browser, bytes, saved);
  const capture = await captureBeside(file);
  const size = capture?.size ?? { width: pixels.width, height: pixels.height };
  return {
    version,
    image,
    pixels,
    size,
    find: (at) => capture?.boxes[keyOf(at)] ?? boxOnly(at, saved),
  };
}
