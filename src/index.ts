import { type CaptureOptions, captureShots, selectShots } from './capture.js';
import { readResults, type RenderOptions, renderSheets } from './sheet.js';
import type { Config } from './types.js';

export { defineConfig } from './types.js';
export type { Callout, Config, Session, Shot, ShotResult, Step } from './types.js';
export { captureShots, launchBrowser, type CaptureOptions } from './capture.js';
export {
  layoutFor,
  readResults,
  renderSheets,
  sheetHtml,
  type RenderOptions,
  type SheetOptions,
} from './sheet.js';
export {
  closeUpHtml,
  escapeHtml,
  frameAround,
  GUTTER,
  MARKER_RADIUS,
  STYLES,
  veil,
  windowHtml,
  type CloseUp,
  type CloseUpOptions,
  type WindowOptions,
} from './draw.js';
export {
  numberInReadingOrder,
  placeMarkers,
  type Box,
  type Figure,
  type Marker,
  type Placement,
  type Target,
} from './layout.js';

export { decodePng, type Pixels } from './place/pixels.js';
export type { Problem } from './place/problems.js';

export type RunOptions = CaptureOptions & {
  /** Skip the browser run and only redraw the sheets from the last capture. */
  sheetsOnly?: boolean;
  /** Called with everything that is still wrong in a finished picture. */
  onProblem?: RenderOptions['onProblem'];
};

/** Captures the shots (or reuses the last capture) and writes one sheet per shot. Returns the sheets' paths. */
export async function run(config: Config, options: RunOptions = {}): Promise<string[]> {
  const shots = selectShots(config, options.only);
  const results =
    options.sheetsOnly === true
      ? await readResults(
          config,
          shots.map((s) => s.name),
          options.baseDir,
        )
      : await captureShots(config, options);
  return renderSheets(config, results, {
    ...(options.baseDir === undefined ? {} : { baseDir: options.baseDir }),
    ...(options.log === undefined ? {} : { log: options.log }),
    ...(options.onProblem === undefined ? {} : { onProblem: options.onProblem }),
  });
}
