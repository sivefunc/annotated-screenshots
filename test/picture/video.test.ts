import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  fingerAt,
  frameAt,
  Recorder,
  type Recording,
  timelineOf,
} from '../../src/picture/recording.js';
import { checkFfmpeg } from '../../src/picture/video.js';
import { startApp, takeOn } from './app.js';

const image = (name: string): Buffer => Buffer.from(name);

/** A side whose steps last this long, with a change at the end of each one. */
function side(begin: number, lengths: number[]): Recording {
  let time = begin;
  const recording: Recording = {
    frames: [{ time, image: image('start') }],
    strokes: [],
    steps: [],
  };
  for (const [i, length] of lengths.entries()) {
    recording.steps.push({ from: time, to: time + length + 300 });
    recording.frames.push({ time: time + length, image: image(`end of ${i}`) });
    time += length + 300;
  }
  return recording;
}

describe('timelineOf', () => {
  // The second side was filmed later, and its first step takes longer.
  const quick = side(1_000, [400, 400]);
  const slow = side(90_000, [900, 400]);
  const timeline = timelineOf([quick, slow]);
  const seen = (time: number): (string | undefined)[] =>
    timeline.at(time).map((own, i) => frameAt([quick, slow][i] ?? quick, own)?.image.toString());

  it('starts every step at the same time on both sides, and the quick one waits', () => {
    expect(seen(0)).toEqual(['start', 'start']);
    expect(seen(400 + 500)).toEqual(['end of 0', 'start']);
    expect(seen(400 + 950)).toEqual(['end of 0', 'end of 0']);
    // The second step starts for both once the slow one is done, and not before.
    const second = 400 + 900 + 250;
    expect(timeline.at(second)).toEqual([1_700, 91_200]);
    expect(seen(second + 420)).toEqual(['end of 1', 'end of 1']);
  });

  it('leaves out the time nothing happens, and holds the end', () => {
    expect(timeline.length).toBe(400 + (900 + 250) + (400 + 250) + 1_000);
    expect(seen(timeline.length)).toEqual(['end of 1', 'end of 1']);
  });
});

describe('Recorder', () => {
  /** A screen that changes at some moments, seen by a computer that needs `slowness` ms for each look. */
  const watch = async (slowness: number, changes: number[]): Promise<string[]> => {
    let state = 0;
    const recorder = new Recorder(async () => {
      const seen = image(String(state));
      await new Promise((done) => setTimeout(done, slowness));
      return seen;
    });
    await recorder.start();
    for (const change of changes) setTimeout(() => state++, change);
    // The step is over long before a slow computer has looked twice.
    await new Promise((done) => setTimeout(done, 20));
    const { frames } = await recorder.stop();
    return frames.map((frame) => frame.image.toString());
  };

  it('sees how it was and how it ends, however slow the computer is', async () => {
    expect(await watch(150, [5])).toEqual(['0', '1']);
  });

  it('waits for what is still moving after the last step', async () => {
    expect((await watch(30, [5, 40, 70, 100])).at(-1)).toBe('4');
  });
});

describe('fingerAt', () => {
  const recording: Recording = {
    frames: [],
    steps: [],
    strokes: [
      [
        { time: 100, x: 10, y: 10 },
        { time: 200, x: 10, y: 50 },
      ],
      [{ time: 400, x: 90, y: 90 }],
    ],
  };

  it('is only there from when it touches until it lifts', () => {
    expect(fingerAt(recording, 50)).toBeUndefined();
    expect(fingerAt(recording, 150)).toMatchObject({ y: 10 });
    expect(fingerAt(recording, 200)).toMatchObject({ y: 50 });
    expect(fingerAt(recording, 300)).toBeUndefined();
    expect(fingerAt(recording, 400)).toMatchObject({ x: 90 });
  });
});

const hasFfmpeg = await checkFfmpeg().then(
  () => true,
  () => false,
);

describe('a video of the steps', () => {
  let app: { url: string; close: () => void };
  beforeAll(async () => {
    app = await startApp();
  });
  afterAll(() => {
    app.close();
    vi.unstubAllEnvs();
  });
  const take = takeOn(() => app);
  const notes = { before: [{ at: 'dialog', note: 'It asks.' }], after: [] };

  it.skipIf(!hasFfmpeg)('is written next to the picture', async () => {
    const { files, problems } = await take({
      ...notes,
      steps: [{ click: { id: 'ask' }, waitFor: 'dialog' }],
      video: 'Deleting **asks** first.',
    });
    expect(files.map((file) => file.split('/').at(-1))).toEqual(['form.web.png', 'form.web.mp4']);
    expect(problems).toEqual([]);
    const [, video = ''] = files;
    expect(readFileSync(video).toString('latin1', 4, 8)).toBe('ftyp');
    const about = execFileSync(
      'ffprobe',
      `-v error -show_entries stream=codec_name,pix_fmt,width,height -of csv=p=0 ${video}`.split(
        ' ',
      ),
    ).toString();
    // Twice what GitHub shows, in what every browser plays.
    expect(about).toMatch(/^h264,1564,\d+[02468],yuv420p/);
  });

  it('needs something that moves', async () => {
    const still = { ...notes, steps: [{ waitFor: { id: 'ask' } }], video: true };
    await expect(take(still)).rejects.toThrow(/a video needs a step that moves something/);
  });

  it('says how to get ffmpeg before capturing anything', async () => {
    vi.stubEnv('ANNOTATED_SCREENSHOTS_FFMPEG', '/nowhere/ffmpeg');
    const moving = { ...notes, steps: [{ click: { id: 'ask' } }], video: true };
    await expect(take(moving)).rejects.toThrow(/needs ffmpeg with H.264. Install it with/);
  });
});
