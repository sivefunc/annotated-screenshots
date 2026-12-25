import { describe, expect, it } from 'vitest';

import { decodePng, shrink } from '../../src/place/pixels.js';
import { png } from './png.js';

describe('decodePng', () => {
  it('undoes the five filters', () => {
    // Every row is [10, 20, 30] [40, 50, 60] once unfiltered.
    const image = decodePng(
      png(2, [
        [0, 10, 20, 30, 40, 50, 60],
        [1, 10, 20, 30, 30, 30, 30],
        [2, 0, 0, 0, 0, 0, 0],
        [3, 5, 10, 15, 15, 15, 15],
        [4, 0, 0, 0, 0, 0, 0],
      ]),
    );
    expect(image).toMatchObject({ width: 2, height: 5 });
    for (let y = 0; y < 5; y++) {
      expect([...image.data.subarray(y * 6, y * 6 + 6)]).toEqual([10, 20, 30, 40, 50, 60]);
    }
  });

  it('puts transparent pixels over white', () => {
    const image = decodePng(png(2, [[0, 0, 0, 0, 0, 200, 100, 0, 255]], { color: 6 }));
    expect([...image.data]).toEqual([255, 255, 255, 200, 100, 0]);
  });

  it('reads grey and palette images', () => {
    expect([...decodePng(png(2, [[0, 7, 9]], { color: 0 })).data]).toEqual([7, 7, 7, 9, 9, 9]);
    const palette = [1, 2, 3, 4, 5, 6];
    expect([...decodePng(png(2, [[0, 1, 0]], { color: 3, palette })).data]).toEqual([
      4, 5, 6, 1, 2, 3,
    ]);
  });

  it('says what it cannot read', () => {
    expect(() => decodePng(Buffer.from('GIF89a...'))).toThrow(/not a PNG/);
    expect(() => decodePng(png(1, [[0, 0, 0, 0, 0, 0, 0]], { depth: 16 }))).toThrow(/16 bits/);
    expect(() => decodePng(png(1, [[0, 0, 0, 0]], { interlaced: true }))).toThrow(/interlaced/);
  });
});

describe('shrink', () => {
  it('averages what each new pixel covers', () => {
    const data = new Uint8Array([0, 0, 0, 100, 100, 100, 200, 200, 200]);
    expect([...shrink({ data, width: 3, height: 1 }, 1, 1).data]).toEqual([100, 100, 100]);
    // Half of the one in the middle goes to each side.
    expect([...shrink({ data, width: 3, height: 1 }, 2, 1).data]).toEqual([
      33, 33, 33, 167, 167, 167,
    ]);
  });
});
