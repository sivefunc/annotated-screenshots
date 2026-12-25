/** A page in a browser: one version of the app. */
import type { Browser, BrowserContextOptions, CDPSession, Locator, Page } from 'playwright';

import type { Box } from '../layout.js';
import { type Device, linkTo, nameOf, pickOne, pointOf } from './device.js';
import { type Match, measure, textsOnScreen } from './in-page.js';
import { Recorder, type Recording } from './recording.js';
import type { Action, At, Drag, Version, WebTarget } from './types.js';

export type WebAddress = {
  version?: Version;
  url: string;
  viewport: { width: number; height: number };
  mobile: boolean;
};

export type WebOptions = {
  context?: BrowserContextOptions;
  clock?: string;
  timeout?: number | undefined;
  /** Before anything is loaded: logging in. */
  prepare?: (page: Page) => Promise<void>;
  /** Every time a page has loaded: hiding a banner. */
  afterOpen?: (page: Page) => Promise<void>;
};

/** How long to wait for something to show up, in ms. */
const TIMEOUT = 15_000;
/** A page narrower than this behaves as a phone's. */
const PHONE_WIDTH = 500;
/** How many times a finger reports where it is while it moves. */
const DRAG_MOVES = 24;

/** The addresses of a target: one, or one for each version. */
export function addressesOf(
  target: string | WebTarget | (Omit<WebTarget, Version> & { url: string }),
  viewport: { width: number; height: number },
): WebAddress[] {
  const written = typeof target === 'string' ? { url: target } : target;
  const size = ('viewport' in written ? written.viewport : undefined) ?? viewport;
  const mobile = ('mobile' in written ? written.mobile : undefined) ?? size.width < PHONE_WIDTH;
  if ('url' in written) return [{ url: written.url, viewport: size, mobile }];
  return (['before', 'after'] as const).map((version) => ({
    version,
    url: written[version],
    viewport: size,
    mobile,
  }));
}

/** Fails before opening anything if a server is not up. Whatever it answers is fine. */
export async function checkAnswers({ url, version }: WebAddress): Promise<void> {
  if (!/^https?:/.test(url)) return;
  await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT) }).catch(() => {
    const label = version === undefined ? 'web' : `web ${version}`;
    throw new Error(`${label}: nothing answers at ${url}. Start it first.`);
  });
}

export class WebDevice implements Device {
  readonly label: string;
  readonly size: { width: number; height: number };
  private touch: CDPSession | undefined;
  private recorder: Recorder | undefined;

  private constructor(
    private readonly page: Page,
    private readonly address: WebAddress,
    private readonly afterOpen: WebOptions['afterOpen'],
    private readonly timeout: number,
  ) {
    this.label = address.version === undefined ? 'web' : `web ${address.version}`;
    this.size = address.viewport;
  }

  get version(): Version | undefined {
    return this.address.version;
  }

  static async start(
    browser: Browser,
    address: WebAddress,
    options: WebOptions,
  ): Promise<WebDevice> {
    const { clock, context, prepare, afterOpen } = options;
    const page = await (
      await browser.newContext({
        ...context,
        viewport: address.viewport,
        hasTouch: true,
        isMobile: address.mobile,
      })
    ).newPage();
    // Tools like tsx wrap functions with a helper that doesn't exist in the page.
    await page.addInitScript('globalThis.__name ??= (value) => value');
    if (clock !== undefined) await page.clock.setFixedTime(clock);
    await prepare?.(page);
    return new WebDevice(page, address, afterOpen, options.timeout ?? TIMEOUT);
  }

  async open(link: string): Promise<void> {
    await this.page.goto(linkTo(this.address.url, link), { waitUntil: 'networkidle' });
    await this.afterOpen?.(this.page);
  }

  private locate(at: At, exact = true): Locator {
    if (typeof at === 'string') return this.page.locator(at);
    if ('id' in at) {
      const id = JSON.stringify(at.id);
      return this.page.locator(`[data-testid=${id}], [id=${id}]`);
    }
    if ('text' in at) {
      return this.page
        .getByText(at.text, { exact })
        .or(this.page.getByPlaceholder(at.text, { exact }));
    }
    throw new Error(`${this.label}: ${nameOf(at)} can't be waited for or clicked`);
  }

  /** The ways to look for something, in order: a text can be all that something says, or a part of it. */
  private waysTo(at: At): Locator[] {
    const isText = typeof at !== 'string' && 'text' in at;
    return isText ? [this.locate(at), this.locate(at, false)] : [this.locate(at)];
  }

  private async visible(at: At, why: string): Promise<Locator> {
    const deadline = Date.now() + this.timeout;
    while (Date.now() < deadline) {
      // What is hidden doesn't count: a closed dialog can have that same text.
      for (const way of this.waysTo(at)) {
        const target = way.filter({ visible: true }).first();
        if ((await target.count()) > 0) return target;
      }
      await this.page.waitForTimeout(100);
    }
    throw new Error(`${this.label}: ${why}, ${nameOf(at)} never showed up`);
  }

  async run(step: Action): Promise<void> {
    if ('click' in step) {
      const target = await this.visible(step.click, 'to click it');
      await this.showClick(target);
      await target.click({ timeout: this.timeout });
    } else if ('fill' in step) {
      const field = await this.visible(step.fill, 'to fill it');
      await field.fill(step.value, { timeout: this.timeout });
    } else if ('scrollTo' in step) {
      // It is not visible yet: there it only has to exist.
      const [exact = this.locate(step.scrollTo), part = exact] = this.waysTo(step.scrollTo);
      const target = ((await exact.count()) > 0 ? exact : part).first();
      await target.scrollIntoViewIfNeeded({ timeout: this.timeout }).catch(() => {
        throw new Error(`${this.label}: ${nameOf(step.scrollTo)} is not there to scroll to`);
      });
    } else if ('drag' in step) {
      for (let time = 0; time < (step.drag.times ?? 1); time++) await this.drag(step.drag);
    } else if ('wheel' in step) {
      const { x, y } = await pointOf(this, step.wheel.over ?? ['50%', '50%']);
      await this.page.mouse.move(x, y);
      await this.page.mouse.wheel(0, step.wheel.by);
    }
    if (step.waitFor !== undefined) await this.visible(step.waitFor, 'before going on');
  }

  /** Real touch events, one after the other as a finger sends them. */
  private async drag({ from, to, ms = 400 }: Drag): Promise<void> {
    const start = await pointOf(this, from);
    const end = await pointOf(this, to);
    this.touch ??= await this.page
      .context()
      .newCDPSession(this.page)
      .catch(() => {
        throw new Error(`${this.label}: a finger can only be sent to Chromium`);
      });
    const send = (type: string, touchPoints: { x: number; y: number }[]): Promise<unknown> =>
      this.touch?.send('Input.dispatchTouchEvent', {
        type: type as 'touchStart',
        touchPoints,
      }) ?? Promise.resolve();
    await send('touchStart', [start]);
    this.recorder?.touch(start.x, start.y, true);
    for (let move = 1; move <= DRAG_MOVES; move++) {
      const done = move / DRAG_MOVES;
      await this.page.waitForTimeout(ms / DRAG_MOVES);
      const x = start.x + (end.x - start.x) * done;
      const y = start.y + (end.y - start.y) * done;
      await send('touchMove', [{ x, y }]);
      this.recorder?.touch(x, y);
    }
    await send('touchEnd', []);
    await this.settle();
  }

  /** In a video, a click needs a moment to be seen before it does something. */
  private async showClick(target: Locator): Promise<void> {
    const box = this.recorder === undefined ? null : await target.boundingBox();
    if (box === null) return;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    this.recorder?.touch(x, y, true);
    await this.page.waitForTimeout(300);
    this.recorder?.touch(x, y);
  }

  async record(): Promise<void> {
    this.recorder = new Recorder(() => this.page.screenshot({ type: 'jpeg', quality: 90 }));
    await this.recorder.start();
  }

  async stopRecording(): Promise<Omit<Recording, 'steps'>> {
    const recording = await this.recorder?.stop();
    this.recorder = undefined;
    return recording ?? { frames: [], strokes: [] };
  }

  /** Waits until two pictures in a row are the same, and gives the last one. */
  private async settle(): Promise<Buffer> {
    await this.page.evaluate('document.fonts.ready');
    const deadline = Date.now() + 3_000;
    let last = await this.page.screenshot();
    while (Date.now() < deadline) {
      await this.page.waitForTimeout(120);
      const now = await this.page.screenshot();
      if (now.equals(last)) break;
      last = now;
    }
    return last;
  }

  async find(at: At): Promise<Box> {
    if (typeof at !== 'string' && 'box' in at) {
      const [x, y, width, height] = at.box;
      return { x, y, width, height };
    }
    const ofText =
      typeof at === 'string' || !('text' in at) ? undefined : at.tight ? 'tight' : 'around';
    let matches: Match[] = [];
    for (const way of this.waysTo(at)) {
      matches = await way.evaluateAll(measure, ofText as 'around' | undefined);
      if (matches.length > 0) break;
    }
    const clear = matches.filter((match) => !match.covered);
    if (clear.length === 0 && matches.length > 0) {
      throw new Error(`${this.label}: something is on top of ${nameOf(at)}`);
    }
    return pickOne(this.label, at, clear, await this.page.evaluate(textsOnScreen));
  }

  async capture(things: At[]): Promise<{ boxes: Box[]; image: Buffer }> {
    const image = await this.settle();
    return { boxes: await Promise.all(things.map((at) => this.find(at))), image };
  }

  async close(): Promise<void> {
    await this.page.context().close();
  }
}
