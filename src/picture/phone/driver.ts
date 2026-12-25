/**
 * What `simctl` can't do on an iPhone: touch the screen, and say where
 * everything is. Xcode does it since version 27, and Maestro does it too.
 */
import type { Element } from '../elements.js';

export type Point = { x: number; y: number };

export interface Driver {
  /** Everything on the screen right now. */
  list: () => Promise<Element>;
  tap: (point: Point) => Promise<void>;
  swipe: (from: Point, to: Point, ms: number) => Promise<void>;
  /** Empties the field that was just tapped, which says `current`, and types in it. */
  type: (text: string, current: string) => Promise<void>;
  close: () => Promise<void>;
}

export type DriverOptions = {
  /** The simulator's id, and the app that is being captured. */
  udid: string;
  app: string;
  log?: ((line: string) => void) | undefined;
};

/** Bars that both list over large parts of the screen, and nobody means. */
export const NOISE = /^(Vertical|Horizontal) scroll bar, \d+ pages?$/;
