/**
 * What every place where the app can run has to know how to do. The rest of the
 * tool doesn't know if it is talking to a browser or to a phone.
 */
import type { Box } from '../layout.js';
import type { Recording } from './recording.js';
import type { Action, At, Place, Version } from './types.js';

export interface Device {
  /** To say where something went wrong: `web before`. */
  readonly label: string;
  readonly version: Version | undefined;
  /** The size of the screen, in the units of its boxes. */
  readonly size: { width: number; height: number };
  /** Opens a screen from nothing, and waits for it. `link` goes after the target's address. */
  open: (link: string) => Promise<void>;
  /** Does one step, and waits for what it says. */
  run: (step: Action) => Promise<void>;
  find: (at: At) => Promise<Box>;
  /** Once nothing moves: where each thing is, and the screen at that same moment. */
  capture: (things: At[]) => Promise<{ boxes: Box[]; image: Buffer }>;
  /** Starts to keep what is seen, and comes back once it has seen something. */
  record: () => Promise<void>;
  /** What was seen since then. Its `steps` are for whoever ran them to fill in. */
  stopRecording: () => Promise<Omit<Recording, 'steps'>>;
  close: () => Promise<void>;
}

/** An address and what goes after it, with one slash between them. */
export function linkTo(address: string, link: string): string {
  if (link === '') return address;
  if (address.endsWith('/') && link.startsWith('/')) return address + link.slice(1);
  const isJoined = /[/=]$/.test(address) || /^[/?#]/.test(link);
  return isJoined ? address + link : `${address}/${link}`;
}

/** How a thing is written in the config, to find it later in what was captured. */
export const keyOf = (at: At): string => (typeof at === 'string' ? at : JSON.stringify(at));

/** The same for an error. */
export function nameOf(at: At): string {
  if (typeof at === 'string') return `"${at}"`;
  if ('id' in at) return `the id "${at.id}"`;
  if ('text' in at) return `the text "${at.text}"`;
  return `the box [${at.box.join(', ')}]`;
}

export const listOf = (at: At | At[]): At[] => (Array.isArray(at) ? at : [at]);

export const isPoint = (place: Place): place is readonly [number | string, number | string] =>
  Array.isArray(place);

/** `38%` of the screen, or px. */
function along(value: number | string, length: number): number {
  if (typeof value === 'number') return value;
  const match = /^(-?\d+(?:\.\d+)?)(%|px)?$/.exec(value.trim());
  if (match === null) throw new Error(`"${value}" is not a place: write px, or a percentage`);
  const number = Number(match[1]);
  return match[2] === '%' ? (number / 100) * length : number;
}

export async function pointOf(device: Device, place: Place): Promise<{ x: number; y: number }> {
  if (isPoint(place)) {
    return {
      x: Math.round(along(place[0], device.size.width)),
      y: Math.round(along(place[1], device.size.height)),
    };
  }
  const box = await device.find(place);
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

type Seen = { box: Box; whole: boolean };

/**
 * The one thing a note means, among everything that matches. A note can only
 * point at something that is on the screen, once: pointing at the wrong one is
 * worse than not drawing anything.
 */
export function pickOne(label: string, at: At, matches: Seen[], onScreen: string[]): Box {
  const first = typeof at !== 'string' && 'first' in at && (at.first ?? false);
  const whole = matches.filter((match) => match.whole);
  const options = whole.length > 0 ? whole : matches;
  if (first || options.length === 1) {
    const [top] = options.toSorted((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
    if (top !== undefined) return top.box;
  }
  if (options.length > 1) {
    const where = options.map(({ box }) => `[${Math.round(box.x)}, ${Math.round(box.y)}]`);
    throw new Error(
      `${label}: ${nameOf(at)} is on the screen ${options.length} times, at ${where.join(' and ')}. ` +
        'Write something only one of them has, or `first: true` for the top one.',
    );
  }
  const seen = onScreen.slice(0, 12).map((text) => `"${text}"`);
  throw new Error(
    `${label}: ${nameOf(at)} is not on the screen.` +
      (seen.length > 0 ? ` On it now: ${seen.join(', ')}` : ''),
  );
}
