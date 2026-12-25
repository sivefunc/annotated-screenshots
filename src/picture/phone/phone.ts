/**
 * What an iPhone and an Android do the same way: finding things in the list of
 * what is on the screen, and touching them there.
 */
import type { Box } from '../../layout.js';
import { type Device, nameOf, pointOf } from '../device.js';
import { allOf, type Element, findIn } from '../elements.js';
import type { Recording } from '../recording.js';
import type { Action, At, PhoneTarget, Version } from '../types.js';

type Point = { x: number; y: number };

const TIMEOUT = 15_000;
/** How long the screen has to stop moving, and how many times to try for a picture and a list that agree. */
const SETTLE = 8_000;
const TRIES = 3;
/** How many times to scroll each way to look for something. */
const SCROLLS = 20;

export const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

export type PhoneOptions = {
  target: PhoneTarget;
  version: Version | undefined;
  size: { width: number; height: number };
  timeout?: number | undefined;
};

export abstract class Phone implements Device {
  readonly label: string;
  readonly version: Version | undefined;
  readonly size: { width: number; height: number };
  protected readonly target: PhoneTarget;
  protected readonly timeout: number;

  protected constructor(kind: 'iphone' | 'android', options: PhoneOptions) {
    this.version = options.version;
    this.label = options.version === undefined ? kind : `${kind} ${options.version}`;
    this.size = options.size;
    this.target = options.target;
    this.timeout = options.timeout ?? TIMEOUT;
  }

  /** Everything on the screen right now. */
  abstract list(): Promise<Element>;
  abstract screenshot(): Promise<Buffer>;
  protected abstract tap(point: Point): Promise<void>;
  protected abstract swipe(from: Point, to: Point, ms: number): Promise<void>;
  /** Empties the field that was just tapped, which says `current`, and types in it. */
  protected abstract type(text: string, current: string): Promise<void>;
  /** Puts away what would be on top of the screen: the keyboard. */
  protected abstract clear(): Promise<void>;
  abstract open(link: string): Promise<void>;
  abstract close(): Promise<void>;

  /** Where something is on a list of this phone. */
  protected findOn(list: Element, at: At): Box {
    return findIn(list, at, this.size, this.label);
  }

  async find(at: At): Promise<Box> {
    return this.findOn(await this.list(), at);
  }

  /** Waits for something to show up. What is wrong with the config is not waited for. */
  private async appear(at: At, why: string): Promise<{ box: Box; list: Element }> {
    const deadline = Date.now() + this.timeout;
    for (;;) {
      const list = await this.list();
      try {
        return { box: this.findOn(list, at), list };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        // Several of them are there too: that is enough to go on.
        if (message.includes(' times, at ')) return { box: this.firstOf(list, at), list };
        if (!message.includes('is not on the screen')) throw error;
        if (Date.now() > deadline) {
          throw new Error(`${this.label}: ${why}, ${nameOf(at)} never showed up. ${message}`, {
            cause: error,
          });
        }
      }
      await wait(200);
    }
  }

  private firstOf(list: Element, at: At): Box {
    const first = typeof at === 'string' || 'box' in at ? at : { ...at, first: true };
    return this.findOn(list, first);
  }

  async run(step: Action): Promise<void> {
    if ('click' in step) {
      await this.tap(middleOf((await this.appear(step.click, 'to touch it')).box));
    } else if ('fill' in step) {
      await this.fill(step.fill, step.value);
    } else if ('scrollTo' in step) {
      await this.scrollTo(step.scrollTo);
    } else if ('drag' in step) {
      const { from, to, ms = 400, times = 1 } = step.drag;
      for (let time = 0; time < times; time++) {
        await this.swipe(await pointOf(this, from), await pointOf(this, to), ms);
      }
    } else if ('wheel' in step) {
      throw new Error(`${this.label}: a phone has no mouse wheel. Use \`drag\``);
    }
    if (step.waitFor !== undefined) await this.appear(step.waitFor, 'before going on');
  }

  private async fill(at: At, value: string): Promise<void> {
    const { box, list } = await this.appear(at, 'to fill it');
    const current = textAt(list, box);
    await this.tap(middleOf(box));
    await this.type(value, current);
    // A field found by what it said can't be found that way any more.
    if (typeof at === 'string' || !('id' in at)) return;
    const after = await this.list();
    const says = textAt(after, this.findOn(after, at));
    // Some lists cut what a field says when it is long.
    if (says.endsWith('...') && value.startsWith(says.slice(0, -3))) return;
    const isAfterOther = says !== value && value !== '' && says.endsWith(value);
    if (isAfterOther || (says === current && current !== value)) {
      throw new Error(
        `${this.label}: "${value}" was typed in ${nameOf(at)}, and it says "${says}"`,
      );
    }
  }

  private canSee(list: Element, at: At): boolean {
    try {
      this.findOn(list, at);
      return true;
    } catch (error) {
      if (error instanceof Error && error.message.includes('is not on the screen')) return false;
      throw error;
    }
  }

  /** Down to the end, and then up to the start: a chat begins at its end. */
  private async scrollTo(at: At): Promise<void> {
    const x = Math.round(this.size.width / 2);
    const low = { x, y: Math.round(this.size.height * 0.7) };
    const high = { x, y: Math.round(this.size.height * 0.35) };
    let list = await this.list();
    for (const [from, to] of [
      [low, high],
      [high, low],
    ] as const) {
      for (let i = 0; i < SCROLLS; i++) {
        if (this.canSee(list, at)) return;
        await this.swipe(from, to, 500);
        const next = await this.settle();
        const isEnd = JSON.stringify(next) === JSON.stringify(list);
        list = next;
        if (isEnd) break;
      }
    }
    if (this.canSee(list, at)) return;
    throw new Error(`${this.label}: ${nameOf(at)} is not there to scroll to`);
  }

  /** Two lists in a row that are the same. */
  private async settle(): Promise<Element> {
    const deadline = Date.now() + SETTLE;
    let last = await this.list();
    while (Date.now() < deadline) {
      await wait(150);
      const now = await this.list();
      if (JSON.stringify(now) === JSON.stringify(last)) return now;
      last = now;
    }
    throw new Error(`${this.label}: the screen doesn't stop moving`);
  }

  /**
   * The list and the picture are two different questions, and the screen can
   * change between them. So: list, picture, and the list again. If it isn't the
   * same any more, start over.
   */
  async capture(things: At[]): Promise<{ boxes: Box[]; image: Buffer }> {
    await this.clear();
    for (let i = 0; i < TRIES; i++) {
      const list = await this.settle();
      const image = await this.screenshot();
      if (JSON.stringify(await this.list()) !== JSON.stringify(list)) continue;
      return { boxes: things.map((at) => this.findOn(list, at)), image };
    }
    throw new Error(`${this.label}: the screen changes while its picture is being taken`);
  }

  record(): Promise<void> {
    throw new Error(`${this.label}: a video can only be made on the web for now`);
  }

  async stopRecording(): Promise<Omit<Recording, 'steps'>> {
    return Promise.resolve({ frames: [], strokes: [] });
  }
}

/** What the element with this box says. What is around it can start at the same point. */
const textAt = (list: Element, box: Box): string =>
  allOf(list).find(
    (one) =>
      one.text !== undefined &&
      one.box?.x === box.x &&
      one.box.y === box.y &&
      one.box.width === box.width &&
      one.box.height === box.height,
  )?.text ?? '';

export const middleOf = (box: Box): Point => ({
  x: Math.round(box.x + box.width / 2),
  y: Math.round(box.y + box.height / 2),
});
