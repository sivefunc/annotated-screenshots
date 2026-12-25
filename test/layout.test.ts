import { describe, expect, it } from 'vitest';

import { type Figure, type Marker, numberInReadingOrder, placeMarkers } from '../src/layout.js';

const FIGURE: Figure = {
  cropWidth: 1080,
  cropHeight: 580,
  drawnWidth: 808,
  gutter: 44,
  markerRadius: 9.5,
  gapToBox: 4,
};

function present<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`missing ${what}`);
  return value;
}

const marker = (markers: Marker[], number: number): Marker =>
  present(
    markers.find((m) => m.number === number),
    `marker ${number}`,
  );

describe('placeMarkers', () => {
  it('puts a box from the left half on the left, ending at its edge', () => {
    const { markers } = placeMarkers(
      [{ number: 1, box: { x: 21, y: 380, width: 512, height: 37 } }],
      FIGURE,
    );
    const m = marker(markers, 1);
    expect(m.side).toBe('left');
    expect(m.toX).toBeCloseTo(((21 - 4) / 1080) * 100, 4);
    expect(m.toY).toBeCloseTo(((380 + 37 / 2) / 580) * 100, 4);
  });

  it('puts a box from the right half on the right', () => {
    const { markers } = placeMarkers(
      [{ number: 1, box: { x: 871, y: 130, width: 178, height: 27 } }],
      FIGURE,
    );
    const m = marker(markers, 1);
    expect(m.side).toBe('right');
    expect(m.toX).toBeCloseTo(((871 + 178 + 4) / 1080) * 100, 4);
  });

  it('starts the line outside the image, at the marker', () => {
    const { markers } = placeMarkers(
      [{ number: 1, box: { x: 21, y: 300, width: 100, height: 20 } }],
      FIGURE,
    );
    const m = marker(markers, 1);
    expect(m.fromX).toBeCloseTo((-(44 - 9.5) / 808) * 100, 4);
    expect(m.fromX).toBeLessThan(0);
  });

  it('keeps the minimum gap between two markers that are close on the same side', () => {
    const boxes = [
      { x: 21, y: 380, width: 512, height: 37 },
      { x: 23, y: 420, width: 807, height: 15 },
    ];
    const { markers } = placeMarkers(
      boxes.map((box, i) => ({ number: i + 1, box })),
      FIGURE,
    );
    const drawnHeight = (FIGURE.cropHeight / FIGURE.cropWidth) * FIGURE.drawnWidth;
    const minimumGap = ((2 * FIGURE.markerRadius + 4) / drawnHeight) * 100;
    const first = marker(markers, 1);
    const second = marker(markers, 2);
    // Greater or equal, not "close to": toBeCloseTo also passes when the gap is
    // SMALLER than the minimum, which is the defect this test exists to catch.
    expect(second.markerY - first.markerY).toBeGreaterThanOrEqual(minimumGap - 1e-9);
    expect(second.toY).toBeCloseTo(((420 + 15 / 2) / 580) * 100, 4);
    expect(second.markerY).toBeGreaterThan(second.toY);
  });

  it('does not separate markers on different sides', () => {
    const boxes = [
      { x: 21, y: 300, width: 200, height: 20 },
      { x: 900, y: 305, width: 150, height: 20 },
    ];
    const { markers } = placeMarkers(
      boxes.map((box, i) => ({ number: i + 1, box })),
      FIGURE,
    );
    expect(marker(markers, 1).markerY).toBeCloseTo(marker(markers, 1).toY, 4);
    expect(marker(markers, 2).markerY).toBeCloseTo(marker(markers, 2).toY, 4);
  });

  it('adds bottom padding when markers are pushed below the image', () => {
    const boxes = [
      { x: 20, y: 560, width: 100, height: 8 },
      { x: 20, y: 566, width: 100, height: 8 },
      { x: 20, y: 572, width: 100, height: 8 },
    ];
    const placement = placeMarkers(
      boxes.map((box, i) => ({ number: i + 1, box })),
      FIGURE,
    );
    expect(placement.bottomPadding).toBeGreaterThan(0);
    const lowest = Math.max(...placement.markers.map((m) => m.markerY));
    expect(lowest).toBeLessThanOrEqual(100 + placement.bottomPadding);
  });

  it('brings the gutter closer in percent when the figure is drawn wider', () => {
    const targets = [{ number: 1, box: { x: 21, y: 300, width: 100, height: 20 } }];
    const narrow = marker(placeMarkers(targets, { ...FIGURE, drawnWidth: 464 }).markers, 1);
    const wide = marker(placeMarkers(targets, { ...FIGURE, drawnWidth: 808 }).markers, 1);
    expect(Math.abs(wide.fromX)).toBeLessThan(Math.abs(narrow.fromX));
  });

  it('moves a marker to the other side when its line would strike through another callout', () => {
    // A search box and a button side by side, both in the left half of a wide strip.
    const search = { x: 20, y: 20, width: 260, height: 36 };
    const button = { x: 300, y: 20, width: 110, height: 36 };
    const { markers } = placeMarkers(
      [
        { number: 1, box: search },
        { number: 2, box: button },
      ],
      { ...FIGURE, cropWidth: 1180, cropHeight: 76 },
    );
    expect(marker(markers, 1).side).toBe('left');
    expect(marker(markers, 2).side).toBe('right');
  });

  it('keeps the usual side when both sides would cross something', () => {
    const left = { x: 20, y: 20, width: 100, height: 36 };
    const middle = { x: 300, y: 20, width: 100, height: 36 };
    const right = { x: 900, y: 20, width: 100, height: 36 };
    const { markers } = placeMarkers(
      [left, middle, right].map((box, i) => ({ number: i + 1, box })),
      { ...FIGURE, cropWidth: 1180, cropHeight: 76 },
    );
    expect(marker(markers, 2).side).toBe('left');
  });

  it('does not move markers of callouts on different rows', () => {
    const { markers } = placeMarkers(
      [
        { number: 1, box: { x: 20, y: 20, width: 260, height: 36 } },
        { number: 2, box: { x: 300, y: 120, width: 110, height: 36 } },
      ],
      FIGURE,
    );
    expect(marker(markers, 2).side).toBe('left');
  });

  it('keeps every number', () => {
    const boxes = [
      { x: 21, y: 380, width: 512, height: 37 },
      { x: 23, y: 420, width: 807, height: 15 },
      { x: 23, y: 72, width: 1034, height: 40 },
    ];
    const { markers } = placeMarkers(
      boxes.map((box, i) => ({ number: i + 1, box })),
      FIGURE,
    );
    expect(markers.map((m) => m.number).toSorted((a, b) => a - b)).toEqual([1, 2, 3]);
  });
});

describe('numberInReadingOrder', () => {
  it('numbers top to bottom', () => {
    const [first] = numberInReadingOrder([
      { x: 21, y: 380, width: 512, height: 37 },
      { x: 23, y: 72, width: 1034, height: 40 },
    ]);
    expect(first).toMatchObject({ number: 1, box: { y: 72 } });
  });

  it('on the same row, left comes first', () => {
    const [first] = numberInReadingOrder([
      { x: 900, y: 130, width: 150, height: 20 },
      { x: 100, y: 130, width: 200, height: 20 },
    ]);
    expect(first?.box.x).toBe(100);
  });

  it('on a row, a tall pill does not beat the small label on its left', () => {
    // The pill starts 6 px higher than the label beside it and used to come first.
    const [first] = numberInReadingOrder([
      { x: 560, y: 8, width: 90, height: 26 },
      { x: 8, y: 14, width: 40, height: 14 },
    ]);
    expect(first?.box.x).toBe(8);
  });

  it('reads a real sheet in order', () => {
    const result = numberInReadingOrder([
      { x: 21, y: 380, width: 512, height: 37 },
      { x: 23, y: 420, width: 807, height: 15 },
      { x: 23, y: 72, width: 1034, height: 40 },
      { x: 871, y: 130, width: 178, height: 27 },
    ]);
    expect(result.map((t) => t.box.y)).toEqual([72, 130, 380, 420]);
    expect(result.map((t) => t.number)).toEqual([1, 2, 3, 4]);
  });

  it('keeps the input order on a full tie', () => {
    const result = numberInReadingOrder([
      { x: 100, y: 200, width: 5, height: 10 },
      { x: 100, y: 200, width: 9, height: 10 },
    ]);
    expect(result.map((t) => t.box.width)).toEqual([5, 9]);
  });

  it('does not mutate its input', () => {
    const boxes = [
      { x: 21, y: 380, width: 512, height: 37 },
      { x: 23, y: 72, width: 1034, height: 40 },
    ];
    const before = JSON.stringify(boxes);
    numberInReadingOrder(boxes);
    expect(JSON.stringify(boxes)).toBe(before);
  });
});
