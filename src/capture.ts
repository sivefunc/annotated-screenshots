/**
 * Takes the screenshots.
 *
 * For each shot: load the page (logged in if it says so), run its steps, measure
 * every callout, and cut the close-up as the UNION of the callouts plus
 * `include` plus `padding`. The crop is never picked by hand, so the image shows
 * exactly what the legend talks about.
 *
 * Writes, in `<outDir>/raw/`: `<name>.png` (the crop), `<name>.full.png` (the
 * whole screen, taken at the same instant) and `<name>.json` (a `ShotResult`).
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';

import { type Browser, type BrowserContext, chromium, type Page } from 'playwright';

import type { Box } from './layout.js';
import type { Config, Session, Shot, ShotResult } from './types.js';

type Rect = { x: number; y: number; width: number; height: number };
type StorageState = Awaited<ReturnType<BrowserContext['storageState']>>;

export type CaptureOptions = {
  /** Only these shots, by name. */
  only?: string[];
  /** Where relative paths in the config (`outDir`, `storageState`) are resolved from. Defaults to the working directory. */
  baseDir?: string;
  log?: (line: string) => void;
};

export const DEFAULT_VIEWPORT = { width: 1440, height: 900 };

const NAME = /^[A-Za-z0-9_-]+$/;

export function selectShots(config: Config, only: string[] | undefined): Shot[] {
  for (const s of config.shots) {
    if (!NAME.test(s.name))
      throw new Error(
        `shot name "${s.name}" can only have letters, digits, dashes and underscores`,
      );
  }
  const names = new Set<string>();
  for (const s of config.shots) {
    if (names.has(s.name))
      throw new Error(`two shots are named "${s.name}": one would overwrite the other`);
    names.add(s.name);
  }
  if (only === undefined) return config.shots;
  const unknown = only.filter((n) => !names.has(n));
  if (unknown.length > 0)
    throw new Error(`no shot is named ${unknown.map((n) => `"${n}"`).join(', ')}`);
  return config.shots.filter((s) => only.includes(s.name));
}

/** The path shown in the address bar: the file name for `file:` URLs, so no local path leaks into the image. */
export function displayPathOf(url: URL): string {
  return url.protocol === 'file:' ? `/${basename(url.pathname)}` : `${url.pathname}${url.search}`;
}

function union(rects: Rect[], padding: number, screen: { width: number; height: number }): Rect {
  const x0 = Math.max(0, Math.min(...rects.map((r) => r.x)) - padding);
  const y0 = Math.max(0, Math.min(...rects.map((r) => r.y)) - padding);
  const x1 = Math.min(screen.width, Math.max(...rects.map((r) => r.x + r.width)) + padding);
  const y1 = Math.min(screen.height, Math.max(...rects.map((r) => r.y + r.height)) + padding);
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

function relativeTo(rect: Rect, crop: Rect): Box {
  return {
    x: Math.round(rect.x - crop.x),
    y: Math.round(rect.y - crop.y),
    width: Math.round(rect.width),
    height: Math.round(rect.height),
  };
}

async function boxOf(page: Page, selector: string, shot: string): Promise<Rect> {
  const element = page.locator(selector).first();
  if ((await element.count()) === 0) throw new Error(`${shot}: nothing matches "${selector}"`);
  const box = await element.boundingBox();
  if (box === null) throw new Error(`${shot}: "${selector}" is not visible`);
  return box;
}

/** Sessions resolve once per run: a login form filled 30 times would hit most apps' rate limits. */
class Sessions {
  private readonly saved = new Map<string, Promise<StorageState>>();

  constructor(
    private readonly browser: Browser,
    private readonly config: Config,
    private readonly baseDir: string,
  ) {}

  private definition(name: string): Session {
    const session = this.config.sessions?.[name];
    if (session === undefined) throw new Error(`there is no session named "${name}" in the config`);
    return session;
  }

  /** What the browser context is created with. */
  async contextState(name: string | undefined): Promise<string | StorageState | undefined> {
    if (name === undefined) return undefined;
    const session = this.definition(name);
    if ('storageState' in session) return resolve(this.baseDir, session.storageState);
    if ('login' in session) {
      let state = this.saved.get(name);
      if (state === undefined) {
        state = this.logIn(session.login);
        this.saved.set(name, state);
        // A failed login is not kept: the next shot tries again.
        state.catch(() => this.saved.delete(name));
      }
      return state;
    }
    return undefined;
  }

  /** What runs on every new context. */
  async prepare(name: string | undefined, context: BrowserContext): Promise<void> {
    if (name === undefined) return;
    const session = this.definition(name);
    if ('prepare' in session) await session.prepare(context);
  }

  private async logIn(login: (page: Page) => Promise<void>): Promise<StorageState> {
    const context = await this.browser.newContext(contextOptions(this.config));
    try {
      await login(await context.newPage());
      return await context.storageState();
    } finally {
      await context.close();
    }
  }
}

function contextOptions(config: Config): Parameters<Browser['newContext']>[0] {
  return {
    viewport: config.viewport ?? DEFAULT_VIEWPORT,
    deviceScaleFactor: config.deviceScaleFactor ?? 2,
    ...(config.locale === undefined ? {} : { locale: config.locale }),
    ...(config.timezoneId === undefined ? {} : { timezoneId: config.timezoneId }),
  };
}

async function runStep(
  page: Page,
  shot: Shot,
  step: NonNullable<Shot['steps']>[number],
): Promise<void> {
  const selector = 'click' in step ? step.click : 'fill' in step ? step.fill : step.scrollTo;
  // What gets scrolled to is not visible yet: there it only has to exist.
  const target =
    'scrollTo' in step
      ? page.locator(selector).first()
      : page.locator(selector).filter({ visible: true }).first();
  await target
    .waitFor({ state: 'scrollTo' in step ? 'attached' : 'visible', timeout: 15_000 })
    .catch(() => {
      throw new Error(`${shot.name}: step "${selector}" never showed up`);
    });
  if ('click' in step) await target.click({ timeout: 8_000 });
  else if ('fill' in step) await target.fill(step.value, { timeout: 8_000 });
  else await target.scrollIntoViewIfNeeded({ timeout: 8_000 });
  if (step.waitFor !== undefined) {
    await page
      .locator(step.waitFor)
      .filter({ visible: true })
      .first()
      .waitFor({ state: 'visible', timeout: 15_000 })
      .catch(() => {
        throw new Error(
          `${shot.name}: after "${selector}", "${step.waitFor ?? ''}" never showed up`,
        );
      });
  }
  await page.waitForTimeout(400);
}

async function captureShot(
  browser: Browser,
  config: Config,
  shot: Shot,
  sessions: Sessions,
  rawDir: string,
): Promise<ShotResult> {
  const screen = config.viewport ?? DEFAULT_VIEWPORT;
  const state = await sessions.contextState(shot.session);
  const context = await browser.newContext({
    ...contextOptions(config),
    ...(state === undefined ? {} : { storageState: state }),
  });
  await sessions.prepare(shot.session, context);
  const page = await context.newPage();
  try {
    if (config.baseUrl === undefined && !/^[a-z]+:/i.test(shot.url)) {
      throw new Error(`${shot.name}: "${shot.url}" is relative and the config has no baseUrl`);
    }
    const url = new URL(shot.url, config.baseUrl);
    await page.goto(url.href, { waitUntil: 'networkidle' });
    const waitForIt = async (): Promise<void> => {
      if (shot.waitFor !== undefined)
        await page.locator(shot.waitFor).first().waitFor({ state: 'visible', timeout: 20_000 });
    };
    await waitForIt();
    if (shot.reload === true) {
      await page.reload({ waitUntil: 'networkidle' });
      await waitForIt();
    }
    if (config.hide !== undefined && config.hide.length > 0) {
      await page.addStyleTag({ content: `${config.hide.join(',')}{display:none!important}` });
    }
    if (config.beforeShot !== undefined) await config.beforeShot(page, shot);
    await page.waitForTimeout(300);

    for (const step of shot.steps ?? []) await runStep(page, shot, step);

    if (shot.callouts.length === 0)
      throw new Error(`${shot.name}: a shot needs at least one callout`);
    // Boxes are relative to the viewport: a callout above or below the scroll
    // measures negative. Bring the first one into view, then measure them all
    // together, since any scroll moves every box.
    const first = shot.callouts[0];
    if (first !== undefined)
      await page
        .locator(first.selector)
        .first()
        .scrollIntoViewIfNeeded()
        .catch(() => undefined);
    await page.waitForTimeout(350);

    const calloutRects: Rect[] = [];
    for (const c of shot.callouts) calloutRects.push(await boxOf(page, c.selector, shot.name));
    const contextRects: Rect[] = [];
    for (const s of shot.include ?? []) contextRects.push(await boxOf(page, s, shot.name));

    const crop = union([...calloutRects, ...contextRects], shot.padding ?? 16, screen);
    if (crop.width <= 0 || crop.height <= 0) {
      throw new Error(
        `${shot.name}: the close-up came out ${Math.round(crop.width)}×${Math.round(crop.height)}. ` +
          'A callout is outside the screen: check that everything fits in one screenful.',
      );
    }

    const callouts = shot.callouts.map((c, i) => {
      const rect = calloutRects[i];
      if (rect === undefined) throw new Error(`${shot.name}: no box for "${c.selector}"`);
      return { box: relativeTo(rect, crop), text: c.text };
    });

    // A callout outside the crop means its selector matched something else,
    // usually the same text somewhere in a header. Without this check the line
    // would point at nothing and nothing would turn red.
    callouts.forEach(({ box }, i) => {
      const inside =
        box.x >= 0 &&
        box.y >= 0 &&
        box.x + box.width <= crop.width + 1 &&
        box.y + box.height <= crop.height + 1;
      if (!inside) {
        throw new Error(
          `${shot.name}: "${shot.callouts[i]?.selector ?? `#${i + 1}`}" fell OUTSIDE the close-up. ` +
            'It is probably matching another element with the same text.',
        );
      }
    });

    await page.screenshot({ path: resolve(rawDir, `${shot.name}.png`), clip: crop });
    // The whole screen at the same instant: same scroll, same dialog open.
    await page.screenshot({ path: resolve(rawDir, `${shot.name}.full.png`) });

    const result: ShotResult = {
      name: shot.name,
      path: shot.displayPath ?? displayPathOf(url),
      crop: { width: Math.round(crop.width), height: Math.round(crop.height) },
      callouts,
      screen: { width: screen.width, height: screen.height },
      cropInScreen: {
        x: Math.round(crop.x),
        y: Math.round(crop.y),
        width: Math.round(crop.width),
        height: Math.round(crop.height),
      },
    };
    await writeFile(
      resolve(rawDir, `${shot.name}.json`),
      `${JSON.stringify(result, null, 2)}\n`,
      'utf8',
    );
    return result;
  } finally {
    await context.close();
  }
}

export async function launchBrowser(config: Config): Promise<Browser> {
  const b = config.browser ?? {};
  const executablePath = b.executablePath ?? process.env['ANNOTATED_SCREENSHOTS_BROWSER'];
  return chromium.launch({
    headless: b.headless ?? true,
    ...(executablePath === undefined ? {} : { executablePath }),
    ...(b.channel === undefined ? {} : { channel: b.channel }),
  });
}

export async function captureShots(
  config: Config,
  options: CaptureOptions = {},
): Promise<ShotResult[]> {
  const baseDir = options.baseDir ?? process.cwd();
  const shots = selectShots(config, options.only);
  const rawDir = resolve(baseDir, config.outDir, 'raw');
  await mkdir(rawDir, { recursive: true });
  const browser = await launchBrowser(config);
  const sessions = new Sessions(browser, config, baseDir);
  const results: ShotResult[] = [];
  try {
    for (const shot of shots) {
      const result = await captureShot(browser, config, shot, sessions, rawDir);
      results.push(result);
      options.log?.(
        `captured ${shot.name}: ${result.crop.width}×${result.crop.height}, ${result.callouts.length} callout(s)`,
      );
    }
  } finally {
    await browser.close();
  }
  return results;
}
