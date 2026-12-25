import { describe, expect, it } from 'vitest';

import type { Box } from '../../src/layout.js';
import { place, type PlacedNote } from '../../src/place/index.js';
import { INK, inkMap, RULE } from '../../src/place/ink.js';
import { linesTouch, type Point } from '../../src/place/lines.js';
import { placeNotes } from '../../src/place/margin.js';
import { card, fill, paper, randomPage, word } from './scene.js';

const notesAt = (boxes: Box[], height = 40): { box: Box; height: number }[] =>
  boxes.map((box) => ({ box, height }));

function only<T>(items: T[]): T {
  const [first] = items;
  if (first === undefined) throw new Error('nothing there');
  return first;
}

/** The part of a line that goes from the edge of the image to its number. */
const inMargin = (note: PlacedNote): Point[] => {
  const y = note.points.at(-1)?.[1] ?? 0;
  return [
    [0, y],
    [note.turn, y],
    [note.turn, note.middle],
    [44, note.middle],
  ];
};

describe('inkMap', () => {
  const kindAt = (image: ReturnType<typeof paper>, x: number, y: number): number | undefined =>
    inkMap(image).kind[y * image.width + x];

  it('takes very pale text as ink, and the side of a card as a rule', () => {
    const image = paper();
    word(image, 50, 50, 60, [225, 225, 225]);
    card(image, { x: 40, y: 120, width: 200, height: 60 });
    expect(kindAt(image, 50, 55)).toBe(INK);
    expect(kindAt(image, 140, 120)).toBe(RULE);
    expect(kindAt(image, 40, 150)).toBe(RULE);
  });

  it('finds nothing on a gradient', () => {
    const image = paper(100, 200);
    for (let y = 0; y < 200; y++) fill(image, { x: 0, y, width: 100, height: 1 }, [y, y, 255]);
    expect(inkMap(image).kind.every((kind) => kind === 0)).toBe(true);
  });
});

describe('boxes', () => {
  it('get smaller at the edge of the image instead of moving over', () => {
    const image = paper();
    const note = only(place(image, notesAt([{ x: 0, y: 50, width: 50, height: 20 }])).notes);
    expect(note.box.x).toBeGreaterThan(0);
    expect(note.box.x + note.box.width).toBeCloseTo(53);
  });

  it('leave each other alone when there is little room between them', () => {
    const { notes, problems } = place(
      paper(),
      notesAt([
        { x: 100, y: 50, width: 60, height: 20 },
        { x: 166, y: 50, width: 60, height: 20 },
      ]),
    );
    expect(problems).toEqual([]);
    const [left, right] = notes;
    expect((left?.box.x ?? 0) + (left?.box.width ?? 0)).toBeLessThan(right?.box.x ?? 0);
  });
});

describe('lines', () => {
  it('go around the text that is right beside the box', () => {
    const image = paper();
    const box = { x: 180, y: 100, width: 50, height: 10 };
    word(image, 180, 100, 46);
    word(image, 20, 100, 140);
    word(image, 250, 100, 150);
    const { notes, problems } = place(image, notesAt([box]));
    expect(only(notes).points).toHaveLength(3);
    expect(problems).toEqual([]);
  });

  it('go straight out when nothing is in the way', () => {
    const image = paper();
    word(image, 40, 100, 46);
    const note = only(place(image, notesAt([{ x: 40, y: 100, width: 50, height: 10 }])).notes);
    expect(note.points).toHaveLength(2);
    expect(note.side).toBe('left');
  });

  it('keep the side they are given', () => {
    const note = only(
      place(paper(), [{ box: { x: 40, y: 100, width: 50, height: 10 }, height: 40, side: 'right' }])
        .notes,
    );
    expect(note.side).toBe('right');
  });
});

describe('random pages', () => {
  const pages = Array.from({ length: 24 }, (_, i) => randomPage(i + 1));

  it('never cover text, and no lines cross, on the image or beside it', () => {
    for (const { image, boxes } of pages) {
      const { notes, problems } = place(image, notesAt(boxes));
      expect(problems.filter(({ message }) => /covers|crosses|through/.test(message))).toEqual([]);
      for (const side of ['left', 'right']) {
        const group = notes.filter((note) => note.side === side).map(inMargin);
        group.forEach((line, i) => {
          for (const other of group.slice(i + 1)) expect(linesTouch(line, other, 1)).toBe(false);
        });
      }
    }
  });

  it('come out the same whatever order the notes are written in', () => {
    for (const { image, boxes } of pages.slice(0, 8)) {
      const straight = place(image, notesAt(boxes)).notes;
      const backwards = place(image, notesAt(boxes.toReversed())).notes.toReversed();
      expect(backwards).toEqual(straight);
    }
  });
});

describe('placeNotes', () => {
  it.each([1, 3, 6, 10])('never crosses the turns of %i notes, wherever they bunch up', (count) => {
    for (const start of [2, 300, 580]) {
      const sizes = Array.from({ length: count }, (_, index) => ({
        index,
        y: start + index * 3,
        height: 34,
      }));
      const spots = placeNotes(sizes, 620).map((spot) => ({ ...spot, y: start + spot.index * 3 }));
      const lines = spots.map(({ y, turn, middle }): Point[] => [
        [0, y],
        [turn, y],
        [turn, middle],
        [90, middle],
      ]);
      lines.forEach((line, i) => {
        for (const other of lines.slice(i + 1)) expect(linesTouch(line, other, 1)).toBe(false);
      });
      const gaps = spots.slice(1).map((spot, i) => spot.top - (spots[i]?.top ?? 0));
      expect(Math.min(34 + 14, ...gaps)).toBeCloseTo(34 + 14);
    }
  });
});

describe('colors', () => {
  const button = { x: 100, y: 100, width: 120, height: 40 };

  it('changes a color that would not show', () => {
    const plain = place(paper(), notesAt([button]));
    expect(only(plain.notes).color).toBe('#16a34a');
    const green = paper();
    fill(green, { x: 0, y: 0, width: 420, height: 300 }, [22, 163, 74]);
    const { notes, problems } = place(green, notesAt([button]));
    expect(only(notes).color).not.toBe('#16a34a');
    // Nothing in the palette reads well on that green, and it says so.
    expect(problems.map((problem) => problem.message)).toEqual([
      expect.stringMatching(/hard to see/),
    ]);
  });

  it('does not repeat a color in the same picture', () => {
    const { notes } = place(paper(), notesAt([button]), { taken: ['#16a34a'] });
    expect(only(notes).color).toBe('#ea580c');
  });
});

describe('problems', () => {
  it('reports a box that no side can save from covering text', () => {
    const image = paper();
    for (let y = 40; y < 200; y += 11) word(image, 20, y, 380);
    const { problems } = place(image, notesAt([{ x: 150, y: 90, width: 90, height: 40 }]));
    expect(problems.some(({ message }) => message.includes('covers text'))).toBe(true);
  });

  it('refuses a box outside the image, with its numbers', () => {
    expect(() => place(paper(), notesAt([{ x: 900, y: 10, width: 20, height: 20 }]))).toThrow(
      /note 1 points outside the image: its box is \[900, 10, 20, 20\]/,
    );
    expect(() => place(paper(), notesAt([{ x: 10, y: 10, width: -5, height: 20 }]))).toThrow(
      /outside the image/,
    );
  });
});
