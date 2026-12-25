import { describe, expect, it } from 'vitest';

import { type Device, linkTo, pointOf } from '../../src/picture/device.js';
import { formatNote } from '../../src/picture/draw.js';
import { GAP, GUTTER, layoutsFor, MAX_WIDTH, PAD } from '../../src/picture/layout.js';

describe('layoutsFor', () => {
  it.each([
    [
      'two phones',
      [
        { width: 402, height: 874 },
        { width: 412, height: 915 },
      ],
    ],
    ['one phone', [{ width: 402, height: 874 }]],
    [
      'two forms',
      [
        { width: 440, height: 294 },
        { width: 440, height: 330 },
      ],
    ],
    ['a whole laptop', [{ width: 1440, height: 900 }]],
    [
      'a strip',
      [
        { width: 1180, height: 60 },
        { width: 1180, height: 60 },
      ],
    ],
  ])('never goes past the width GitHub shows well: %s', (_, screens) => {
    for (const layout of layoutsFor(screens, screens[0]?.width === screens[1]?.width)) {
      const widths = screens.map(
        (screen, i) =>
          screen.width * (layout.scales[i] ?? 0) +
          (layout.sides[i]?.length ?? 0) * (GUTTER + layout.noteWidth),
      );
      const row = layout.stacked
        ? Math.max(...widths)
        : widths.reduce((sum, width) => sum + width, GAP * (screens.length - 1));
      expect(row).toBeLessThanOrEqual(MAX_WIDTH - 2 * PAD + 1);
      expect(layout.noteWidth).toBeGreaterThanOrEqual(118);
    }
  });

  it('puts two phones side by side with their notes on the outside, and two forms stacked', () => {
    const phone = { width: 402, height: 874 };
    const [phones] = layoutsFor([phone, phone], true);
    expect(phones).toMatchObject({ stacked: false, sides: [['left'], ['right']] });
    const form = { width: 440, height: 294 };
    expect(layoutsFor([form, form], true)[0]).toMatchObject({ stacked: true });
  });
});

describe('two screens', () => {
  const heightsOf = (views: { width: number; height: number }[], alike: boolean): number[] =>
    views.map((view, i) => view.height * (layoutsFor(views, alike)[0]?.scales[i] ?? 0));

  it('of the same size keep their proportion, so that a taller part looks taller', () => {
    const [short = 0, tall = 0] = heightsOf(
      [
        { width: 440, height: 200 },
        { width: 440, height: 400 },
      ],
      true,
    );
    expect(tall / short).toBeCloseTo(2);
  });

  it('that count in points and in px each fill their place', () => {
    const [iphone = 0, android = 0] = heightsOf(
      [
        { width: 402, height: 874 },
        { width: 1080, height: 2400 },
      ],
      false,
    );
    expect(iphone / android).toBeGreaterThan(0.95);
    expect(iphone / android).toBeLessThan(1.05);
  });
});

describe('linkTo', () => {
  it.each([
    ['http://localhost:4310/', 'chat?messages=60', 'http://localhost:4310/chat?messages=60'],
    ['http://localhost:4310/', '/chat', 'http://localhost:4310/chat'],
    ['http://localhost:4310/app', 'chat', 'http://localhost:4310/app/chat'],
    ['http://localhost:4310/app', '#chat', 'http://localhost:4310/app#chat'],
    ['example://', 'chat', 'example://chat'],
    ['http://localhost:4310/app', '', 'http://localhost:4310/app'],
  ])('%s and %s', (address, link, whole) => {
    expect(linkTo(address, link)).toBe(whole);
  });
});

describe('pointOf', () => {
  const device = { size: { width: 390, height: 780 } } as Device;

  it('takes percentages and px', async () => {
    expect(await pointOf(device, ['50%', 100])).toEqual({ x: 195, y: 100 });
    expect(await pointOf(device, ['10px', '25%'])).toEqual({ x: 10, y: 195 });
  });

  it('refuses anything else', async () => {
    await expect(pointOf(device, ['middle', 0])).rejects.toThrow(/"middle" is not a place/);
  });
});

describe('formatNote', () => {
  it('knows bold and code, and nothing else', () => {
    expect(formatNote('**Now** `a < b` <img>')).toBe(
      '<b>Now</b> <code>a &lt; b</code> &lt;img&gt;',
    );
  });
});
