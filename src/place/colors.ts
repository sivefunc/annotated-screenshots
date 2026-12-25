/** A color for each note that can be told apart from what is under it. */
import type { Box } from '../layout.js';
import { type Point, segmentsOf } from './lines.js';
import type { Pixels } from './pixels.js';

export type Palette = 'before' | 'after' | 'plain';

/** Warm for what was wrong, green and cold first for how it is now. */
const PALETTES: Record<Palette, readonly string[]> = {
  before: ['#dc2626', '#b45309', '#be185d', '#9333ea', '#ea580c', '#0f766e'],
  after: ['#16a34a', '#2563eb', '#ea580c', '#9333ea', '#db2777', '#0891b2'],
  plain: ['#16a34a', '#ea580c', '#9333ea', '#db2777', '#0891b2', '#2563eb'],
};

/** What WCAG asks of a graphic against what is next to it. */
export const ENOUGH_CONTRAST = 3;

type Rgb = [red: number, green: number, blue: number];

function luminance(color: Rgb): number {
  const [red, green, blue] = color.map((value) => {
    const part = value / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function contrast(a: Rgb, b: Rgb): number {
  const [low = 0, high = 0] = [luminance(a), luminance(b)].toSorted((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

const rgbOf = (hex: string): Rgb =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as Rgb;

/** The pixels on both sides of a box and its line, every other px. */
function neighbors(image: Pixels, box: Box, points: Point[]): [Rgb, Rgb][] {
  const at = (x: number, y: number): Rgb => {
    const column = Math.max(0, Math.min(image.width - 1, Math.round(x)));
    const row = Math.max(0, Math.min(image.height - 1, Math.round(y)));
    const from = (row * image.width + column) * 3;
    return [image.data[from] ?? 0, image.data[from + 1] ?? 0, image.data[from + 2] ?? 0];
  };
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  const corners: Point[] = [
    [box.x, box.y],
    [right, box.y],
    [right, bottom],
    [box.x, bottom],
    [box.x, box.y],
  ];
  return [...segmentsOf(corners), ...segmentsOf(points)].flatMap(([a, b]) => {
    const upright = a[0] === b[0];
    const [dx, dy] = upright ? [3, 0] : [0, 3];
    const count = Math.floor(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / 2);
    return Array.from({ length: count }, (_, i): [Rgb, Rgb] => {
      const x = a[0] + ((b[0] - a[0]) * i) / count;
      const y = a[1] + ((b[1] - a[1]) * i) / count;
      return [at(x - dx, y - dy), at(x + dx, y + dy)];
    });
  });
}

/** The contrast that nine tenths of the drawing reach. Being seen from one of the two sides is enough. */
function contrastAlong(color: string, pairs: [Rgb, Rgb][]): number {
  const own = rgbOf(color);
  const values = pairs
    .map(([a, b]) => Math.max(contrast(own, a), contrast(own, b)))
    .toSorted((a, b) => a - b);
  return values[Math.floor(values.length * 0.1)] ?? 21;
}

export type NoteColor = { color: string; contrast: number };

/**
 * The first color of the palette that shows, for each note in the order given.
 * If none does, the one that shows the most: it gets drawn with a white edge.
 */
export function pickColors(
  image: Pixels,
  notes: { box: Box; points: Point[] }[],
  palette: Palette,
  taken: readonly string[] = [],
): NoteColor[] {
  const used = [...taken];
  return notes.map(({ box, points }) => {
    const pairs = neighbors(image, box, points);
    const all = PALETTES[palette];
    const free = all.filter((color) => !used.includes(color));
    const options = (free.length > 0 ? free : all).map((color) => ({
      color,
      contrast: contrastAlong(color, pairs),
    }));
    const most = options.toSorted((a, b) => b.contrast - a.contrast)[0];
    const picked = options.find((option) => option.contrast >= ENOUGH_CONTRAST) ?? most;
    if (picked === undefined) throw new Error('the palette is empty');
    used.push(picked.color);
    return picked;
  });
}
