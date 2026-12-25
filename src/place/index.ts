/**
 * Decides where everything goes on a picture: the box around each thing, the
 * line out of it, the note beside the image, and their color. Pixels and boxes
 * in, positions out. Nothing here opens a browser.
 */
import { type Box, numberInReadingOrder } from '../layout.js';
import { padBoxes } from './boxes.js';
import { outlineOf, type Palette, pickColors } from './colors.js';
import { costsOf, inkMap } from './ink.js';
import { candidateLines, chooseLines, type Point, type Side } from './lines.js';
import { type MarginOptions, placeNotes } from './margin.js';
import type { Pixels } from './pixels.js';
import { findProblems, type Problem } from './problems.js';

export type NoteToPlace = {
  /** What it points at, in px of the image. */
  box: Box;
  /** How tall its text is. */
  height: number;
  /** Where the note goes. Without it, the side that covers less. */
  side?: Side;
};

export type PlacedNote = {
  /** In reading order, from 1. */
  number: number;
  box: Box;
  side: Side;
  /** From the box to the edge of the image. */
  points: Point[];
  color: string;
  contrast: number;
  /** Where the note starts and where its number is, from the top of the image. */
  top: number;
  middle: number;
  /** How far from the image the line turns to get to the number. */
  turn: number;
};

export type PlaceOptions = {
  palette?: Palette;
  /** Colors that are already used in the same picture. */
  taken?: readonly string[];
  /** The first number. */
  from?: number;
  /** `false` when no box is drawn around each thing, only the line that gets to it. */
  drawBoxes?: boolean;
  margin?: MarginOptions;
};

export type Placed = {
  /** In the order they were given. */
  notes: PlacedNote[];
  problems: Problem[];
};

function check(note: NoteToPlace, image: Pixels, index: number): void {
  const { x, y, width, height } = note.box;
  const isInside = x < image.width && y < image.height && x + width > 0 && y + height > 0;
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0 || !isInside) {
    const box = [x, y, width, height].map((value) => Math.round(value)).join(', ');
    throw new Error(
      `note ${index + 1} points outside the image: its box is [${box}] and the image is ${image.width}×${image.height}`,
    );
  }
}

/** `image` at the size it is drawn, since the lines are as wide whatever that is. */
export function place(image: Pixels, notes: NoteToPlace[], options: PlaceOptions = {}): Placed {
  notes.forEach((note, i) => check(note, image, i));
  const ink = inkMap(image);
  const raw = notes.map((note) => note.box);
  // A box has to go around text, so being close to it costs less than for a line.
  const boxes = options.drawBoxes === false ? raw : padBoxes(costsOf(ink, 0.25), raw);
  const order = numberInReadingOrder(raw).map((target) => raw.indexOf(target.box));
  const costs = costsOf(ink);
  const candidates = notes.map((note, i) =>
    candidateLines(costs, boxes, i, note.side === undefined ? ['left', 'right'] : [note.side]),
  );
  const heights = notes.map((note) => note.height);
  const lines = chooseLines(candidates, order, heights, image.height);

  const spots = (['left', 'right'] as const).flatMap((side) =>
    placeNotes(
      lines.flatMap((line, index) =>
        line.side === side ? [{ index, y: line.y, height: heights[index] ?? 0 }] : [],
      ),
      image.height,
      options.margin,
    ),
  );
  const drawn = order.map((note) => {
    const box = boxes[note];
    const line = lines[note]?.points ?? [];
    return options.drawBoxes === false || box === undefined ? [line] : [outlineOf(box), line];
  });
  const colors = pickColors(image, drawn, options.palette ?? 'plain', options.taken);

  const placed = notes.map((_, index): PlacedNote => {
    const line = lines[index];
    const box = boxes[index];
    const rank = order.indexOf(index);
    const color = colors[rank];
    const spot = spots.find((candidate) => candidate.index === index);
    if (!line || !box || !color || !spot) throw new Error(`note ${index + 1} could not be placed`);
    return {
      number: rank + (options.from ?? 1),
      box,
      side: line.side,
      points: line.points,
      ...color,
      top: spot.top,
      middle: spot.middle,
      turn: spot.turn,
    };
  });
  const problems = findProblems(
    ink,
    placed.toSorted((a, b) => a.number - b.number),
    options.drawBoxes,
  );
  return { notes: placed, problems };
}
