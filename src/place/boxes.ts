/**
 * The box drawn around each thing a note points at: a little bigger than the
 * thing, with every side where it covers the least.
 */
import type { Box } from '../layout.js';
import type { Costs } from './ink.js';

/** How far a side usually goes from the element, and the furthest it may go in or out, in px. */
const PAD = 3;
const MAX_PAD = 9;
const MIN_PAD = -2;
/** The width of what gets drawn. */
export const STROKE = 2.5;
/** What a px away from the usual distance costs, and what getting into a neighbor's half does. */
const AWAY = 0.35;
const CROWDS = 12;
const CROWDS_PER_PX = 4;

const SIDES = ['top', 'bottom', 'left', 'right'] as const;
type Sides = Record<(typeof SIDES)[number], number>;

/** How far each side can go before it gets past the middle of the gap to the box next to it. */
function limitsOf(box: Box, others: Box[]): Sides {
  const limits: Sides = { top: MAX_PAD, bottom: MAX_PAD, left: MAX_PAD, right: MAX_PAD };
  const half = (gap: number): number => Math.max(0, (gap - STROKE - 1) / 2);
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  for (const other of others) {
    const otherRight = other.x + other.width;
    const otherBottom = other.y + other.height;
    if (Math.min(right, otherRight) > Math.max(box.x, other.x)) {
      if (other.y >= bottom) limits.bottom = Math.min(limits.bottom, half(other.y - bottom));
      if (otherBottom <= box.y) limits.top = Math.min(limits.top, half(box.y - otherBottom));
    }
    if (Math.min(bottom, otherBottom) > Math.max(box.y, other.y)) {
      if (other.x >= right) limits.right = Math.min(limits.right, half(other.x - right));
      if (otherRight <= box.x) limits.left = Math.min(limits.left, half(box.x - otherRight));
    }
  }
  return limits;
}

/** The padded box, never past the image: at its edge it gets smaller instead of moving over. */
function padded(box: Box, pads: Sides, image: { width: number; height: number }): Box {
  const inside = STROKE / 2 + 0.25;
  const x = Math.max(inside, box.x - pads.left);
  const y = Math.max(inside, box.y - pads.top);
  const right = Math.min(image.width - inside - 1, box.x + box.width + pads.right);
  const bottom = Math.min(image.height - inside - 1, box.y + box.height + pads.bottom);
  return { x, y, width: right - x, height: bottom - y };
}

function costOfSide(costs: Costs, side: keyof Sides, box: Box): number {
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  if (side === 'top') return costs.across(box.y, box.x, right);
  if (side === 'bottom') return costs.across(bottom, box.x, right);
  if (side === 'left') return costs.down(box.x, box.y, bottom);
  return costs.down(right, box.y, bottom);
}

export function padBoxes(costs: Costs, boxes: Box[]): Box[] {
  return boxes.map((box, index) => {
    const limits = limitsOf(
      box,
      boxes.filter((_, i) => i !== index),
    );
    const pads: Sides = {
      top: Math.min(PAD, limits.top),
      bottom: Math.min(PAD, limits.bottom),
      left: Math.min(PAD, limits.left),
      right: Math.min(PAD, limits.right),
    };
    // Twice, because moving one side changes how long the others are.
    for (let round = 0; round < 2; round++) {
      for (const side of SIDES) {
        let best = { cost: Infinity, pad: pads[side] };
        for (let pad = MIN_PAD; pad <= MAX_PAD; pad += 0.5) {
          const over = pad - limits[side];
          const cost =
            costOfSide(costs, side, padded(box, { ...pads, [side]: pad }, costs)) +
            Math.abs(pad - PAD) * AWAY +
            (over > 0 ? CROWDS + over * CROWDS_PER_PX : 0);
          if (cost < best.cost) best = { cost, pad };
        }
        pads[side] = best.pad;
      }
    }
    return padded(box, pads, costs);
  });
}
