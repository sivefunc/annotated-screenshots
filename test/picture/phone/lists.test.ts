import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { type Element, findIn } from '../../../src/picture/elements.js';
import { parseDump } from '../../../src/picture/phone/android.js';
import { parseInspection } from '../../../src/picture/phone/maestro.js';
import { parseHierarchy } from '../../../src/picture/phone/xcode.js';
import type { At } from '../../../src/picture/types.js';

// What a real iPhone and a real Android answered for the app in examples/phones.
const read = (name: string): string =>
  readFileSync(new URL(`./lists/${name}`, import.meta.url), 'utf8');
const phones = {
  'an iPhone, by Xcode': {
    list: parseHierarchy(read('iphone-xcode.txt')),
    screen: { width: 402, height: 874 },
    hasBars: true,
    barEnds: 116,
  },
  'an iPhone, by Maestro': {
    list: parseInspection(read('iphone-maestro.json')),
    screen: { width: 402, height: 874 },
    hasBars: true,
    barEnds: 116,
  },
  Android: {
    list: parseDump(read('android.xml')),
    screen: { width: 1080, height: 2400 },
    hasBars: false,
    barEnds: 283,
  },
};

describe.each(Object.entries(phones))('a real list from %s', (name, phone) => {
  const { list, screen, hasBars, barEnds } = phone;
  const find = (at: At, where: Element = list): ReturnType<typeof findIn> =>
    findIn(where, at, screen, name, hasBars);

  it('has the list, by its id, below the title bar', () => {
    const messages = find({ id: 'messages' });
    expect(messages.width).toBe(screen.width);
    expect(messages.y).toBeGreaterThanOrEqual(barEnds);
  });

  it('has the first message that can be seen, and it is not under the bar', () => {
    const first = find({ id: 'message', first: true });
    expect(first.y).toBeGreaterThanOrEqual(barEnds);
    expect(first.height).toBeGreaterThan(screen.height * 0.03);
  });

  it('goes around the bubble a text is in', () => {
    const text = 'Perfect. Who drives?';
    const around = find({ text });
    const tight = find({ text, tight: true });
    expect(around.width).toBeGreaterThanOrEqual(tight.width);
    expect(around.height).toBeGreaterThan(screen.height * 0.03);
  });

  it('says what is there when something is not', () => {
    expect(() => find({ text: 'Nobody said this' })).toThrow(/On it now: .*"Weekend trip"/);
  });
});
