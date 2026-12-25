/**
 * What is still wrong with a picture once everything has been placed.
 *
 * One number was not enough: "0 points covered" was true of a note nobody could
 * see, of lines that crossed, and of a line that read as an underline.
 */
import type { Box } from '../layout.js';
import { STROKE } from './boxes.js';
import { ENOUGH_CONTRAST, outlineOf } from './colors.js';
import { INK, type Ink } from './ink.js';
import { goesThrough, linesTouch, type Point, segmentsOf } from './lines.js';

export type Problem = {
  /** The note it is about, unless it is the whole picture. */
  note?: number;
  message: string;
};

/** One line to print. */
export const describe = ({ note, message }: Problem): string =>
  note === undefined ? message : `note ${note}: ${message}`;

export type Drawn = { number: number; box: Box; points: Point[]; contrast: number };

/** A few px are the round corner of a button. More is text. */
const SOME_TEXT = 8;
/** How long a line has to run right under text to look like its underline, in px. */
const UNDERLINE = 30;

/** Every px of a path, with the ink that the width of its stroke touches and the ink right above. */
function walk(ink: Ink, points: Point[]): { covered: number; under: number } {
  const isInk = (x: number, y: number): boolean => {
    const column = Math.round(x);
    const row = Math.round(y);
    if (column < 0 || row < 0 || column >= ink.width || row >= ink.height) return false;
    return ink.kind[row * ink.width + column] === INK;
  };
  let covered = 0;
  let under = 0;
  for (const [a, b] of segmentsOf(points)) {
    const upright = a[0] === b[0];
    const length = Math.round(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])));
    for (let i = 0; i <= length; i++) {
      const x = a[0] + ((b[0] - a[0]) * i) / Math.max(1, length);
      const y = a[1] + ((b[1] - a[1]) * i) / Math.max(1, length);
      const touches = [-1, 0, 1].some((d) => (upright ? isInk(x + d, y) : isInk(x, y + d)));
      if (touches) covered++;
      else if (!upright && [2, 3, 4, 5, 6, 7].some((d) => isInk(x, y - d))) under++;
    }
  }
  return { covered, under };
}

const boxesTouch = (a: Box, b: Box): boolean => {
  const apart =
    a.x > b.x + b.width + STROKE ||
    b.x > a.x + a.width + STROKE ||
    a.y > b.y + b.height + STROKE ||
    b.y > a.y + a.height + STROKE;
  const inside = (outer: Box, inner: Box): boolean =>
    outer.x + STROKE < inner.x &&
    outer.y + STROKE < inner.y &&
    outer.x + outer.width > inner.x + inner.width + STROKE &&
    outer.y + outer.height > inner.y + inner.height + STROKE;
  return !apart && !inside(a, b) && !inside(b, a);
};

/** `boxesDrawn` is false when only the lines are, as on a sheet's close-up. */
export function findProblems(ink: Ink, notes: Drawn[], boxesDrawn = true): Problem[] {
  const problems: Problem[] = [];
  notes.forEach((note, i) => {
    const report = (message: string): void => {
      problems.push({ note: note.number, message });
    };
    const line = walk(ink, note.points);
    if (boxesDrawn) {
      const { covered } = walk(ink, outlineOf(note.box));
      if (covered > SOME_TEXT) report(`its box covers text (${covered} px)`);
    }
    if (line.covered > SOME_TEXT) report(`its line covers text (${line.covered} px)`);
    if (line.under >= UNDERLINE)
      report(`its line looks like an underline (${line.under} px right under text)`);
    if (note.contrast < ENOUGH_CONTRAST)
      report(`its color is hard to see there (contrast ${note.contrast.toFixed(1)})`);
    for (const other of notes.slice(i + 1)) {
      if (boxesDrawn && boxesTouch(note.box, other.box))
        report(`its box touches the one of note ${other.number}`);
      if (linesTouch(note.points, other.points, STROKE))
        report(`its line crosses the one of note ${other.number}`);
    }
    for (const other of notes) {
      const isInside =
        note.box.x >= other.box.x &&
        note.box.y >= other.box.y &&
        note.box.x + note.box.width <= other.box.x + other.box.width &&
        note.box.y + note.box.height <= other.box.y + other.box.height;
      if (other !== note && !isInside && goesThrough(note.points, other.box, 0))
        report(`its line goes through the box of note ${other.number}`);
    }
  });
  return problems;
}
