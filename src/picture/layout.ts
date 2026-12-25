/**
 * How big each screen is drawn and which sides its notes can go on.
 *
 * GitHub shows a picture about 780 px wide, so past 980 px the notes get too
 * small to read there. Phones go side by side, and wide screens one above the
 * other.
 */
import type { Side } from '../place/lines.js';

export const MAX_WIDTH = 980;
export const PAD = 20;
/** Between a screen and its notes: where the lines turn. */
export const GUTTER = 44;
/** Between one screen and the next. */
export const GAP = 26;

/** Narrower than this for its height, a screen is a phone's. */
const TALL = 0.8;
const TALL_HEIGHT = 620;
const WIDE_HEIGHT = 460;
/** Screens are never drawn much bigger than they are: they would look blurry. */
const MAX_SCALE = 1.25;
const NOTE_WIDTH = 170;
const MIN_NOTE_WIDTH = 118;
const MAX_NOTE_WIDTH = 220;

type Size = { width: number; height: number };

export type Layout = {
  stacked: boolean;
  /** Drawn px for each unit of the screen. The same for both, so that they can be compared. */
  scale: number;
  noteWidth: number;
  /** Where the notes of each screen can go. */
  sides: Side[][];
};

/** The layouts worth trying, the best one first. */
export function layoutsFor(screens: Size[]): Layout[] {
  const widest = Math.max(...screens.map((screen) => screen.width));
  const tallest = Math.max(...screens.map((screen) => screen.height));
  const room = MAX_WIDTH - 2 * PAD;
  const scaleFor = (width: number, height: number): number =>
    Math.min(MAX_SCALE, width / widest, height / tallest);
  const bothSides: Side[] = ['left', 'right'];
  const each = <T>(value: T): T[] => screens.map(() => value);

  if (widest / tallest >= TALL) {
    const height = screens.length > 1 ? WIDE_HEIGHT : TALL_HEIGHT;
    const onRight = scaleFor(room - GUTTER - NOTE_WIDTH, height);
    const onBoth = scaleFor(room - 2 * (GUTTER + MIN_NOTE_WIDTH), height);
    const right: Side[] = ['right'];
    return [
      { stacked: true, scale: onRight, noteWidth: NOTE_WIDTH, sides: each(right) },
      { stacked: true, scale: onBoth, noteWidth: MIN_NOTE_WIDTH, sides: each(bothSides) },
    ];
  }

  if (screens.length === 1) {
    const scale = scaleFor(room - 2 * (GUTTER + NOTE_WIDTH), TALL_HEIGHT);
    const left = (room - 2 * GUTTER - widest * scale) / 2;
    const noteWidth = Math.floor(Math.min(MAX_NOTE_WIDTH, left));
    return [{ stacked: false, scale, noteWidth, sides: [bothSides] }];
  }

  // Notes on the outer sides, so that the two screens stay together.
  const between = GAP + screens.length * (GUTTER + MIN_NOTE_WIDTH);
  const scale = scaleFor((room - between) / screens.length, TALL_HEIGHT);
  const left = (room - GAP) / screens.length - GUTTER - widest * scale;
  return [
    {
      stacked: false,
      scale,
      noteWidth: Math.floor(Math.min(MAX_NOTE_WIDTH, left)),
      sides: screens.map((_, i) => (i === 0 ? ['left'] : ['right'])),
    },
  ];
}
