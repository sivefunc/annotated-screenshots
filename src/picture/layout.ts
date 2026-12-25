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
  /** Drawn px for each unit of each screen. */
  scales: number[];
  noteWidth: number;
  /** Where the notes of each screen can go. */
  sides: Side[][];
};

/**
 * The layouts worth trying, the best one first. `views` are the parts that are
 * shown. `alike` is whether they come from screens of the same size: then they
 * get the same scale, so that they can be compared.
 */
export function layoutsFor(views: Size[], alike: boolean): Layout[] {
  const widest = Math.max(...views.map((view) => view.width));
  const tallest = Math.max(...views.map((view) => view.height));
  const room = MAX_WIDTH - 2 * PAD;
  const scalesFor = (width: number, height: number): number[] =>
    views.map((view) =>
      Math.min(
        MAX_SCALE,
        width / (alike ? widest : view.width),
        height / (alike ? tallest : view.height),
      ),
    );
  const widthAt = (scales: number[]): number =>
    Math.max(...views.map((view, i) => view.width * (scales[i] ?? 1)));
  const bothSides: Side[] = ['left', 'right'];
  const each = <T>(value: T): T[] => views.map(() => value);

  if (views.some((view) => view.width / view.height >= TALL)) {
    const height = views.length > 1 ? WIDE_HEIGHT : TALL_HEIGHT;
    const onRight = scalesFor(room - GUTTER - NOTE_WIDTH, height);
    const onBoth = scalesFor(room - 2 * (GUTTER + MIN_NOTE_WIDTH), height);
    const right: Side[] = ['right'];
    return [
      { stacked: true, scales: onRight, noteWidth: NOTE_WIDTH, sides: each(right) },
      { stacked: true, scales: onBoth, noteWidth: MIN_NOTE_WIDTH, sides: each(bothSides) },
    ];
  }

  if (views.length === 1) {
    const scales = scalesFor(room - 2 * (GUTTER + NOTE_WIDTH), TALL_HEIGHT);
    const left = (room - 2 * GUTTER - widthAt(scales)) / 2;
    const noteWidth = Math.floor(Math.min(MAX_NOTE_WIDTH, left));
    return [{ stacked: false, scales, noteWidth, sides: [bothSides] }];
  }

  // Notes on the outer sides, so that the two screens stay together.
  const between = GAP + views.length * (GUTTER + MIN_NOTE_WIDTH);
  const scales = scalesFor((room - between) / views.length, TALL_HEIGHT);
  const left = (room - GAP) / views.length - GUTTER - widthAt(scales);
  return [
    {
      stacked: false,
      scales,
      noteWidth: Math.floor(Math.min(MAX_NOTE_WIDTH, left)),
      sides: views.map((_, i) => (i === 0 ? ['left'] : ['right'])),
    },
  ];
}
