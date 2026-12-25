/**
 * The list of everything on a screen, as phones and Trazo give it, and how to
 * find something in it.
 */
import type { Box } from '../layout.js';
import { nameOf, pickOne } from './device.js';
import type { At } from './types.js';

export type Element = {
  id?: string;
  text?: string;
  box?: Box;
  /** What some lists say about it: a bar of the system, the keyboard, a question or one of its buttons. */
  kind?: 'bar' | 'keyboard' | 'alert' | 'button';
  /** Whose screen it is, for the first element of each app. */
  app?: string;
  /** A field where the keyboard types, and one with nothing in it. */
  isFocused?: boolean;
  isEmpty?: boolean;
  children: Element[];
};

type Size = { width: number; height: number };

const plain = (text: string): string => text.replace(/\s+/g, ' ').trim().toLowerCase();

/** Every element, parents before their children. */
export function allOf(root: Element): Element[] {
  return [root, ...root.children.flatMap(allOf)];
}

const contains = (outer: Box, inner: Box): boolean =>
  outer.x <= inner.x + 1 &&
  outer.y <= inner.y + 1 &&
  outer.x + outer.width >= inner.x + inner.width - 1 &&
  outer.y + outer.height >= inner.y + inner.height - 1;

/** The part of a box that can be seen. */
function visible(box: Box, area: Box): Box | undefined {
  const x = Math.max(area.x, box.x);
  const y = Math.max(area.y, box.y);
  const width = Math.min(area.x + area.width, box.x + box.width) - x;
  const height = Math.min(area.y + area.height, box.y + box.height) - y;
  return width < 1 || height < 1 ? undefined : { x, y, width, height };
}

/** What says exactly a text and can be seen, or if nothing does, what has it as a part. */
function matching(
  elements: Element[],
  at: Exclude<At, string>,
  isSeen: (element: Element) => boolean,
): Element[] {
  if ('id' in at) return elements.filter((element) => element.id === at.id);
  if (!('text' in at)) return [];
  const wanted = plain(at.text);
  const exact = elements.filter((element) => plain(element.text ?? '') === wanted);
  if (exact.some(isSeen)) return exact;
  return elements.filter((element) => plain(element.text ?? '').includes(wanted));
}

/**
 * The bubble or the row a text is in: the closest parent with an id, if it says
 * nothing else and is not much bigger. A phone doesn't say what is painted.
 */
function holderOf(root: Element, element: Element): Element {
  const { box, text } = element;
  if (box === undefined) return element;
  const isAround = (parent: Element): boolean => {
    const outer = parent.box;
    if (outer === undefined || parent.id === undefined || !contains(outer, box)) return false;
    if (outer.height > box.height * 3 || outer.width > box.width + box.height * 4) return false;
    const inside = allOf(parent);
    return (
      inside.includes(element) && inside.every((one) => one.text === undefined || one.text === text)
    );
  };
  // Parents come before their children, so the last one is the closest.
  return allOf(root).findLast((parent) => parent !== element && isAround(parent)) ?? element;
}

/** How much of a screen a bar can take, at most. */
const BAR_SHARE = 0.2;

/**
 * The bars on top of what scrolls, and what is left between them. An iPhone lists
 * what went under its title bar as if it could be seen, and doesn't say what is
 * on top of what. A bar is as wide as the screen, short, and close to its edge.
 */
export function barsOf(root: Element, screen: Size): { bars: Element[]; area: Box } {
  const all = allOf(root);
  const bars = all.filter((element) => {
    const { id, box, kind } = element;
    if (kind === 'bar') return true;
    if (box === undefined || box.width < screen.width * 0.95) return false;
    if (box.height < 30 || box.height > screen.height * BAR_SHARE) return false;
    // iOS also lists the shade it draws behind a bar. There is nothing in it.
    const says = allOf(element).some((one) => one.id !== undefined || one.text !== undefined);
    if (!says) return false;
    // The rows of a list can be like that too, but they come with others that have the same id.
    if (id !== undefined && all.filter((one) => one.id === id).length > 1) return false;
    const below = screen.height - box.y - box.height;
    return Math.min(box.y, below) >= 0 && Math.min(box.y, below) < screen.height * 0.1;
  });
  let top = 0;
  let bottom = screen.height;
  for (const { box } of bars) {
    if (box === undefined) continue;
    if (box.y < screen.height / 2) top = Math.max(top, box.y + box.height);
    else bottom = Math.min(bottom, box.y);
  }
  return { bars, area: { x: 0, y: top, width: screen.width, height: bottom - top } };
}

/**
 * Where something is on a screen, or an error with what is there instead. With
 * `hasBars`, what is under them can't be seen.
 */
export function findIn(root: Element, at: At, screen: Size, label: string, hasBars = false): Box {
  if (typeof at === 'string') {
    throw new Error(`${label}: "${at}" is a web selector. Here use { id }, { text } or { box }`);
  }
  if ('box' in at) {
    const [x, y, width, height] = at.box;
    return { x, y, width, height };
  }
  const elements = allOf(root);
  const whole: Box = { x: 0, y: 0, ...screen };
  const { bars, area } = hasBars ? barsOf(root, screen) : { bars: [], area: whole };
  const onBars = new Set(bars.flatMap(allOf));
  const partOf = (element: Element): Box | undefined =>
    element.box && visible(element.box, onBars.has(element) ? whole : area);
  const isTight = 'text' in at && (at.tight ?? false);
  const isText = 'text' in at && !isTight;
  const isSeen = (element: Element): boolean => partOf(element) !== undefined;
  const seen = matching(elements, at, isSeen).flatMap((match) => {
    const element = isText && partOf(match) !== undefined ? holderOf(root, match) : match;
    const { box } = element;
    const part = partOf(element);
    if (box === undefined || part === undefined) return [];
    const isWhole = part.width >= box.width - 1 && part.height >= box.height - 1;
    return [{ box: part, whole: isWhole }];
  });
  // A button and the text inside it both say the same: they are one thing.
  const single = seen.filter(
    (one, i) =>
      !seen.some((other, j) => {
        if (i === j) return false;
        const [outer, inner] = isTight ? [one, other] : [other, one];
        const isSame = contains(outer.box, inner.box) && contains(inner.box, outer.box);
        return isSame ? j < i : contains(outer.box, inner.box);
      }),
  );
  const texts = elements.flatMap((element) => {
    const text = element.text?.trim() ?? '';
    return text !== '' && partOf(element) !== undefined ? [text] : [];
  });
  return pickOne(label, at, single, [...new Set(texts)]);
}

/** For what has no list of what is on it. */
export function boxOnly(at: At, label: string): Box {
  if (typeof at !== 'string' && 'box' in at) {
    const [x, y, width, height] = at.box;
    return { x, y, width, height };
  }
  throw new Error(
    `${label}: an image doesn't say where ${nameOf(at)} is. Write its box: { box: [left, top, width, height] }, in px of the image`,
  );
}
