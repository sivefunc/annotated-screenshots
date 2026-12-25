import { basename } from 'node:path';

import {
  type CaptureOptions,
  captureShots,
  isSheet,
  launchBrowser,
  selectShots,
} from './capture.js';
import { runPictures } from './picture/index.js';
import type { TargetName, Version } from './picture/types.js';
import { readResults, type RenderOptions, renderSheets } from './sheet.js';
import type { Config } from './types.js';

export { defineConfig } from './types.js';
export type { AnyShot, Callout, Config, Session, Shot, ShotResult, Step } from './types.js';
export type {
  Action,
  At,
  Drag,
  Note,
  Picture,
  Place,
  IPhoneTarget,
  PhoneTarget,
  SavedImage,
  TargetName,
  Targets,
  TrazoScreen,
  Version,
  WebTarget,
} from './picture/types.js';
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
  /**
   * Capture only this version of each picture, and keep the other as it was. For
   * an app that can't run twice at once.
   */
  side?: Version;
  /** Run the pictures only on these targets, for phones that can't be on at the same time. */
  on?: TargetName[];
  /** Called with everything that is still wrong in a finished picture. */
  onProblem?: RenderOptions['onProblem'];
};

/**
 * Takes the shots (or reuses the last capture) and writes their images: one for
 * each sheet, and one for each place a picture runs in. Returns their paths.
 */
export async function run(config: Config, options: RunOptions = {}): Promise<string[]> {
  const shots = selectShots(config, options.only);
  const names = shots.map((shot) => shot.name);
  const sheets = shots.filter(isSheet);
  const pictures = shots.filter((shot) => !isSheet(shot));
  const written: string[] = [];
  if (sheets.length > 0) {
    const only = sheets.map((sheet) => sheet.name);
    const results =
      options.sheetsOnly === true
        ? await readResults(config, only, options.baseDir)
        : await captureShots(config, { ...options, only });
    written.push(...(await renderSheets(config, results, options)));
  }
  if (pictures.length > 0) {
    const browser = await launchBrowser(config);
    try {
      written.push(...(await runPictures(browser, config, pictures, options)));
    } finally {
      await browser.close();
    }
  }
  // In the order of the config, whatever kind each one is.
  const nameOfFile = (file: string): string => basename(file).split('.')[0] ?? '';
  return written.toSorted((a, b) => names.indexOf(nameOfFile(a)) - names.indexOf(nameOfFile(b)));
}
