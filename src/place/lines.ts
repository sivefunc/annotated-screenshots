/**
 * The line from each box to the edge of the image, where its note is.
 *
 * Every straight line and every line with one turn is tried, on both sides, and
 * the lines of all the notes are chosen together: picking them one by one gave
 * a different picture depending on the order the notes were written in.
 */
import type { Box } from '../layout.js';
import type { Costs } from './ink.js';

export type Side = 'left' | 'right';
export type Point = [x: number, y: number];
/** From the box to the edge of the image. `y` is the height it leaves at. */
export type Line = { side: Side; points: Point[]; y: number; cost: number };

/** How many lines are kept for each note, the cheapest ones. */
const KEPT = 16;
/** How far from its box a line can go before turning, in px. */
const REACH = 90;
/** Going through another note's box is the worst a line can do. */
const THROUGH_A_BOX = 60;
/** Leaving through a box that has this one inside can't be helped. */
const OUT_OF_A_BOX = 4;
/** Two lines that touch, that leave too close to each other, or that leave in the wrong order. */
const TOUCH = 80;
const TOO_CLOSE = 30;
const WRONG_ORDER = 10;
const NO_ROOM = 200;
/** When to stop looking for something better. Never reached with 8 notes or fewer. */
const MAX_STEPS = 200_000;
/** The space between two notes, in px. */
export const NOTE_GAP = 14;

const contains = (outer: Box, inner: Box): boolean =>
  outer.x <= inner.x + 1 &&
  outer.y <= inner.y + 1 &&
  outer.x + outer.width >= inner.x + inner.width - 1 &&
  outer.y + outer.height >= inner.y + inner.height - 1;

/** The straight parts of a line. */
export function segmentsOf(points: Point[]): [Point, Point][] {
  return points.slice(1).map((to, i) => [points[i] ?? to, to]);
}

/** Whether a straight part comes within `gap` px of a rectangle. */
function reaches([a, b]: [Point, Point], box: Box, gap: number): boolean {
  return (
    Math.min(a[0], b[0]) < box.x + box.width + gap &&
    Math.max(a[0], b[0]) > box.x - gap &&
    Math.min(a[1], b[1]) < box.y + box.height + gap &&
    Math.max(a[1], b[1]) > box.y - gap
  );
}

const asBox = ([a, b]: [Point, Point]): Box => ({
  x: Math.min(a[0], b[0]),
  y: Math.min(a[1], b[1]),
  width: Math.abs(a[0] - b[0]),
  height: Math.abs(a[1] - b[1]),
});

export const goesThrough = (points: Point[], box: Box, gap = 3): boolean =>
  segmentsOf(points).some((segment) => reaches(segment, box, gap));

export const linesTouch = (a: Point[], b: Point[], gap = 5): boolean =>
  segmentsOf(a).some((segment) => goesThrough(b, asBox(segment), gap));

/** Every line out of one box, with what it costs on its own. The cheapest first. */
export function candidateLines(
  costs: Costs,
  boxes: Box[],
  index: number,
  sides: readonly Side[],
): Line[] {
  const box = boxes[index];
  if (box === undefined) return [];
  const { width, height } = costs;
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  const middle = box.y + box.height / 2;
  const rest = boxes.filter((_, i) => i !== index);
  const around = rest.filter((other) => contains(other, box)).length;
  const others = rest.filter((other) => !contains(other, box) && !contains(box, other));
  const blocked = (points: Point[]): number =>
    around * OUT_OF_A_BOX +
    others.filter((other) => goesThrough(points, other)).length * THROUGH_A_BOX;

  const all: Line[] = [];
  for (const side of sides) {
    const edge = side === 'left' ? 0 : width;
    const out = side === 'left' ? -1 : 1;
    const start = side === 'left' ? box.x : right;
    const length = (x: number): number => Math.abs(x - edge) * 0.02;

    // Straight out, from anywhere along the side but the corners.
    const corner = Math.min(5, box.height / 3);
    for (let y = box.y + corner; y <= bottom - corner; y++) {
      const points: Point[] = [
        [start, y],
        [edge, y],
      ];
      const cost =
        costs.across(y, start + out * 3, edge) +
        blocked(points) +
        Math.abs(y - middle) * 0.15 +
        length(start);
      all.push({ side, y, points, cost });
    }

    // Up or down first, and then out: for when there is text right beside the box.
    const inset = Math.min(8, box.width / 2);
    for (const [from, way] of [
      [box.y, -1],
      [bottom, 1],
    ] as const) {
      for (let distance = 4; distance <= REACH; distance++) {
        const y = from + way * distance;
        if (y < 4 || y > height - 4) break;
        for (let x = box.x + inset; x <= right - inset + 1e-9; x += 3) {
          const own =
            costs.down(x, from + way * 3, y) +
            costs.across(y, x, edge) +
            6 +
            distance * 0.3 +
            length(x);
          if (own >= 400) continue;
          const points: Point[] = [
            [x, from],
            [x, y],
            [edge, y],
          ];
          all.push({ side, y, points, cost: own + blocked(points) });
        }
      }
    }
  }
  all.sort((a, b) => a.cost - b.cost || a.y - b.y);

  // Not two that are almost the same, or the choice would be between equals.
  const kept: Line[] = [];
  const alike = (a: Line, b: Line): boolean =>
    a.side === b.side &&
    a.points.length === b.points.length &&
    Math.abs(a.y - b.y) < 6 &&
    Math.abs((a.points[0]?.[0] ?? 0) - (b.points[0]?.[0] ?? 0)) < 14;
  for (const side of sides) {
    let count = 0;
    for (const line of all) {
      if (count >= KEPT / sides.length) break;
      if (line.side !== side || kept.some((other) => alike(line, other))) continue;
      kept.push(line);
      count++;
    }
  }
  return kept.toSorted((a, b) => a.cost - b.cost);
}

/** What two lines cost each other. `first` is the one whose box is read first. */
function between(first: Line, second: Line): number {
  let cost = linesTouch(first.points, second.points) ? TOUCH : 0;
  if (first.side === second.side) {
    if (Math.abs(first.y - second.y) < 9) cost += TOO_CLOSE;
    if (first.y > second.y) cost += WRONG_ORDER;
  }
  return cost;
}

/**
 * One line for each note, chosen together: the cheapest set of all.
 *
 * `options[i]` are the candidates of the note `i`, `order` the notes in reading
 * order, `heights` how tall each note is and `room` how tall the image is.
 */
export function chooseLines(
  options: Line[][],
  order: number[],
  heights: number[],
  room: number,
): Line[] {
  // The least that the notes from here on can cost, to stop early on a bad path.
  const least = Array.from({ length: order.length + 1 }, () => 0);
  for (let i = order.length - 1; i >= 0; i--) {
    least[i] = (least[i + 1] ?? 0) + (options[order[i] ?? 0]?.[0]?.cost ?? 0);
  }
  let best: { cost: number; lines: Line[] } = { cost: Infinity, lines: [] };
  let steps = 0;
  const chosen: Line[] = [];
  const tryFrom = (i: number, cost: number, used: Record<Side, number>): void => {
    if (cost + (least[i] ?? 0) >= best.cost || ++steps > MAX_STEPS) return;
    const note = order[i];
    if (note === undefined) {
      best = { cost, lines: [...chosen] };
      return;
    }
    for (const line of options[note] ?? []) {
      let more = line.cost;
      for (const earlier of chosen) more += between(earlier, line);
      const taken = used[line.side] + (heights[note] ?? 0) + NOTE_GAP;
      if (taken - NOTE_GAP > room) more += NO_ROOM;
      chosen.push(line);
      tryFrom(i + 1, cost + more, { ...used, [line.side]: taken });
      chosen.pop();
    }
  };
  tryFrom(0, 0, { left: 0, right: 0 });

  const lines: Line[] = [];
  order.forEach((note, i) => {
    const line = best.lines[i];
    if (line !== undefined) lines[note] = line;
  });
  return lines;
}
