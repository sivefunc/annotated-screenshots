/**
 * The notes beside the image: each one as close to its line as it fits, in the
 * order the lines leave, joined by turns that never cross.
 */
import { NOTE_GAP } from './lines.js';

export type NoteSize = {
  /** Which note it is: comes back as it was. */
  index: number;
  /** The height its line leaves the image at. */
  y: number;
  height: number;
};

export type NoteSpot = {
  index: number;
  top: number;
  /** The height of its number, in the middle of the note. */
  middle: number;
  /** How far from the image its line turns, in px. */
  turn: number;
};

export type MarginOptions = {
  gap?: number;
  /** Where the first turn goes and how far apart they are, in px from the image. */
  firstTurn?: number;
  turnStep?: number;
};

/** Notes that push each other move as a block, around the middle of where they all wanted to be. */
function spread(notes: NoteSize[], room: number, gap: number): number[] {
  type Block = { count: number; at: number };
  const blocks: Block[] = [];
  const offsets: number[] = [];
  let offset = 0;
  for (const note of notes) {
    offsets.push(offset);
    let block: Block = { count: 1, at: note.y - note.height / 2 - offset };
    offset += note.height + gap;
    for (let last = blocks.at(-1); last !== undefined && last.at > block.at; last = blocks.at(-1)) {
      blocks.pop();
      const count = last.count + block.count;
      block = { count, at: (last.at * last.count + block.at * block.count) / count };
    }
    blocks.push(block);
  }
  const lowest = room - (offset - gap);
  return blocks
    .flatMap((block) => Array.from({ length: block.count }, () => block.at))
    .map((at, i) => Math.max(0, Math.min(lowest, at)) + (offsets[i] ?? 0));
}

/**
 * Which lane each line turns in. They only need different ones while they
 * overlap, and the one that has to go past the others turns further out.
 */
function lanesOf(lines: { y: number; middle: number }[]): number[] {
  const done: { from: number; to: number; lane: number }[] = [];
  return lines.map(({ y, middle }) => {
    const from = Math.min(y, middle) - 3;
    const to = Math.max(y, middle) + 3;
    const crossed = done.filter((other) => from < other.to && to > other.from);
    const lane = crossed.length === 0 ? 0 : Math.max(...crossed.map((other) => other.lane)) + 1;
    done.push({ from, to, lane });
    return lane;
  });
}

export function placeNotes(
  notes: NoteSize[],
  room: number,
  options: MarginOptions = {},
): NoteSpot[] {
  const { gap = NOTE_GAP, firstTurn = 10, turnStep = 5 } = options;
  const sorted = notes.toSorted((a, b) => a.y - b.y);
  const tops = spread(sorted, room, gap);
  const spots = sorted.map((note, i) => {
    const top = tops[i] ?? 0;
    return { index: note.index, y: note.y, top, middle: top + note.height / 2, turn: firstTurn };
  });
  // Going up, the lower line passes the ones above it. Going down, the other way around.
  const up = spots.filter((spot) => spot.middle < spot.y);
  const down = spots.filter((spot) => spot.middle >= spot.y).toReversed();
  for (const group of [up, down]) {
    lanesOf(group).forEach((lane, i) => {
      const spot = group[i];
      if (spot !== undefined) spot.turn = firstTurn + lane * turnStep;
    });
  }
  return spots.map(({ index, top, middle, turn }) => ({ index, top, middle, turn }));
}
