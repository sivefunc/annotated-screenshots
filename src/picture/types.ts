/**
 * A picture: the screen with notes beside it, usually before and after a change.
 *
 * It is written once and runs in every place in `targets`. Each place gives its
 * own picture.
 */

export type Version = 'before' | 'after';

/** One thing for the whole target, or one for each version of the app. */
export type Versions<T> = T | { before: T; after: T };

export type WebTarget = {
  /** Its address with the app running. The two versions need one each, both up at once. */
  before: string;
  after: string;
  /** Defaults to the config's. */
  viewport?: { width: number; height: number };
  /** Behave as a phone's browser: touch, and no scrollbars. By default, when it is narrower than 500. */
  mobile?: boolean;
};

export type PhoneTarget = {
  /** Which one: the simulator's name or id, or the name `adb devices` gives. It has to be on. */
  device: string;
  /** The app to close and open again before each picture: `com.example.chat`. Its data stays. */
  app: string;
  /** How the links of the app begin: `example://`. */
  url: string;
  /**
   * The build of each version, `.app` or `.apk`. A phone holds one at a time, so
   * each one is installed, captured, and then the next. Without them, whatever is
   * installed is used.
   */
  before?: string;
  after?: string;
  /** Allow a real Android phone. Only emulators by default. */
  physical?: boolean;
};

export type IPhoneTarget = PhoneTarget & {
  /**
   * What touches the screen and says where everything is. `xcode`, the default,
   * comes with Xcode 27. `maestro` needs Maestro and Java, and works with an older
   * Xcode.
   */
  driver?: 'xcode' | 'maestro';
};

/** Where the app runs. The tool only opens it: starting it, with its backend and its data, is up to you. */
export type Targets = {
  /** An address, or one for each version. */
  web?: string | WebTarget | (Omit<WebTarget, 'before' | 'after'> & { url: string });
  /** A simulator. It needs Xcode 27, or Maestro. */
  iphone?: IPhoneTarget;
  /** It needs only `adb`. */
  android?: PhoneTarget;
};

export type TargetName = keyof Targets;

/** What something is on the screen. */
export type At =
  /** A Playwright selector. Only on the web. */
  | string
  /** A `data-testid` or an `id`. */
  | { id: string; first?: boolean }
  /**
   * What it says. If it is inside a button, a bubble or a small card, the box
   * goes around that; `tight` keeps it on the text.
   */
  | { text: string; first?: boolean; tight?: boolean }
  /** Left, top, width and height: in CSS px on the web, and in the image's own pixels on one you already have. */
  | { box: readonly [x: number, y: number, width: number, height: number] };

export type Note = {
  /** What it points at. With several, one box goes around them all. */
  at: At | At[];
  /** What it says. `**bold**` and `` `code` `` work. */
  note: string;
  /** More space around it, in px of the screen. */
  pad?: number | { top?: number; right?: number; bottom?: number; left?: number };
  /** Take the box from the other version, to mark where something is missing. */
  boxFrom?: Version;
};

/** Across and down: in px, or in percent of the screen. Or the middle of something. */
export type Place = readonly [across: number | string, down: number | string] | At;

export type Drag = {
  from: Place;
  to: Place;
  /** How long the finger takes. 400 by default. */
  ms?: number;
  /** 1 by default. */
  times?: number;
};

/** A step to reach what gets captured, on every target. The same warning as for `Step`: never one that saves or sends. */
export type Action =
  | { waitFor: At }
  | { click: At; waitFor?: At }
  | { fill: At; value: string; waitFor?: At }
  | { scrollTo: At; waitFor?: At }
  /** A finger. Never a mouse wheel: a page can listen to one and not the other. */
  | { drag: Drag; waitFor?: At }
  /** The mouse wheel, only on the web. `by` is how many px down. */
  | { wheel: { by: number; over?: Place }; waitFor?: At };

/** A screen of a finished Trazo run. */
export type TrazoScreen = {
  /** The folder of its runs, like `.trazo/local`. */
  trazo: string;
  /** What the flow calls it. */
  screen: string;
  /** Which run. The last one by default. */
  run?: string;
  platform?: 'ios' | 'android' | 'web';
};

/** A file, relative to the config, or a screen from Trazo. */
export type SavedImage = string | TrazoScreen;

export type Picture = {
  /** File name: `<name>.<target>.png`. Letters, digits, dashes and underscores. */
  name: string;
  /** What goes after the target's address. */
  open?: string;
  /**
   * An image you already have, or one for each side, instead of running the app.
   * It is written to `<name>.png`.
   */
  image?: Versions<SavedImage>;
  /** The only targets it runs on. All of them by default. */
  on?: TargetName[];
  /** Which entry of `sessions` to log in with. Only on the web. */
  session?: string;
  steps?: Action[];
  /**
   * Write a video of the steps too, to `<name>.<target>.mp4`, for a change that
   * is about movement. The text goes on top of it. It needs `ffmpeg`.
   */
  video?: string | boolean;
  /** Show only the part of the screen around this, instead of the whole. */
  crop?: At | At[];
  /** Space around `crop`, in px of the screen. 16 by default. */
  padding?: number;
  /** The notes of each version. */
  before?: Note[];
  after?: Note[];
  /** The notes, when there is nothing to compare. */
  notes?: Note[];
};

/** A screen as it was captured: `raw/<name>.<target>.<version>.json`. */
export type Capture = {
  name: string;
  target: string;
  version?: Version;
  /** When it was taken. */
  taken: string;
  /** In the units its boxes are in: CSS px on the web. */
  size: { width: number; height: number };
  /** Where each thing is, by what was written to find it. */
  boxes: Record<string, { x: number; y: number; width: number; height: number }>;
};
