/**
 * The sheet: one PNG per shot with the whole screen (the close-up area
 * highlighted) and the close-up with its numbered legend.
 */
import { readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { isSheet, launchBrowser } from './capture.js';
import { closeUpHtml, escapeHtml, GUTTER, MARKER_RADIUS, STYLES, windowHtml } from './draw.js';
import { decodePng, type Pixels } from './place/pixels.js';
import { describe, type Problem } from './place/problems.js';
import type { Config, ShotResult } from './types.js';

const SHEET_WIDTH = 1200;
const PAD = 24;
const GAP = 28;
const CARD_PAD = GUTTER + MARKER_RADIUS + 8;

type Layout = { kind: 'side' | 'stacked'; windowWidth: number; drawnWidth: number };

/**
 * Side by side for most shots. A wide strip (a toolbar, a table row) goes under
 * the window instead: beside it, it would be drawn too small to read.
 */
export function layoutFor(crop: { width: number; height: number }): Layout {
  const aspect = crop.width / crop.height;
  // Never more than twice the real size: past that the screenshot turns to mush.
  if (aspect >= 3) {
    const windowWidth = 720;
    return {
      kind: 'stacked',
      windowWidth,
      drawnWidth: Math.round(Math.min(2 * crop.width, SHEET_WIDTH - 2 * PAD - 2 * CARD_PAD)),
    };
  }
  const windowWidth = 560;
  const column = SHEET_WIDTH - 2 * PAD - windowWidth - GAP - 2 * CARD_PAD;
  return {
    kind: 'side',
    windowWidth,
    drawnWidth: Math.round(Math.min(2 * crop.width, column, 560 * aspect)),
  };
}

const SHEET_STYLES = `
*{box-sizing:border-box}
body{margin:0;background:#fff;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a}
.as-sheet{width:${SHEET_WIDTH}px;padding:${PAD}px;background:#fff}
.as-sheet h1{margin:0 0 16px;font-size:22px;font-weight:700;letter-spacing:-.01em}
.as-sheet-body{display:flex;gap:${GAP}px;align-items:flex-start}
.as-sheet-body.stacked{flex-direction:column;align-items:center}
.as-sheet-closeup{flex:1;min-width:0;width:100%;background:#f5f7fb;border:1px solid #e2e8f0;border-radius:12px;padding:14px ${CARD_PAD}px 16px}
.as-sheet-label{margin:0 0 12px -${CARD_PAD - 16}px;font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#64748b}
${STYLES}`;

export type SheetImages = { full: string; crop: string };
/** The pixels of those same images. */
export type SheetPixels = { full: Pixels; crop: Pixels };

export type SheetOptions = {
  domain: string;
  closeUpLabel: string;
  images: SheetImages;
  /** With them, the lines and the frame go around the text. */
  pixels?: SheetPixels;
  title?: string;
  formatText?: (text: string) => string;
};

export function sheetHtml(result: ShotResult, o: SheetOptions): string {
  return drawSheet(result, o).html;
}

function drawSheet(result: ShotResult, o: SheetOptions): { html: string; problems: Problem[] } {
  const layout = layoutFor(result.crop);
  const window = windowHtml({
    screen: result.screen,
    area: result.cropInScreen,
    domain: o.domain,
    path: result.path,
    width: layout.windowWidth,
    image: o.images.full,
    tag: `${o.closeUpLabel} ${layout.kind === 'side' ? '→' : '↓'}`,
    ...(o.pixels === undefined ? {} : { pixels: o.pixels.full }),
  });
  const { canvas, legend, problems } = closeUpHtml({
    crop: result.crop,
    callouts: result.callouts,
    drawnWidth: layout.drawnWidth,
    image: o.images.crop,
    ...(o.pixels === undefined ? {} : { pixels: o.pixels.crop }),
    ...(o.formatText === undefined ? {} : { formatText: o.formatText }),
  });
  const title = o.title === undefined ? '' : `<h1>${escapeHtml(o.title)}</h1>`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${SHEET_STYLES}</style></head><body>
<div class="as-sheet">${title}
  <div class="as-sheet-body ${layout.kind}">
    ${window}
    <div class="as-sheet-closeup"><p class="as-sheet-label">${escapeHtml(o.closeUpLabel)}</p>${canvas}${legend}</div>
  </div>
</div>
</body></html>`;
  return { html, problems };
}

export type RenderOptions = {
  baseDir?: string;
  log?: (line: string) => void;
  /** Called with everything that is still wrong in a finished picture. */
  onProblem?: ((shot: string, problem: Problem) => void) | undefined;
};

/** The domain in the address bar: the configured one, or `baseUrl`'s host. */
export function displayDomainOf(config: Config): string {
  if (config.displayDomain !== undefined) return config.displayDomain;
  if (config.baseUrl !== undefined) {
    const host = new URL(config.baseUrl).host;
    if (host !== '') return host;
  }
  return 'localhost';
}

/**
 * Renders one sheet per result into `<outDir>/<name>.png`.
 *
 * The legend texts come from the CONFIG, not from the capture, whenever the
 * shot still has the same number of callouts: fixing a typo in a legend does not
 * need a new capture.
 */
export async function renderSheets(
  config: Config,
  results: ShotResult[],
  options: RenderOptions = {},
): Promise<string[]> {
  const baseDir = options.baseDir ?? process.cwd();
  const outDir = resolve(baseDir, config.outDir);
  const rawDir = resolve(outDir, 'raw');
  const shots = new Map(config.shots.filter(isSheet).map((s) => [s.name, s]));
  const browser = await launchBrowser(config);
  const written: string[] = [];
  try {
    const page = await browser.newPage({
      viewport: { width: SHEET_WIDTH, height: 900 },
      deviceScaleFactor: config.deviceScaleFactor ?? 2,
    });
    for (const result of results) {
      const shot = shots.get(result.name);
      const sameCallouts = shot !== undefined && shot.callouts.length === result.callouts.length;
      if (shot !== undefined && !sameCallouts) {
        options.log?.(
          `${result.name}: the config now has ${shot.callouts.length} callout(s) and the capture ${result.callouts.length}; using the captured texts. Capture it again.`,
        );
      }
      const current: ShotResult = sameCallouts
        ? {
            ...result,
            callouts: result.callouts.map((c, i) => ({
              box: c.box,
              text: shot.callouts[i]?.text ?? c.text,
            })),
          }
        : result;
      const pixelsOf = async (file: string): Promise<Pixels> =>
        decodePng(await readFile(resolve(rawDir, file)));
      const { html, problems } = drawSheet(current, {
        domain: displayDomainOf(config),
        closeUpLabel: config.labels?.closeUp ?? 'Close-up',
        images: { full: `./${result.name}.full.png`, crop: `./${result.name}.png` },
        pixels: {
          full: await pixelsOf(`${result.name}.full.png`),
          crop: await pixelsOf(`${result.name}.png`),
        },
        ...(shot?.title === undefined ? {} : { title: shot.title }),
      });
      // The page lives next to the images, so relative paths just work.
      const htmlPath = resolve(rawDir, `${result.name}.sheet.html`);
      await writeFile(htmlPath, html, 'utf8');
      try {
        await page.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
        await page.evaluate('document.fonts.ready');
        const target = resolve(outDir, `${result.name}.png`);
        await page.locator('.as-sheet').screenshot({ path: target });
        written.push(target);
        options.log?.(`sheet ${target}`);
        for (const problem of problems) {
          options.log?.(`  ${describe(problem)}`);
          options.onProblem?.(result.name, problem);
        }
      } finally {
        await rm(htmlPath, { force: true });
      }
    }
  } finally {
    await browser.close();
  }
  return written;
}

/** The results of an earlier capture, from `<outDir>/raw/<name>.json`. */
export async function readResults(
  config: Config,
  names: string[],
  baseDir = process.cwd(),
): Promise<ShotResult[]> {
  const rawDir = resolve(baseDir, config.outDir, 'raw');
  return Promise.all(
    names.map(async (name) => {
      const file = resolve(rawDir, `${name}.json`);
      const text = await readFile(file, 'utf8').catch(() => {
        throw new Error(`${name} has not been captured yet (no ${file})`);
      });
      return JSON.parse(text) as ShotResult;
    }),
  );
}
