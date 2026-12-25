/**
 * Where the numbered markers go. Pure geometry: boxes in, percentages out.
 */

/** A callout's box, in pixels of the cropped image. */
export type Box = { x: number; y: number; width: number; height: number };

/** The figure's measurements: the crop, and the width it will be drawn at. */
export type Figure = {
  cropWidth: number;
  cropHeight: number;
  drawnWidth: number;
  /** The margin beside the image where the markers live, in px. */
  gutter: number;
  markerRadius: number;
  /** The gap between a line's end and the box it points at, in px of the crop. */
  gapToBox: number;
};

export type Target = { number: number; box: Box };

/** All in percent: of the crop's width for X, of its height for Y. */
export type Marker = {
  number: number;
  side: 'left' | 'right';
  markerY: number;
  fromX: number;
  toX: number;
  toY: number;
};

export type Placement = { markers: Marker[]; bottomPadding: number };

/** Past this percentage of the width, a box belongs to the right half. */
const HALF = 55;

/**
 * Whether the line from one gutter to `box` would run through another callout:
 * a box on the same line, between the gutter and this one.
 */
function crossesAnother(from: 'left' | 'right', box: Box, others: Box[]): boolean {
  const y = box.y + box.height / 2;
  return others.some(
    (other) =>
      other !== box &&
      other.y < y &&
      y < other.y + other.height &&
      (from === 'left' ? other.x < box.x : other.x + other.width > box.x + box.width),
  );
}

/**
 * The side a marker goes on: the box's half, unless the line from there would
 * strike through another callout on the same row and the other side is clear.
 * A search box and a button side by side on the left used to get a line through
 * the search box.
 */
export function sideFor(box: Box, cropWidth: number, others: Box[]): 'left' | 'right' {
  const centerX = ((box.x + box.width / 2) / cropWidth) * 100;
  const preferred = centerX > HALF ? 'right' : 'left';
  const other = preferred === 'left' ? 'right' : 'left';
  return crossesAnother(preferred, box, others) && !crossesAnother(other, box, others)
    ? other
    : preferred;
}

/**
 * Numbers the boxes in reading order: top to bottom, and left to right on the
 * same row.
 *
 * Callouts are listed in the order it makes sense to explain them, which is not
 * the order the eye finds them in. Without this the image starts with a 3 at
 * the top and the legend reads backwards.
 */
export function numberInReadingOrder(boxes: Box[]): Target[] {
  return [...boxes]
    .map((box, order) => ({ box, order }))
    .toSorted((a, b) => {
      // Same ROW is decided by the center, not the top edge: in a row, a tall
      // pill starts higher than the small label next to it, and comparing `y`
      // put the one on the right first.
      const centerA = a.box.y + a.box.height / 2;
      const centerB = b.box.y + b.box.height / 2;
      const sameRow = Math.abs(centerA - centerB) <= Math.min(a.box.height, b.box.height) / 2;
      if (!sameRow) return centerA - centerB;
      return a.box.x - b.box.x || a.order - b.order;
    })
    .map(({ box }, i) => ({ number: i + 1, box }));
}

/**
 * Puts each marker in the gutter and computes the line that joins it to its box.
 *
 * Two rules learned by looking at the result:
 * - the line ends at the box's EDGE, not its center: aiming at the center makes
 *   it cross the control and strike through its text;
 * - the line starts at the marker's edge, not the image's edge, or a visible gap
 *   opens between the number and its line.
 */
export function placeMarkers(targets: Target[], figure: Figure): Placement {
  const { cropWidth: W, cropHeight: H, drawnWidth, gutter, markerRadius, gapToBox } = figure;
  const drawnHeight = (H / W) * drawnWidth;
  const minimumGap = ((2 * markerRadius + 4) / drawnHeight) * 100;
  const fromLeft = (-(gutter - markerRadius) / drawnWidth) * 100;
  const fromRight = 100 + ((gutter - markerRadius) / drawnWidth) * 100;

  const boxes = targets.map((t) => t.box);
  const withSide = targets.map((t) => {
    const side: Marker['side'] = sideFor(t.box, W, boxes);
    const edgeX = side === 'left' ? t.box.x - gapToBox : t.box.x + t.box.width + gapToBox;
    return {
      number: t.number,
      side,
      toX: (edgeX / W) * 100,
      toY: ((t.box.y + t.box.height / 2) / H) * 100,
      fromX: side === 'left' ? fromLeft : fromRight,
    };
  });

  const markers: Marker[] = [];
  let lowest = 0;
  for (const side of ['left', 'right'] as const) {
    const onSide = withSide.filter((m) => m.side === side).toSorted((a, b) => a.toY - b.toY);
    let previous: number | undefined;
    for (const m of onSide) {
      const markerY = previous === undefined ? m.toY : Math.max(m.toY, previous + minimumGap);
      previous = markerY;
      lowest = Math.max(lowest, markerY);
      markers.push({ ...m, markerY });
    }
  }

  // If spacing pushed a marker below the image, the image gets padding and the
  // number lives in it.
  const bottomPadding = lowest > 100 ? lowest - 100 + (markerRadius / drawnHeight) * 100 : 0;

  return { markers, bottomPadding };
}
