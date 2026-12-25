/**
 * What goes in a config file: which screens, how to log in, what to point at.
 */
import type { BrowserContext, Page } from 'playwright';

import type { Box } from './layout.js';
import type { Picture, Targets } from './picture/types.js';

/**
 * A step to reach what gets captured: open a dialog, type in a search box,
 * scroll inside a panel that has its own scrollbar.
 *
 * Never a step that saves, sends or confirms. The capture runs against a real
 * app: that click does whatever it does (emails, records, notifications) and
 * leaves the screen in another state for the next shot.
 */
export type Step =
  | { click: string; waitFor?: string }
  | { fill: string; value: string; waitFor?: string }
  | { scrollTo: string; waitFor?: string };

/** What gets a number: a Playwright selector and the text of its legend entry. */
export type Callout = { selector: string; text: string };

export type Shot = {
  /** File name: `<name>.png`, `raw/<name>.png`. Letters, digits, dashes and underscores. */
  name: string;
  /** Relative to `baseUrl`, or absolute. */
  url: string;
  /** Which entry of `sessions` to log in with. Without one, the page loads logged out. */
  session?: string;
  /** Nothing is captured until this is visible, so the screen is not half loaded. */
  waitFor?: string;
  /** Load the page once more before measuring, for what changes just by visiting it. */
  reload?: boolean;
  steps?: Step[];
  /**
   * What gets numbered. The close-up is DERIVED from these: the union of their
   * boxes, plus `include`, plus `padding`. So the image shows exactly what the
   * legend talks about.
   */
  callouts: Callout[];
  /** What goes in the close-up without a number, for context. */
  include?: string[];
  /** Space around the close-up, in px. Defaults to 16. */
  padding?: number;
  /** The sheet's title. */
  title?: string;
  /** The path shown in the window's address bar. Defaults to the URL's path, or the file name for `file:` URLs. */
  displayPath?: string;
};

/**
 * How to log in. Resolved ONCE per session and per run.
 *
 * - `storageState`: a saved Playwright storage state (cookies and localStorage),
 *   for instance from `npx playwright codegen --save-storage=state.json <url>`.
 * - `login`: runs once in a clean page (fill the login form, say), and what it
 *   leaves behind is reused by every shot of that session. In a before/after
 *   picture it runs once for each version, and `where.url` says which one.
 * - `prepare`: runs on EVERY new browser context, before navigating. For an app
 *   that keeps a token in localStorage that is best injected with
 *   `context.addInitScript`.
 */
export type Session =
  | { storageState: string }
  | { login: (page: Page, where: { url?: string }) => Promise<void> }
  | { prepare: (context: BrowserContext) => Promise<void> };

/** A sheet or a picture. */
export type AnyShot = Shot | Picture;

export type Config = {
  /** What relative `url`s are resolved against: `http://localhost:3000`. */
  baseUrl?: string;
  /** Where everything is written. Relative to the config file. */
  outDir: string;
  /** Defaults to 1440×900, a real laptop screen. */
  viewport?: { width: number; height: number };
  /** Defaults to 2, so text stays sharp when the sheet is printed or zoomed. */
  deviceScaleFactor?: number;
  /** Dates and times as your users see them, e.g. `fr-FR` and `Europe/Paris`. */
  locale?: string;
  timezoneId?: string;
  /** The domain shown in the window's address bar. Defaults to `baseUrl`'s host. */
  displayDomain?: string;
  /** Where the app runs, and its two versions. Pictures need it; sheets use `baseUrl`. */
  targets?: Targets;
  /** The time the page believes it is, so that both sides of a picture show the same one: `2026-01-15T09:41:00`. */
  clock?: string;
  /** How long a picture waits for something to show up, in ms. 15,000 by default. */
  timeout?: number;
  /** Selectors hidden before capturing: a dev-mode badge, a cookie banner. */
  hide?: string[];
  /** A tweak on every page after it loads and before the steps: closing a sidebar, for instance. */
  beforeShot?(page: Page, shot: AnyShot): Promise<void>;
  sessions?: Record<string, Session>;
  /** Which browser to launch. Defaults to Playwright's Chromium (`npx playwright install chromium`). */
  browser?: { executablePath?: string; channel?: string; headless?: boolean };
  /** Text drawn on the sheets and the pictures. */
  labels?: { closeUp?: string; before?: string; after?: string; end?: string };
  /** A shot with `callouts` is a sheet. Without them it is a picture, with notes beside it. */
  shots: AnyShot[];
};

/** What is known about a shot after it is taken: `raw/<name>.json`. */
export type ShotResult = {
  name: string;
  /** The path shown in the address bar, without the domain. */
  path: string;
  crop: { width: number; height: number };
  /** Each callout with its box RELATIVE to the crop, in CSS px. */
  callouts: { box: Box; text: string }[];
  /** The whole screen, and where the crop sits in it. */
  screen: { width: number; height: number };
  cropInScreen: { x: number; y: number; width: number; height: number };
};

/** Only there so your editor helps while you write the config. */
export function defineConfig(config: Config): Config {
  return config;
}
