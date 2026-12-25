/** Draws a picture: the screens, their boxes and lines, and the notes beside them. */
import type { Browser, Page } from 'playwright';

import { escapeHtml } from '../draw.js';
import type { Box } from '../layout.js';
import { STROKE } from '../place/boxes.js';
import { ENOUGH_CONTRAST, type Palette } from '../place/colors.js';
import { place, type PlacedNote } from '../place/index.js';
import type { Point, Side } from '../place/lines.js';
import { cut, type Pixels, shrink } from '../place/pixels.js';
import type { Problem } from '../place/problems.js';
import { GAP, GUTTER, type Layout, layoutsFor, MAX_WIDTH, PAD } from './layout.js';

export type Panel = {
  title?: string;
  palette: Palette;
  /** The image as a `data:` address, and its pixels. */
  source: string;
  pixels: Pixels;
  /** The size of the whole screen, in the units of its boxes. */
  size: { width: number; height: number };
  /** The part of it that is shown. */
  view: Box;
  notes: { box: Box; text: string }[];
};

/** The number beside each note. */
const BADGE = 24;

const px = (value: number): string => `${Number(value.toFixed(2))}px`;

/** What a note says, with **bold** and `code`. */
export const formatNote = (text: string): string =>
  escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/`(.+?)`/g, '<code>$1</code>');

const STYLES = `
*{box-sizing:border-box}
body{margin:0;background:#0f172a;font:15px/1.35 Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#e6edf7}
.sheet{width:fit-content;max-width:${MAX_WIDTH}px;padding:18px ${PAD}px 22px;display:flex;gap:${GAP}px;background:#0f172a}
.sheet.stacked{flex-direction:column}
h2{margin:0 0 10px;font-size:17px;line-height:1.3;font-weight:650;text-align:center}
.before h2{color:#fca5a5}.after h2{color:#86efac}
.row{display:flex;gap:${GUTTER}px}
.notes{position:relative;flex:none}
.note{position:absolute;left:0;right:0;display:flex;gap:9px;align-items:center}
.left .note{text-align:right}.right .note{flex-direction:row-reverse}
.note span{flex:1;min-width:0;overflow-wrap:break-word}
.note i{flex:none;width:${BADGE}px;height:${BADGE}px;border-radius:50%;color:#fff;font:700 13px/${BADGE}px Inter,-apple-system,'Segoe UI',Roboto,sans-serif;text-align:center}
b{font-weight:650;color:#fff}code{font:13px/1.3 ui-monospace,Menlo,monospace}
.screen{position:relative;flex:none}
.cut{overflow:hidden;border-radius:10px;box-shadow:0 0 0 1px #334155;position:relative;width:100%;height:100%}
.cut img{position:absolute;max-width:none}
svg{position:absolute;inset:0;overflow:visible}`;

const page = (body: string): string =>
  `<!doctype html><html><head><meta charset="utf-8"><style>${STYLES}</style></head><body>${body}</body></html>`;

/** How tall each note is once its text wraps. Only a browser knows. */
async function measureNotes(tab: Page, panels: Panel[], noteWidth: number): Promise<number[][]> {
  const notes = panels
    .flatMap((panel) => panel.notes)
    .map(({ text }) => `<div class="note"><span>${formatNote(text)}</span><i>1</i></div>`);
  await tab.setContent(
    page(
      `<style>.note{position:static}</style><div class="notes left" style="width:${px(noteWidth)}">${notes.join('')}</div>`,
    ),
  );
  await tab.evaluate('document.fonts.ready');
  const heights = await tab
    .locator('.note')
    .evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().height));
  return panels.map((panel) => heights.splice(0, panel.notes.length));
}

type DrawnPanel = {
  panel: Panel;
  scale: number;
  width: number;
  height: number;
  notes: PlacedNote[];
};
type Attempt = { layout: Layout; panels: DrawnPanel[]; problems: Problem[] };

function attempt(panels: Panel[], layout: Layout, heights: number[][]): Attempt {
  const problems: Problem[] = [];
  const taken: string[] = [];
  let count = 0;
  const drawn = panels.map((panel, i): DrawnPanel => {
    const { view, size, pixels } = panel;
    const scale = layout.scales[i] ?? 1;
    const width = Math.round(view.width * scale);
    const height = Math.round(view.height * scale);
    const density = pixels.width / size.width;
    const shown = cut(pixels, {
      x: view.x * density,
      y: view.y * density,
      width: view.width * density,
      height: view.height * density,
    });
    const sides = layout.sides[i] ?? ['left', 'right'];
    const [side] = sides;
    const placed = place(
      shrink(shown, width, height),
      panel.notes.map(({ box }, at) => ({
        box: {
          x: (box.x - view.x) * scale,
          y: (box.y - view.y) * scale,
          width: box.width * scale,
          height: box.height * scale,
        },
        height: heights[i]?.[at] ?? BADGE,
        ...(sides.length === 1 && side !== undefined ? { side } : {}),
      })),
      { palette: panel.palette, taken, from: count + 1 },
    );
    count += placed.notes.length;
    taken.push(...placed.notes.map((note) => note.color));
    problems.push(...placed.problems);
    return { panel, scale, width, height, notes: placed.notes };
  });
  return { layout, panels: drawn, problems };
}

function linesSvg({ width, height, notes }: DrawnPanel): string {
  const shapes = notes.map((note) => {
    const { box, points, color } = note;
    const beside = (distance: number): number =>
      note.side === 'left' ? -distance : width + distance;
    const path: Point[] = [
      ...points,
      [beside(note.turn), points.at(-1)?.[1] ?? note.middle],
      [beside(note.turn), note.middle],
      [beside(GUTTER - 1), note.middle],
    ];
    const d = `M${path.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`;
    const shape = (stroke: string, strokeWidth: number): string =>
      `<rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" rx="7" stroke="${stroke}" stroke-width="${strokeWidth}"/>` +
      `<path d="${d}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round"/>`;
    const [start = [0, 0]] = points;
    // A white edge, only where no color shows: everywhere, it would cover text of its own.
    const edge = note.contrast < ENOUGH_CONTRAST ? shape('#fff', STROKE + 3) : '';
    return `${edge}${shape(color, STROKE)}<circle cx="${start[0]}" cy="${start[1]}" r="3.5" fill="${color}" stroke="none"/>`;
  });
  return `<svg width="${width}" height="${height}" fill="none">${shapes.join('')}</svg>`;
}

function columnHtml(drawn: DrawnPanel, side: Side, noteWidth: number): string {
  const notes = drawn.notes.flatMap((note, i) =>
    note.side === side
      ? `<div class="note" style="top:${px(note.top)}"><span>${formatNote(drawn.panel.notes[i]?.text ?? '')}</span><i style="background:${note.color}">${note.number}</i></div>`
      : [],
  );
  if (notes.length === 0) return '';
  return `<div class="notes ${side}" style="width:${px(noteWidth)}">${notes.join('')}</div>`;
}

function panelHtml(drawn: DrawnPanel, layout: Layout, heights: number[]): string {
  const { panel, scale, width, height, notes } = drawn;
  const { view, size } = panel;
  const { noteWidth } = layout;
  // Notes that don't fit beside the screen go on below it.
  const lowest = Math.max(height, ...notes.map((note, i) => note.top + (heights[i] ?? 0)));
  const image = `<img alt="" src="${panel.source}" style="left:${px(-view.x * scale)};top:${px(-view.y * scale)};width:${px(size.width * scale)};height:${px(size.height * scale)}">`;
  const screen = `<div class="screen" style="width:${px(width)};height:${px(height)}"><div class="cut">${image}</div>${linesSvg(drawn)}</div>`;
  const title = panel.title === undefined ? '' : `<h2>${escapeHtml(panel.title)}</h2>`;
  const tone = typeof panel.palette === 'string' ? panel.palette : 'plain';
  const left = columnHtml(drawn, 'left', noteWidth);
  const right = columnHtml(drawn, 'right', noteWidth);
  return `<section class="${tone}"><div class="row" style="min-height:${px(lowest)}">${left}<div>${title}${screen}</div>${right}</div></section>`.replace(
    /class="notes /g,
    // The notes are measured from the top of the screen, which is under the title.
    panel.title === undefined ? 'class="notes ' : 'class="notes under-title ',
  );
}

/** Draws the panels into one PNG, in the layout with the fewest problems. */
export async function drawPicture(
  browser: Browser,
  panels: Panel[],
  options: { deviceScaleFactor?: number } = {},
): Promise<{ image: Buffer; problems: Problem[] }> {
  const context = await browser.newContext({
    viewport: { width: MAX_WIDTH, height: 1200 },
    deviceScaleFactor: options.deviceScaleFactor ?? 2,
  });
  try {
    const tab = await context.newPage();
    let best: { attempt: Attempt; heights: number[][] } | undefined;
    const [first] = panels;
    const alike = panels.every((panel) => panel.size.width === first?.size.width);
    const views = panels.map((panel) => panel.view);
    for (const layout of layoutsFor(views, alike)) {
      const heights = await measureNotes(tab, panels, layout.noteWidth);
      const tried = attempt(panels, layout, heights);
      if (best === undefined || tried.problems.length < best.attempt.problems.length) {
        best = { attempt: tried, heights };
      }
      if (tried.problems.length === 0) break;
    }
    if (best === undefined) throw new Error('there is nothing to draw');
    const { layout, panels: drawn, problems } = best.attempt;
    const heights = best.heights;
    const sections = drawn.map((panel, i) => panelHtml(panel, layout, heights[i] ?? []));
    await tab.setContent(
      page(
        `<style>.under-title{margin-top:32px}</style><div class="sheet ${layout.stacked ? 'stacked' : ''}">${sections.join('')}</div>`,
      ),
    );
    await tab.evaluate('document.fonts.ready');
    return { image: await tab.locator('.sheet').screenshot(), problems };
  } finally {
    await context.close();
  }
}
