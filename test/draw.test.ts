import { describe, expect, it } from 'vitest';

import { displayPathOf, selectShots } from '../src/capture.js';
import { closeUpHtml, veil, windowHtml } from '../src/draw.js';
import { layoutFor } from '../src/sheet.js';
import type { Config } from '../src/types.js';
import { paper, word } from './place/scene.js';

describe('veil', () => {
  it('dims everything but the area, with air, without leaving the screen', () => {
    const v = veil({ width: 1440, height: 900 }, { x: 5, y: 850, width: 100, height: 60 });
    expect(v.rect).toEqual({ x: 0, y: 840, width: 115, height: 60 });
    expect(v.path).toContain('M0 0H1440V900H0Z');
    expect(v.path).toContain('M0 840H115V900H0Z');
  });
});

describe('windowHtml', () => {
  it('escapes what it shows in the address bar', () => {
    const html = windowHtml({
      screen: { width: 1440, height: 900 },
      area: { x: 10, y: 10, width: 100, height: 50 },
      domain: 'app.test',
      path: '/search?q=<b>&x=1',
      width: 560,
      image: 'full.png',
      tag: 'Close-up →',
    });
    expect(html).toContain('app.test/search?q=&lt;b&gt;&amp;x=1');
    expect(html).not.toContain('<b>');
  });
});

describe('closeUpHtml', () => {
  it('numbers the legend in reading order, not in config order', () => {
    const { canvas, legend } = closeUpHtml({
      crop: { width: 400, height: 200 },
      callouts: [
        { box: { x: 10, y: 150, width: 50, height: 20 }, text: 'Bottom' },
        { box: { x: 10, y: 10, width: 50, height: 20 }, text: 'Top' },
      ],
      drawnWidth: 400,
      image: 'crop.png',
    });
    expect(legend.indexOf('Top')).toBeLessThan(legend.indexOf('Bottom'));
    expect(canvas.match(/class="as-marker"/g)).toHaveLength(2);
  });
});

describe('what a line points at', () => {
  const box = { x: 150, y: 80, width: 80, height: 30 };
  const draw = (pixels = paper(400, 200)): string =>
    closeUpHtml({
      crop: { width: 400, height: 200 },
      callouts: [{ box, text: 'A cell' }],
      drawnWidth: 400,
      image: 'crop.png',
      pixels,
    }).canvas;

  it('is clear on its own when the line goes straight to it', () => {
    expect(draw()).not.toContain('<rect');
  });

  it('gets an outline when the line had to go around text', () => {
    const pixels = paper(400, 200);
    word(pixels, 10, 90, 130);
    word(pixels, 240, 90, 150);
    expect(draw(pixels)).toContain('<rect');
  });
});

describe('layoutFor', () => {
  it('puts a wide strip under the window and anything else beside it', () => {
    expect(layoutFor({ width: 1180, height: 69 }).kind).toBe('stacked');
    expect(layoutFor({ width: 440, height: 294 }).kind).toBe('side');
  });

  it('never draws a close-up at more than twice its size', () => {
    expect(layoutFor({ width: 100, height: 80 }).drawnWidth).toBe(200);
  });
});

describe('shots', () => {
  const config = (names: string[]): Config => ({
    outDir: 'out',
    shots: names.map((name) => ({
      name,
      url: 'https://example.test/',
      callouts: [{ selector: 'h1', text: 'x' }],
    })),
  });

  it('refuses two shots with the same name, since one would overwrite the other', () => {
    expect(() => selectShots(config(['a', 'a']), undefined)).toThrow(/two shots are named "a"/);
  });

  it('refuses names that are not safe file names', () => {
    expect(() => selectShots(config(['../a']), undefined)).toThrow(/letters, digits/);
  });

  it('says which names in --only do not exist', () => {
    expect(() => selectShots(config(['a']), ['a', 'b'])).toThrow(/"b"/);
  });

  it('shows only the file name for local files, so no local path ends up in the image', () => {
    expect(displayPathOf(new URL('file:///Users/someone/project/page.html'))).toBe('/page.html');
    expect(displayPathOf(new URL('https://app.test/a/b?c=1'))).toBe('/a/b?c=1');
  });
});
