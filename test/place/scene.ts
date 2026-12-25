/** Small pictures made in memory, to test the drawing without a browser. */
import type { Box } from '../../src/layout.js';
import { blank, type Pixels } from '../../src/place/pixels.js';

type Color = readonly [number, number, number];
const DARK: Color = [40, 40, 40];
const BORDER: Color = [210, 210, 210];
const WHITE: Color = [255, 255, 255];

export function fill(image: Pixels, box: Box, color: Color): void {
  for (let y = Math.max(0, box.y); y < Math.min(image.height, box.y + box.height); y++) {
    for (let x = Math.max(0, box.x); x < Math.min(image.width, box.x + box.width); x++) {
      image.data.set(color, (y * image.width + x) * 3);
    }
  }
}

/** Something with the shape of a word: thin strokes, with gaps between them. */
export function word(image: Pixels, x: number, y: number, width: number, color = DARK): void {
  for (let at = x; at < x + width; at += 6) {
    fill(image, { x: at, y, width: 2, height: 10 }, color);
    fill(image, { x: at, y: y + ((at * 7) % 9), width: 5, height: 2 }, color);
  }
}

export function card(image: Pixels, box: Box, inside: Color = WHITE): void {
  fill(image, box, BORDER);
  fill(image, { x: box.x + 1, y: box.y + 1, width: box.width - 2, height: box.height - 2 }, inside);
}

export const paper = (width = 420, height = 300): Pixels => blank(width, height);

/** A page of made-up rows, always the same for the same seed, and some boxes on it to point at. */
export function randomPage(seed: number, count = 5): { image: Pixels; boxes: Box[] } {
  let state = seed * 7919 + 1;
  const random = (): number => (state = (state * 48271) % 2147483647) / 2147483647;
  const image = paper(420, 620);
  const items: Box[] = [];
  let y = 24;
  while (y < 580) {
    const isField = random() > 0.6;
    const height = isField ? 34 : 10;
    let x = 20;
    while (x < 360) {
      const width = 40 + Math.floor(random() * 120);
      if (x + width > 404) break;
      if (random() < 0.8) {
        const box = { x, y, width, height };
        if (isField) card(image, box);
        word(image, x + (isField ? 8 : 0), isField ? y + 12 : y, width - (isField ? 16 : 6));
        items.push(box);
      }
      x += width + 10 + Math.floor(random() * 14);
    }
    y += height + 8 + Math.floor(random() * 14);
  }
  const boxes: Box[] = [];
  while (boxes.length < count && items.length > 0) {
    boxes.push(...items.splice(Math.floor(random() * items.length), 1));
  }
  return { image, boxes };
}
