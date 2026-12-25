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

  it('takes what can be seen before something off the screen with that exact text', () => {
    const list = root(leaf('New', at(0, 900, 50, 20)), leaf('+ New', at(0, 10, 50, 20)));
    expect(findIn(list, { text: 'New' }, screen, 'ios').y).toBe(10);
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

  it('goes around the bubble a text is in, if the bubble says nothing else', () => {
    const text = leaf('See you at six!', at(26, 751, 120, 19));
    const bubble: Element = { id: 'message', box: at(12, 741, 148, 40), children: [text] };
    const other: Element = {
      id: 'message',
      box: at(12, 690, 148, 40),
      children: [leaf('Hello', at(26, 700, 40, 19))],
    };
    const list: Element = { id: 'messages', box: at(0, 0, 400, 800), children: [other, bubble] };
    expect(findIn(root(list), { text: 'See you at six!' }, screen, 'ios')).toEqual(bubble.box);
    const tight = { text: 'See you at six!', tight: true };
    expect(findIn(root(list), tight, screen, 'ios')).toEqual(text.box);
  });
});

describe('what is under a bar', () => {
  // As an iPhone lists it: the title bar, the shade behind it, and a list that goes under both.
  const bar: Element = {
    id: 'Weekend trip',
    box: at(0, 62, 400, 54),
    children: [leaf('Weekend trip', at(148, 73, 105, 21))],
  };
  const shade: Element = { box: at(0, 0, 400, 156), children: [] };
  const message = (y: number): Element => ({
    id: 'message',
    box: at(12, y, 200, 40),
    children: [],
  });
  const list: Element = {
    id: 'messages',
    box: at(0, 0, 400, 800),
    children: [message(13), message(90), message(140), message(200), shade],
  };

  it('is not on the screen', () => {
    const first = { id: 'message', first: true };
    expect(findIn(root(bar, list), first, screen, 'iphone', true).y).toBe(140);
    // Android only lists what can be seen, so there it is taken at its word.
    expect(findIn(root(bar, list), first, screen, 'android').y).toBe(13);
  });

  it('is cut from what goes on below it, and the bar itself can be pointed at', () => {
    expect(findIn(root(bar, list), { id: 'messages' }, screen, 'iphone', true)).toEqual(
      at(0, 116, 400, 684),
    );
    expect(findIn(root(bar, list), { text: 'Weekend trip' }, screen, 'iphone', true).y).toBe(73);
  });

  it('is not hidden by the rows of a list, which are as wide as the screen too', () => {
    const row = (y: number): Element => ({ id: 'row', box: at(0, y, 400, 60), children: [] });
    const rows = root(row(0), row(60), row(120));
    expect(findIn(rows, { id: 'row', first: true }, screen, 'iphone', true).y).toBe(0);
  });
});
