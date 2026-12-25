/**
 * What a line would run over: text, or only the edge of a card.
 *
 * They are told apart by SHAPE, not by contrast: an edge that goes on straight
 * for a while with nothing crossing it is a border, and everything else is ink,
 * however pale. Pale text used to count as nothing and got struck through.
 */
import type { Pixels } from './pixels.js';

export const PLAIN = 0;
/** A divider, or the side of a card or a field. */
export const RULE = 1;
/** Text and icons. */
export const INK = 2;
/** Ink everywhere around: a photo. No way around it, so it costs less. */
export const TEXTURE = 3;

export type Ink = {
  width: number;
  height: number;
  /** PLAIN, RULE, INK or TEXTURE, for every pixel. */
  kind: Uint8Array;
  /** 1 where a level rule runs, and where an upright one does. */
  levelRules: Uint8Array;
  uprightRules: Uint8Array;
};

/** The smallest change of color that counts as an edge, out of 255. */
const EDGE = 10;
/** How long an edge has to go on straight to be a rule, in px. */
const RULE_LENGTH = 24;
/** Half the side of the square looked at to tell a photo from text. */
const TEXTURE_REACH = 15;
const TEXTURE_SHARE = 0.8;

/** Marks the edges that go on for RULE_LENGTH with no edge crossing them. */
function longRuns(
  edges: Uint8Array,
  crossing: Uint8Array,
  lines: number,
  length: number,
  indexOf: (line: number, along: number) => number,
): Uint8Array {
  const rules = new Uint8Array(edges.length);
  for (let line = 0; line < lines; line++) {
    let start = 0;
    for (let along = 0; along <= length; along++) {
      const index = indexOf(line, along);
      if (along < length && edges[index] === 1 && crossing[index] === 0) continue;
      if (along - start >= RULE_LENGTH) {
        for (let i = start; i < along; i++) rules[indexOf(line, i)] = 1;
      }
      start = along + 1;
    }
  }
  return rules;
}

/** Turns the ink that fills its surroundings into TEXTURE. */
function markTexture(kind: Uint8Array, width: number, height: number): void {
  // Running sums: how much ink there is in any rectangle, in four lookups.
  const row = width + 1;
  const sum = new Uint32Array(row * (height + 1));
  const total = (x: number, y: number): number => sum[y * row + x] ?? 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const here = kind[y * width + x] === INK ? 1 : 0;
      sum[(y + 1) * row + x + 1] = total(x + 1, y) + total(x, y + 1) - total(x, y) + here;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (kind[y * width + x] !== INK) continue;
      const x1 = Math.max(0, x - TEXTURE_REACH);
      const x2 = Math.min(width, x + TEXTURE_REACH + 1);
      const y1 = Math.max(0, y - TEXTURE_REACH);
      const y2 = Math.min(height, y + TEXTURE_REACH + 1);
      const ink = total(x2, y2) - total(x2, y1) - total(x1, y2) + total(x1, y1);
      if (ink > TEXTURE_SHARE * (x2 - x1) * (y2 - y1)) kind[y * width + x] = TEXTURE;
    }
  }
}

export function inkMap(image: Pixels): Ink {
  const { data, width, height } = image;
  const size = width * height;
  const differ = (a: number, b: number): boolean => {
    for (let c = 0; c < 3; c++) {
      if (Math.abs((data[a * 3 + c] ?? 0) - (data[b * 3 + c] ?? 0)) >= EDGE) return true;
    }
    return false;
  };
  const level = new Uint8Array(size);
  const upright = new Uint8Array(size);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (x + 1 < width && differ(i, i + 1)) upright[i] = upright[i + 1] = 1;
      if (y + 1 < height && differ(i, i + width)) level[i] = level[i + width] = 1;
    }
  }
  const levelRules = longRuns(level, upright, height, width, (y, x) => y * width + x);
  const uprightRules = longRuns(upright, level, width, height, (x, y) => y * width + x);
  const kind = new Uint8Array(size);
  for (let i = 0; i < size; i++) {
    if (levelRules[i] === 1 || uprightRules[i] === 1) kind[i] = RULE;
    else if (level[i] === 1 || upright[i] === 1) kind[i] = INK;
  }
  markTexture(kind, width, height);
  return { width, height, kind, levelRules, uprightRules };
}

/** What it costs to draw a straight line somewhere: covering text is the most expensive. */
export type Costs = {
  width: number;
  height: number;
  /** A level line at `y`. */
  across: (y: number, x1: number, x2: number) => number;
  /** An upright line at `x`. */
  down: (x: number, y1: number, y2: number) => number;
};

const COVERS_TEXT = 6;
const CUTS_A_RULE = 4;
const HUGS_A_RULE = 0.6;
const OVER_TEXTURE = 0.5;
/** From how far text is felt, in px: right above a line it turns the line into an underline. */
const BELOW_TEXT = 10;
const ABOVE_TEXT = 8;
const BESIDE_TEXT = 5;
const FAR = 99;

/** For every pixel, how far the closest ink is going one way. */
function distances(
  ink: Ink,
  lines: number,
  length: number,
  indexOf: (line: number, along: number) => number,
): Uint8Array {
  const out = new Uint8Array(ink.kind.length);
  for (let line = 0; line < lines; line++) {
    let distance = FAR;
    for (let along = 0; along < length; along++) {
      const index = indexOf(line, along);
      distance = ink.kind[index] === INK ? 0 : Math.min(FAR, distance + 1);
      out[index] = distance;
    }
  }
  return out;
}

/**
 * The cost of every pixel, summed along the way so that any line, however long,
 * takes two lookups. That is what makes it possible to try them all.
 *
 * `near` is how much it costs to pass right beside text without touching it.
 */
export function costsOf(ink: Ink, near = 0.75): Costs {
  const { width, height, kind, levelRules, uprightRules } = ink;
  const above = distances(ink, width, height, (x, y) => y * width + x);
  const below = distances(ink, width, height, (x, y) => (height - 1 - y) * width + x);
  const left = distances(ink, height, width, (y, x) => y * width + x);
  const right = distances(ink, height, width, (y, x) => y * width + (width - 1 - x));

  const text = (distance: number, reach: number): number => {
    if (distance <= 1) return COVERS_TEXT;
    return distance >= reach ? 0 : near * (1 - (distance - 1) / (reach - 1));
  };
  const acrossSums = new Float32Array((width + 1) * height);
  const downSums = new Float32Array(width * (height + 1));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const texture = kind[i] === TEXTURE ? OVER_TEXTURE : 0;
      const hugsLevel =
        levelRules[i] === 1 ||
        (y > 0 && levelRules[i - width] === 1) ||
        (y < height - 1 && levelRules[i + width] === 1);
      const hugsUpright =
        uprightRules[i] === 1 ||
        (x > 0 && uprightRules[i - 1] === 1) ||
        (x < width - 1 && uprightRules[i + 1] === 1);
      const across = Math.max(
        text(above[i] ?? FAR, BELOW_TEXT),
        text(below[i] ?? FAR, ABOVE_TEXT),
        uprightRules[i] === 1 ? CUTS_A_RULE : 0,
        hugsLevel ? HUGS_A_RULE : 0,
        texture,
      );
      const down = Math.max(
        text(left[i] ?? FAR, BESIDE_TEXT),
        text(right[i] ?? FAR, BESIDE_TEXT),
        levelRules[i] === 1 ? CUTS_A_RULE : 0,
        hugsUpright ? HUGS_A_RULE : 0,
        texture,
      );
      const row = y * (width + 1);
      acrossSums[row + x + 1] = (acrossSums[row + x] ?? 0) + across;
      downSums[(y + 1) * width + x] = (downSums[i] ?? 0) + down;
    }
  }

  const column = (x: number): number => Math.max(0, Math.min(width - 1, Math.round(x)));
  const line = (y: number): number => Math.max(0, Math.min(height - 1, Math.round(y)));
  return {
    width,
    height,
    across: (y, x1, x2) => {
      const row = line(y) * (width + 1);
      const from = column(Math.min(x1, x2));
      const to = column(Math.max(x1, x2));
      return (acrossSums[row + to + 1] ?? 0) - (acrossSums[row + from] ?? 0);
    },
    down: (x, y1, y2) => {
      const at = column(x);
      const from = line(Math.min(y1, y2));
      const to = line(Math.max(y1, y2));
      return (downSums[(to + 1) * width + at] ?? 0) - (downSums[from * width + at] ?? 0);
    },
  };
}
