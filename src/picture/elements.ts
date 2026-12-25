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

/** The part of a box that is on the screen. */
function visible(box: Box, screen: Size): Box | undefined {
  const x = Math.max(0, box.x);
  const y = Math.max(0, box.y);
  const width = Math.min(screen.width, box.x + box.width) - x;
  const height = Math.min(screen.height, box.y + box.height) - y;
  return width < 1 || height < 1 ? undefined : { x, y, width, height };
}

function matching(elements: Element[], at: Exclude<At, string>): Element[] {
  if ('id' in at) return elements.filter((element) => element.id === at.id);
  if (!('text' in at)) return [];
  const wanted = plain(at.text);
  const exact = elements.filter((element) => plain(element.text ?? '') === wanted);
  if (exact.length > 0) return exact;
  return elements.filter((element) => plain(element.text ?? '').includes(wanted));
}

/** Where something is on a screen, or an error with what is there instead. */
export function findIn(root: Element, at: At, screen: Size, label: string): Box {
  if (typeof at === 'string') {
    throw new Error(`${label}: "${at}" is a web selector. Here use { id }, { text } or { box }`);
  }
  if ('box' in at) {
    const [x, y, width, height] = at.box;
    return { x, y, width, height };
  }
  const elements = allOf(root);
  const seen = matching(elements, at).flatMap(({ box }) => {
    const part = box === undefined ? undefined : visible(box, screen);
    if (box === undefined || part === undefined) return [];
    const whole = part.width >= box.width - 1 && part.height >= box.height - 1;
    return [{ box: part, whole }];
  });
  // A button and the text inside it both say the same: they are one thing.
  const isTight = 'text' in at && (at.tight ?? false);
  const single = seen.filter(
    (one, i) =>
      !seen.some((other, j) => {
        if (i === j) return false;
        const [outer, inner] = isTight ? [one, other] : [other, one];
        const isSame = contains(outer.box, inner.box) && contains(inner.box, outer.box);
        return isSame ? j < i : contains(outer.box, inner.box);
      }),
  );
  const texts = elements.flatMap(({ text, box }) =>
    text !== undefined && text.trim() !== '' && box !== undefined && visible(box, screen)
      ? [text.trim()]
      : [],
  );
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
