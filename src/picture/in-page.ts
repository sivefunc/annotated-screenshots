/** What runs inside the page. Each function has to work on its own: nothing from out here exists there. */
import type { Box } from '../layout.js';

export type Match = {
  box: Box;
  /** All of it is on the screen, and not cut by a list that scrolls. */
  whole: boolean;
  /** Something else is on top of it. */
  covered: boolean;
};

/**
 * Where some elements are, the part of each that can be seen. With `ofText`,
 * around the text itself, or around the button, bubble or small card it is in.
 */
export function measure(elements: Element[], ofText: 'around' | 'tight' | undefined): Match[] {
  return elements.flatMap((element): Match[] => {
    const style = getComputedStyle(element);
    if (style.visibility === 'hidden' || Number.parseFloat(style.opacity) === 0) return [];
    let rect = element.getBoundingClientRect();
    if (ofText !== undefined && element.childNodes.length > 0) {
      const range = document.createRange();
      range.selectNodeContents(element);
      const text = range.getBoundingClientRect();
      if (text.width > 0) rect = text;
    }

    // What the screen and the lists it is in leave to see.
    let left = Math.max(0, rect.left);
    let top = Math.max(0, rect.top);
    let right = Math.min(innerWidth, rect.right);
    let bottom = Math.min(innerHeight, rect.bottom);
    for (let parent = element.parentElement; parent !== null; parent = parent.parentElement) {
      if (parent === document.body || parent === document.documentElement) break;
      if (getComputedStyle(parent).overflow === 'visible') continue;
      const clip = parent.getBoundingClientRect();
      left = Math.max(left, clip.left);
      top = Math.max(top, clip.top);
      right = Math.min(right, clip.right);
      bottom = Math.min(bottom, clip.bottom);
    }
    const width = right - left;
    const height = bottom - top;
    if (width < 1 || height < 1) return [];

    const spots = [
      [0.5, 0.5],
      [0.1, 0.5],
      [0.9, 0.5],
      [0.5, 0.1],
      [0.5, 0.9],
    ];
    const covered =
      style.pointerEvents !== 'none' &&
      spots.every(([across = 0, down = 0]) => {
        const on = document.elementFromPoint(left + width * across, top + height * down);
        return on !== null && !on.contains(element) && !element.contains(on);
      });
    const whole = width >= rect.width - 1 && height >= rect.height - 1;
    const box = { x: left, y: top, width, height };
    if (ofText !== 'around') return [{ box, whole, covered }];

    // The closest parent that is painted, as long as it says little more than this text.
    const says = (element.textContent ?? '').trim().length;
    for (let parent: Element | null = element; parent !== null; parent = parent.parentElement) {
      const look = getComputedStyle(parent);
      const isList = /auto|scroll/.test(look.overflowY);
      const isMore = (parent.textContent ?? '').trim().length > says * 1.5 + 8;
      if (parent === document.body || isList || isMore) break;
      const isPainted =
        !/^(transparent|rgba\(.*, 0\))$/.test(look.backgroundColor) ||
        (look.borderTopStyle !== 'none' && Number.parseFloat(look.borderTopWidth) > 0);
      if (!isPainted) continue;
      const outer = parent.getBoundingClientRect();
      const x = Math.max(0, outer.left);
      const y = Math.max(0, outer.top);
      const painted = {
        x,
        y,
        width: Math.min(innerWidth, outer.right) - x,
        height: Math.min(innerHeight, outer.bottom) - y,
      };
      return [{ box: painted, whole, covered }];
    }
    return [{ box, whole, covered }];
  });
}

/** What the page says right now, for an error that helps. */
export function textsOnScreen(): string[] {
  const texts = new Set<string>();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode() !== null && texts.size < 40) {
    const text = walker.currentNode.textContent?.trim() ?? '';
    const parent = walker.currentNode.parentElement;
    if (text === '' || parent === null || /^(SCRIPT|STYLE)$/.test(parent.tagName)) continue;
    const { left, top, width, height } = parent.getBoundingClientRect();
    const isSeen =
      width > 0 && height > 0 && top >= 0 && left >= 0 && top < innerHeight && left < innerWidth;
    if (isSeen) texts.add(text.length > 40 ? `${text.slice(0, 39)}…` : text);
  }
  return [...texts];
}
