import { describe, expect, it } from 'vitest';

import { type Element, findIn } from '../../src/picture/elements.js';

const screen = { width: 400, height: 800 };
const at = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
const leaf = (text: string, box: Element['box'], id?: string): Element => ({
  text,
  ...(box === undefined ? {} : { box }),
  ...(id === undefined ? {} : { id }),
  children: [],
});
const root = (...children: Element[]): Element => ({ box: at(0, 0, 400, 800), children });

describe('findIn', () => {
  it('takes a button and the text inside it as one thing', () => {
    const word = leaf('Skip', at(180, 710, 40, 20));
    const button: Element = { text: 'Skip', box: at(20, 700, 360, 40), children: [word] };
    const list = root(button);
    expect(findIn(list, { text: 'Skip' }, screen, 'ios')).toEqual(button.box);
    expect(findIn(list, { text: 'skip ', tight: true }, screen, 'ios')).toEqual(word.box);
  });

  it('counts two elements with the same box once', () => {
    const list = root(leaf('Next', at(20, 100, 50, 20)), leaf('Next', at(20, 100, 50, 20)));
    expect(findIn(list, { text: 'Next' }, screen, 'ios')).toEqual(at(20, 100, 50, 20));
  });

  it('takes the exact text before a part of one', () => {
    const list = root(leaf('Save as draft', at(0, 0, 90, 20)), leaf('Save', at(0, 50, 40, 20)));
    expect(findIn(list, { text: 'Save' }, screen, 'ios').y).toBe(50);
    expect(findIn(list, { text: 'draft' }, screen, 'ios').y).toBe(0);
  });

  it('only sees what is on the screen, and says what is there', () => {
    const list = root(leaf('Below', at(0, 900, 50, 20)), leaf('Here', at(0, 10, 50, 20)));
    expect(() => findIn(list, { text: 'Below' }, screen, 'android before')).toThrow(
      'android before: the text "Below" is not on the screen. On it now: "Here"',
    );
  });

  it('takes the top one with `first`, among those that are whole', () => {
    const list = root(
      leaf('a', at(0, -10, 50, 40), 'message'),
      leaf('b', at(0, 40, 50, 40), 'message'),
      leaf('c', at(0, 90, 50, 40), 'message'),
    );
    expect(findIn(list, { id: 'message', first: true }, screen, 'ios').y).toBe(40);
    expect(() => findIn(list, { id: 'message' }, screen, 'ios')).toThrow(/on the screen 2 times/);
  });

  it('explains that a selector is for the web', () => {
    expect(() => findIn(root(), '#save', screen, 'ios')).toThrow(/is a web selector/);
  });
});
