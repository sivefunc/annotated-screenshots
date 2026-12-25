/**
 * Reads a PNG into plain RGB pixels, and shrinks it. Nothing but Node's zlib:
 * it is what lets the tool see where the text of a screenshot is.
 */
import { inflateSync } from 'node:zlib';

/** RGB, three bytes per pixel, row by row. */
export type Pixels = { data: Uint8Array; width: number; height: number };

const SIGNATURE = 0x89504e47;
/** Bytes per pixel for each PNG color type: grey, RGB, palette, grey with alpha, RGB with alpha. */
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

type Header = { width: number; height: number; depth: number; color: number; interlaced: boolean };

export function isPng(file: Uint8Array): boolean {
  return file.length > 8 && Buffer.from(file.subarray(0, 4)).readUInt32BE(0) === SIGNATURE;
}

function readChunks(file: Buffer): { header: Header; palette: Buffer; packed: Buffer } {
  let header: Header | undefined;
  let palette = Buffer.alloc(0);
  const packed: Buffer[] = [];
  let at = 8;
  while (at + 8 <= file.length) {
    const length = file.readUInt32BE(at);
    const type = file.toString('latin1', at + 4, at + 8);
    const data = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') {
      header = {
        width: data.readUInt32BE(0),
        height: data.readUInt32BE(4),
        depth: data.readUInt8(8),
        color: data.readUInt8(9),
        interlaced: data.readUInt8(12) !== 0,
      };
    }
    if (type === 'PLTE') palette = Buffer.from(data);
    if (type === 'IDAT') packed.push(data);
    if (type === 'IEND') break;
    at += 12 + length;
  }
  if (header === undefined) throw new Error('the PNG has no header');
  return { header, palette, packed: Buffer.concat(packed) };
}

/** The byte a PNG filter predicts, from the ones to the left, above, and above to the left. */
function predict(filter: number, left: number, above: number, corner: number): number {
  if (filter === 1) return left;
  if (filter === 2) return above;
  if (filter === 3) return (left + above) >> 1;
  if (filter !== 4) return 0;
  const guess = left + above - corner;
  const toLeft = Math.abs(guess - left);
  const toAbove = Math.abs(guess - above);
  const toCorner = Math.abs(guess - corner);
  if (toLeft <= toAbove && toLeft <= toCorner) return left;
  return toAbove <= toCorner ? above : corner;
}

function unfilter(raw: Uint8Array, stride: number, height: number, channels: number): Uint8Array {
  const out = new Uint8Array(stride * height);
  let read = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[read++] ?? 0;
    const row = y * stride;
    for (let x = 0; x < stride; x++) {
      const at = row + x;
      const hasLeft = x >= channels;
      const left = hasLeft ? (out[at - channels] ?? 0) : 0;
      const above = y > 0 ? (out[at - stride] ?? 0) : 0;
      const corner = hasLeft && y > 0 ? (out[at - stride - channels] ?? 0) : 0;
      out[at] = (raw[read++] ?? 0) + predict(filter, left, above, corner);
    }
  }
  return out;
}

/** Decodes a PNG with 8 bits per channel, which is what browsers and phones write. Transparent parts turn white. */
export function decodePng(file: Uint8Array): Pixels {
  if (!isPng(file)) throw new Error('this is not a PNG');
  const { header, palette, packed } = readChunks(
    Buffer.from(file.buffer, file.byteOffset, file.length),
  );
  const { width, height, depth, color, interlaced } = header;
  const channels = CHANNELS[color];
  if (depth !== 8 || interlaced || channels === undefined) {
    throw new Error(
      `this PNG has ${depth} bits per channel${interlaced ? ' and is interlaced' : ''}: only plain 8-bit ones can be read`,
    );
  }
  const bytes = unfilter(inflateSync(packed), width * channels, height, channels);
  const data = new Uint8Array(width * height * 3);
  const byte = (at: number): number => bytes[at] ?? 0;
  for (let i = 0; i < width * height; i++) {
    const from = i * channels;
    const isGrey = channels < 3;
    const alpha = channels === 4 ? byte(from + 3) : channels === 2 ? byte(from + 1) : 255;
    for (let c = 0; c < 3; c++) {
      const value =
        color === 3 ? (palette[byte(from) * 3 + c] ?? 0) : isGrey ? byte(from) : byte(from + c);
      data[i * 3 + c] = value + ((255 - value) * (255 - alpha)) / 255;
    }
  }
  return { data, width, height };
}

/** For each new pixel, the old ones it covers and how much of each. */
function shares(from: number, to: number): { index: number; share: number }[][] {
  const size = from / to;
  return Array.from({ length: to }, (_, i) => {
    const start = i * size;
    const end = start + size;
    const parts = [];
    for (let index = Math.floor(start); index < Math.ceil(end - 1e-9); index++) {
      const covered = Math.min(end, index + 1) - Math.max(start, index);
      parts.push({ index: Math.min(from - 1, index), share: covered / size });
    }
    return parts;
  });
}

/** Resizes by averaging, the way a browser draws a big screenshot small. */
export function shrink(image: Pixels, width: number, height: number): Pixels {
  if (image.width === width && image.height === height) return image;
  const columns = shares(image.width, width);
  const rows = shares(image.height, height);
  // One direction at a time: first every row to its new width, then the columns.
  const narrow = new Float64Array(width * image.height * 3);
  for (let y = 0; y < image.height; y++) {
    columns.forEach((parts, x) => {
      const to = (y * width + x) * 3;
      for (const { index, share } of parts) {
        const from = (y * image.width + index) * 3;
        for (let c = 0; c < 3; c++) {
          narrow[to + c] = (narrow[to + c] ?? 0) + (image.data[from + c] ?? 0) * share;
        }
      }
    });
  }
  const data = new Uint8Array(width * height * 3);
  rows.forEach((parts, y) => {
    for (let at = 0; at < width * 3; at++) {
      let sum = 0;
      for (const { index, share } of parts) sum += (narrow[index * width * 3 + at] ?? 0) * share;
      data[y * width * 3 + at] = Math.round(sum);
    }
  });
  return { data, width, height };
}

/** A part of an image, in whole pixels. */
export function cut(
  image: Pixels,
  area: { x: number; y: number; width: number; height: number },
): Pixels {
  const x = Math.max(0, Math.min(image.width - 1, Math.round(area.x)));
  const y = Math.max(0, Math.min(image.height - 1, Math.round(area.y)));
  const width = Math.max(1, Math.min(image.width - x, Math.round(area.width)));
  const height = Math.max(1, Math.min(image.height - y, Math.round(area.height)));
  const data = new Uint8Array(width * height * 3);
  for (let row = 0; row < height; row++) {
    const from = ((y + row) * image.width + x) * 3;
    data.set(image.data.subarray(from, from + width * 3), row * width * 3);
  }
  return { data, width, height };
}

/** An image with nothing on it, for when only the boxes matter. */
export function blank(width: number, height: number): Pixels {
  return { data: new Uint8Array(width * height * 3).fill(255), width, height };
}
