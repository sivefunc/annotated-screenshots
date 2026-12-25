/**
 * What was seen while the steps ran, and how to play both sides together.
 *
 * The two sides never take exactly as long. Each step starts at the same moment
 * on both, and the one that ends first waits: cutting them to the same length
 * used to leave the last drag of one side out.
 */

export type Frame = { time: number; image: Buffer };

/** Where the finger is, from when it touches until it lifts. */
export type Stroke = { time: number; x: number; y: number }[];

export type Recording = {
  /** Only the ones that are different from the one before. */
  frames: Frame[];
  strokes: Stroke[];
  /** When each step started and ended. */
  steps: { from: number; to: number }[];
};

/** Keeps what a device shows, and where the finger is, while some steps run. */
export class Recorder {
  private readonly frames: Frame[] = [];
  private readonly strokes: Stroke[] = [];
  /** When it has to end, even if something is still moving. */
  private deadline = Infinity;
  private loop: Promise<void> = Promise.resolve();

  constructor(private readonly take: () => Promise<Buffer>) {}

  /** Comes back once it has seen how everything was before the first step. */
  async start(): Promise<void> {
    await this.look();
    this.loop = this.keepLooking();
  }

  /** Whether something changed. The same screen twice is one frame that lasts longer. */
  private async look(): Promise<boolean> {
    const time = Date.now();
    const image = await this.take();
    if (this.frames.at(-1)?.image.equals(image) === true) return false;
    this.frames.push({ time, image });
    return true;
  }

  private async keepLooking(): Promise<void> {
    for (;;) {
      // Asked before looking: only what is seen after the last step says how it ends.
      const isEnding = this.deadline < Infinity;
      const isMoving = await this.look();
      if ((isEnding && !isMoving) || Date.now() > this.deadline) return;
    }
  }

  /** The finger is here. `isNew` when it has just touched. */
  touch(x: number, y: number, isNew = false): void {
    if (isNew) this.strokes.push([]);
    this.strokes.at(-1)?.push({ time: Date.now(), x, y });
  }

  /** Ends once nothing moves. */
  async stop(): Promise<Omit<Recording, 'steps'>> {
    this.deadline = Date.now() + STILL;
    await this.loop;
    return { frames: this.frames, strokes: this.strokes };
  }
}

/** Before the first step, after the last change of each one, and at the end, in ms. */
const LEAD = 400;
const PAUSE = 250;
const HOLD = 1_000;
/** How long to wait at the end for everything to stop moving, in ms. */
const STILL = 3_000;

/** The last time something changed between two moments. */
function lastChange({ frames, strokes }: Recording, from: number, to: number): number {
  const times = [...frames, ...strokes.flat()].map(({ time }) => time);
  return Math.max(from, ...times.filter((time) => time >= from && time <= to));
}

export type Timeline = {
  /** In ms. */
  length: number;
  /** For a moment of the video, the moment of each recording. */
  at: (time: number) => number[];
};

export function timelineOf(recordings: Recording[]): Timeline {
  const count = Math.min(...recordings.map(({ steps }) => steps.length));
  const starts = Array.from({ length: count }, (_, step) =>
    recordings.map(({ steps }) => steps[step]?.from ?? 0),
  );
  const lengths = starts.map(
    (from, step) =>
      Math.max(
        ...recordings.map((recording, side) => {
          const start = from[side] ?? 0;
          return lastChange(recording, start, recording.steps[step]?.to ?? start) - start;
        }),
      ) + PAUSE,
  );
  const length = LEAD + lengths.reduce((sum, one) => sum + one, 0) + HOLD;
  return {
    length,
    at: (time) => {
      let rest = Math.max(0, time - LEAD);
      let step = 0;
      while (step < count - 1 && rest >= (lengths[step] ?? 0)) rest -= lengths[step++] ?? 0;
      return recordings.map(({ steps }, side) => {
        const { from, to } = steps[step] ?? { from: 0, to: 0 };
        // Past its own end, a side waits for the other one.
        return Math.min((starts[step]?.[side] ?? from) + rest, step === count - 1 ? Infinity : to);
      });
    },
  };
}

/** The frame that is on at a moment. */
export function frameAt({ frames }: Recording, time: number): Frame | undefined {
  return frames.findLast((frame) => frame.time <= time) ?? frames[0];
}

/** Where the finger is at a moment, if it is down. */
export function fingerAt(
  { strokes }: Recording,
  time: number,
): { x: number; y: number } | undefined {
  const stroke = strokes.find((one) => {
    const [first] = one;
    const last = one.at(-1);
    return first !== undefined && last !== undefined && first.time <= time && time <= last.time;
  });
  return stroke?.findLast((point) => point.time <= time);
}
