/**
 * The drawing, as HTML: the whole screen in a macOS-style window, dimmed except
 * for what is shown up close, and the close-up with numbered markers in its
 * gutter and a legend.
 *
 * `sheet.ts` puts them together into a PNG; use them directly to lay out your
 * own pages (a manual, a PDF). Styles: `STYLES`. Every class starts with `as-`
 * and every color is a CSS variable, so they can live inside another page.
 */
import type { Box } from './layout.js';
import { padBoxes } from './place/boxes.js';
import { place, type PlacedNote } from './place/index.js';
import { costsOf, inkMap } from './place/ink.js';
import type { Point } from './place/lines.js';
import { blank, type Pixels, shrink } from './place/pixels.js';
import type { Problem } from './place/problems.js';

/** Width of the gutter where markers live, and each marker's radius, in px. */
export const GUTTER = 30;
export const MARKER_RADIUS = 10;
/** The gap between a line's end and what it points at, in px. */
const GAP_TO_BOX = 4;
const ACCENT = '#dc2626';

const fixed = (n: number): string => n.toFixed(2);

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

type Rect = { x: number; y: number; width: number; height: number };

/**
 * The veil that dims the screen except for the close-up area, with some air.
 *
 * Clamped on BOTH ends: if the screen's edge eats the air on one side, the width
 * shrinks with it instead of the rectangle shifting.
 */
export function veil(
  screen: { width: number; height: number },
  area: Rect,
  air = 10,
): { path: string; rect: Rect } {
  const x = Math.max(0, area.x - air);
  const y = Math.max(0, area.y - air);
  const width = Math.min(screen.width, area.x + area.width + air) - x;
  const height = Math.min(screen.height, area.y + area.height + air) - y;
  const rect = { x, y, width, height };
  return { path: veilPath(screen, rect), rect };
}

const veilPath = (screen: { width: number; height: number }, { x, y, width, height }: Rect) =>
  `M0 0H${screen.width}V${screen.height}H0Z M${x} ${y}H${x + width}V${y + height}H${x}Z`;

/**
 * The frame around the close-up area on the whole screen, with every side where
 * it runs over the least: a fixed distance used to go through the text around.
 */
export function frameAround(o: {
  screen: { width: number; height: number };
  area: Rect;
  /** The whole screen, and the width it is drawn at. */
  pixels: Pixels;
  width: number;
}): Rect {
  const scale = o.width / o.screen.width;
  const drawn = shrink(o.pixels, o.width, Math.round(o.screen.height * scale));
  const area = {
    x: o.area.x * scale,
    y: o.area.y * scale,
    width: o.area.width * scale,
    height: o.area.height * scale,
  };
  const [frame = area] = padBoxes(costsOf(inkMap(drawn), 0.25), [area]);
  return {
    x: frame.x / scale,
    y: frame.y / scale,
    width: frame.width / scale,
    height: frame.height / scale,
  };
}

const LOCK =
  '<svg class="as-lock" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';

export type WindowOptions = {
  screen: { width: number; height: number };
  /** Where the close-up sits on the screen. */
  area: Rect;
  /** What the address bar reads. */
  domain: string;
  path: string;
  /** Drawn width of the window, in px. */
  width: number;
  /** The whole-screen image. */
  image: string;
  /** The tag on the highlighted area, e.g. "Close-up →". */
  tag: string;
  /** The pixels of `image`, so that the frame doesn't run over text. */
  pixels?: Pixels;
};

export function windowHtml(o: WindowOptions): string {
  const { width: W, height: H } = o.screen;
  const r =
    o.pixels === undefined
      ? veil(o.screen, o.area).rect
      : frameAround({ screen: o.screen, area: o.area, pixels: o.pixels, width: o.width });
  return `<figure class="as-window" style="width:${o.width}px">
  <div class="as-bar"><span class="as-light as-red"></span><span class="as-light as-yellow"></span><span class="as-light as-green"></span><span class="as-url">${LOCK}${escapeHtml(o.domain)}${escapeHtml(o.path)}</span></div>
  <div class="as-screen">
    <img src="${escapeHtml(o.image)}" alt="">
    <svg class="as-veil" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path d="${veilPath(o.screen, r)}" fill="rgba(15,23,42,.42)" fill-rule="evenodd"/><rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" rx="12" fill="none" style="stroke:var(--as-accent,#dc2626)" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg>
    <span class="as-tag" style="left:${fixed(((r.x + r.width) / W) * 100)}%;top:${fixed((r.y / H) * 100)}%">${escapeHtml(o.tag)}</span>
  </div>
</figure>`;
}

export type CloseUpOptions = {
  crop: { width: number; height: number };
  callouts: { box: Box; text: string }[];
  /** Width the crop is drawn at, in px. The markers live in a gutter outside it. */
  drawnWidth: number;
  /** The cropped image. */
  image: string;
  /** The pixels of `image`, so that the lines go around its text. Without them they only avoid the callouts. */
  pixels?: Pixels;
  /** How each legend text is written. Defaults to escaped as-is; pass your own for markdown. */
  formatText?: (text: string) => string;
};

/** Whether the line goes straight to about the middle of the thing. */
function pointsAtMiddle({ box, points }: PlacedNote): boolean {
  const [start] = points;
  if (start === undefined || points.length > 2) return false;
  return Math.abs(start[1] - (box.y + box.height / 2)) <= box.height / 4;
}

export type CloseUp = {
  canvas: string;
  legend: string;
  /** What could not be avoided, like a line over text. */
  problems: Problem[];
};

/**
 * The close-up: the crop with numbered markers in its gutter, and its legend,
 * returned apart so the caller can put them side by side or stacked.
 */
export function closeUpHtml(o: CloseUpOptions): CloseUp {
  const format = o.formatText ?? escapeHtml;
  const width = o.drawnWidth;
  const height = Math.round((o.crop.height / o.crop.width) * width);
  const scale = width / o.crop.width;
  const image = o.pixels === undefined ? blank(width, height) : shrink(o.pixels, width, height);
  const { notes, problems } = place(
    image,
    // No box is drawn on a sheet: the line ends a little before the thing itself.
    o.callouts.map(({ box }) => ({
      box: {
        x: box.x * scale - GAP_TO_BOX,
        y: box.y * scale - GAP_TO_BOX,
        width: box.width * scale + 2 * GAP_TO_BOX,
        height: box.height * scale + 2 * GAP_TO_BOX,
      },
      height: 2 * MARKER_RADIUS,
    })),
    { palette: [ACCENT], drawBoxes: false, margin: { gap: 4, firstTurn: 5, turnStep: 3 } },
  );

  const lines = notes
    .map((note) => {
      const isLeft = note.side === 'left';
      const beside = (distance: number): number => (isLeft ? -distance : width + distance);
      const exit = note.points.at(-1)?.[1] ?? note.middle;
      const path: Point[] = [
        ...note.points,
        [beside(note.turn), exit],
        [beside(note.turn), note.middle],
        [beside(GUTTER - MARKER_RADIUS), note.middle],
      ];
      return `<polyline points="${path.map(([x, y]) => `${fixed(x)},${fixed(y)}`).join(' ')}" fill="none" style="stroke:var(--as-accent,${ACCENT})" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
    })
    .join('');
  // A line that had to go around text doesn't say on its own what it points at.
  const outlines = notes
    .filter((note) => !pointsAtMiddle(note))
    .map(
      ({ box }) =>
        `<rect x="${fixed(box.x)}" y="${fixed(box.y)}" width="${fixed(box.width)}" height="${fixed(box.height)}" rx="6" fill="none" style="stroke:var(--as-accent,${ACCENT})" stroke-width="1.6" vector-effect="non-scaling-stroke"/>`,
    )
    .join('');
  const markers = notes
    .map((note) => {
      const x = note.side === 'left' ? -GUTTER : width + GUTTER;
      return `<span class="as-marker" style="left:${fixed((x / width) * 100)}%;top:${fixed((note.middle / height) * 100)}%">${note.number}</span>`;
    })
    .join('');
  // Markers that didn't fit beside the image go on below it, and it gets room for them.
  const lowest = Math.max(0, ...notes.map((note) => note.middle + MARKER_RADIUS));
  const padding = lowest > height ? `;margin-bottom:${fixed(lowest - height + 12)}px` : '';
  const legend = notes
    .map((note, i) => ({ number: note.number, text: o.callouts[i]?.text ?? '' }))
    .toSorted((a, b) => a.number - b.number)
    .map(
      ({ number, text }) =>
        `<li><span class="as-number">${number}</span><span>${format(text)}</span></li>`,
    )
    .join('');
  return {
    canvas: `<div class="as-canvas" style="width:${width}px;height:${height}px${padding}"><img src="${escapeHtml(o.image)}" alt=""><svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">${outlines}${lines}</svg>${markers}</div>`,
    legend: `<ol class="as-legend">${legend}</ol>`,
    problems,
  };
}

/** The styles for `windowHtml` and `closeUpHtml`. Set `--as-accent`, `--as-text` or `--as-line` to restyle. */
export const STYLES = `
.as-window{margin:0;flex:none;border-radius:11px;overflow:hidden;background:#fff;box-shadow:0 0 0 1px #c3cad4,0 3px 0 1px #e5e9ef;break-inside:avoid}
.as-bar{height:28px;background:linear-gradient(#f7f7f7,#e8e8e8);border-bottom:1px solid #d6d6d6;display:flex;align-items:center;gap:7px;padding:0 11px;position:relative}
.as-light{width:11px;height:11px;border-radius:50%} .as-red{background:#ff5f57} .as-yellow{background:#febc2e} .as-green{background:#28c840}
.as-url{position:absolute;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:5px;background:#fff;border:1px solid #ddd;border-radius:6px;padding:2px 14px;font-size:10.5px;line-height:1.4;color:#475569;min-width:46%;justify-content:center;white-space:nowrap}
.as-lock{width:10px;height:10px;flex:none}
.as-screen{position:relative;line-height:0}
.as-screen img{width:100%;display:block}
.as-veil{position:absolute;inset:0;width:100%;height:100%}
.as-tag{position:absolute;transform:translate(-100%,-115%);background:var(--as-accent,#dc2626);color:#fff;font-size:10px;font-weight:700;line-height:1;padding:4px 7px;border-radius:6px;white-space:nowrap}
.as-canvas{position:relative;margin:0 auto 12px;line-height:0}
.as-canvas img{width:100%;height:100%;border-radius:8px;box-shadow:0 0 0 1px var(--as-line,#cbd5e1)}
.as-canvas svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.as-marker,.as-number{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;background:var(--as-accent,#dc2626);color:#fff;font-size:11px;font-weight:700;line-height:1;flex:none}
.as-marker{position:absolute;transform:translate(-50%,-50%);box-shadow:0 0 0 2px #fff}
.as-legend{list-style:none;margin:0;padding:0 4px;display:grid;gap:8px}
.as-legend li{display:flex;gap:9px;font-size:12.5px;line-height:1.4;color:var(--as-text,#334155);margin:0}
`;
