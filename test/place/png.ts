/** Writes the PNG files the tests need. */
import { crc32, deflateSync } from 'node:zlib';

import type { Pixels } from '../../src/place/pixels.js';

function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length);
  head.write(type, 4, 'latin1');
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])));
  return Buffer.concat([head, data, checksum]);
}

type Options = { color?: number; depth?: number; interlaced?: boolean; palette?: number[] };

/** `rows` as they go in the file: a filter byte and then the filtered bytes. */
export function png(width: number, rows: number[][], options: Options = {}): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(rows.length, 4);
  header[8] = options.depth ?? 8;
  header[9] = options.color ?? 2;
  header[12] = options.interlaced === true ? 1 : 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    ...(options.palette === undefined ? [] : [chunk('PLTE', Buffer.from(options.palette))]),
    chunk('IDAT', deflateSync(Buffer.from(rows.flat()))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** An image as a PNG file, with no filters. */
export function toPng({ data, width, height }: Pixels): Buffer {
  const rows = Array.from({ length: height }, (_, y) => [
    0,
    ...data.subarray(y * width * 3, (y + 1) * width * 3),
  ]);
  return png(width, rows);
}
