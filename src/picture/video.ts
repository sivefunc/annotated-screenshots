/**
 * The video of a picture: both sides playing at once, for a change that is about
 * movement. A browser page puts them side by side, frame by frame, and ffmpeg
 * only turns the frames into a video.
 */
import { execFile, spawn } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { promisify } from 'node:util';

import type { Browser, Page } from 'playwright';

import { escapeHtml } from '../draw.js';
import type { Box } from '../layout.js';
import type { Problem } from '../place/problems.js';
import { formatNote } from './draw.js';
import { fingerAt, frameAt, type Recording, timelineOf } from './recording.js';

export type VideoPanel = {
  title?: string;
  tone: string;
  size: { width: number; height: number };
  view: Box;
  recording: Recording;
};

/** GitHub plays a video in at most this, so the text is as big there as it is here. */
const WIDTH = 782;
const HEIGHT = 640;
const PAD = 16;
const GAP = 24;
const TITLE = 26;
const FPS = 30;
/** How long the end is shown first, when the start says nothing. */
const RESULT = 1_200;
const FINGER = 26;
const LONG = 10_000;
/** What GitHub takes on a free plan. */
const HEAVY = 10 * 1024 * 1024;

const ffmpeg = (): string => process.env['ANNOTATED_SCREENSHOTS_FFMPEG'] ?? 'ffmpeg';

/** Fails before capturing anything if the video could not be written. */
export async function checkFfmpeg(): Promise<void> {
  const { stdout } = await promisify(execFile)(ffmpeg(), ['-hide_banner', '-encoders']).catch(
    () => ({ stdout: '' }),
  );
  if (!stdout.includes('libx264')) {
    throw new Error(
      'a video needs ffmpeg with H.264. Install it with `brew install ffmpeg` or `apt install ffmpeg`, or write its path in ANNOTATED_SCREENSHOTS_FFMPEG',
    );
  }
}

const px = (value: number): string => `${Number(value.toFixed(2))}px`;

/** Everything that doesn't move. The text goes on top: at the bottom, the player's bar covers it. */
function stageHtml(panels: VideoPanel[], caption: string | undefined): string {
  const count = panels.length;
  const top = caption === undefined ? 0 : 34;
  const roomAcross = (WIDTH - 2 * PAD - GAP * (count - 1)) / count;
  const roomDown = HEIGHT - 2 * PAD - top - TITLE;
  const scale = Math.min(
    1.25,
    ...panels.map(({ view }) => Math.min(roomAcross / view.width, roomDown / view.height)),
  );
  const sections = panels.map(({ title, tone, view, size }) => {
    const image = `left:${px(-view.x * scale)};top:${px(-view.y * scale)};width:${px(size.width * scale)};height:${px(size.height * scale)}`;
    return `<section class="${tone}" data-scale="${scale}" data-x="${view.x}" data-y="${view.y}">
      ${title === undefined ? '' : `<h2>${escapeHtml(title)}</h2>`}
      <div class="screen" style="width:${px(view.width * scale)};height:${px(view.height * scale)}">
        <img alt="" style="${image}"><span class="finger"></span>
      </div>
    </section>`;
  });
  return `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box}
body{margin:0;background:#0f172a;color:#e6edf7;font:16px/1.35 Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}
main{width:${WIDTH}px;padding:${PAD}px;position:relative}
p{margin:0 0 10px;text-align:center}
b{font-weight:650;color:#fff}code{font:14px/1.3 ui-monospace,Menlo,monospace}
.row{display:flex;gap:${GAP}px;justify-content:center;align-items:flex-start}
h2{margin:0 0 6px;font-size:15px;line-height:20px;font-weight:650;text-align:center}
.before h2{color:#fca5a5}.after h2{color:#86efac}
.screen{position:relative;overflow:hidden;border-radius:10px;box-shadow:0 0 0 1px #334155}
.screen img{position:absolute;max-width:none}
.finger{position:absolute;width:${FINGER}px;height:${FINGER}px;margin:-${FINGER / 2}px;border-radius:50%;background:#0ea5e966;border:2px solid #0ea5e9;opacity:0}
.tag{position:absolute;right:${PAD}px;top:${PAD - 4}px;padding:3px 9px;border-radius:6px;background:#334155;color:#fff;font-size:13px;font-weight:600;visibility:hidden}
</style></head><body><main>${caption === undefined ? '' : `<p>${formatNote(caption)}</p>`}<div class="row">${sections.join('')}</div><span class="tag"></span></main></body></html>`;
}

/** For each side: the frame that is on, when it was taken, and where the finger is. */
type Moment = { taken: number; image: string; finger: { x: number; y: number } | null }[];

/** Puts a moment on the page. It runs in there. */
async function show({ moment, tag }: { moment: Moment; tag: string }): Promise<void> {
  const label = document.querySelector<HTMLElement>('.tag');
  if (label !== null) {
    label.textContent = tag;
    label.style.visibility = tag === '' ? 'hidden' : 'visible';
  }
  await Promise.all(
    [...document.querySelectorAll('section')].map(async (section, i) => {
      const { image = '', finger = null } = moment[i] ?? {};
      const picture = section.querySelector('img');
      const dot = section.querySelector<HTMLElement>('.finger');
      if (picture === null || dot === null) return;
      if (image !== '') {
        picture.src = image;
        await picture.decode();
      }
      dot.style.opacity = finger === null ? '0' : '1';
      if (finger === null) return;
      const scale = Number(section.dataset['scale']);
      dot.style.left = `${(finger.x - Number(section.dataset['x'])) * scale}px`;
      dot.style.top = `${(finger.y - Number(section.dataset['y'])) * scale}px`;
    }),
  );
}

/** Whether the two sides look the same right now. It runs in the page. */
function lookAlike(): boolean {
  const sides = [...document.querySelectorAll('img')].map((image) => {
    const canvas = document.createElement('canvas');
    canvas.width = 200;
    canvas.height = 400;
    const context = canvas.getContext('2d');
    context?.drawImage(image, 0, 0, 200, 400);
    return context?.getImageData(0, 0, 200, 400).data ?? new Uint8ClampedArray();
  });
  const [first, second] = sides;
  if (first === undefined || second === undefined) return false;
  let different = 0;
  for (let i = 0; i < first.length; i += 4) {
    if (Math.abs((first[i] ?? 0) - (second[i] ?? 0)) > 40) different++;
  }
  return different / (first.length / 4) < 0.01;
}

/** ffmpeg, waiting for JPEGs. */
function encoder(file: string): {
  write: (frame: Buffer) => Promise<void>;
  end: () => Promise<void>;
} {
  const input = `-f image2pipe -framerate ${FPS} -c:v mjpeg -i -`;
  // What every browser and phone plays, ready to start before it has all arrived.
  const output =
    '-vf scale=in_range=pc:out_range=tv,format=yuv420p -c:v libx264 -preset medium -crf 20 -movflags +faststart';
  const options = `-y -loglevel error ${input} ${output}`.split(' ');
  const process = spawn(ffmpeg(), [...options, file]);
  let errors = '';
  process.stderr.on('data', (data: Buffer) => (errors += data.toString()));
  const done = new Promise<void>((resolve, reject) => {
    process.on('error', reject);
    process.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg could not write ${file}: ${errors.trim()}`));
    });
  });
  // If it dies in the middle, `end` is what tells.
  process.stdin.on('error', () => undefined);
  return {
    write: async (frame) => {
      if (!process.stdin.write(frame) && process.exitCode === null) {
        await Promise.race([
          new Promise<void>((resolve) => process.stdin.once('drain', resolve)),
          done.catch(() => undefined),
        ]);
      }
    },
    end: async () => {
      process.stdin.end();
      await done;
    },
  };
}

export type VideoOptions = {
  caption?: string;
  /** What is written while the end is shown first. */
  endLabel: string;
};

export async function writeVideo(
  browser: Browser,
  panels: VideoPanel[],
  file: string,
  { caption, endLabel }: VideoOptions,
): Promise<{ problems: Problem[]; seconds: number }> {
  const recordings = panels.map((panel) => panel.recording);
  const timeline = timelineOf(recordings);
  const context = await browser.newContext({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: 2,
  });
  try {
    const page = await context.newPage();
    await page.addInitScript('globalThis.__name ??= (value) => value');
    await page.goto('about:blank');
    await page.setContent(stageHtml(panels, caption));
    await page.evaluate('document.fonts.ready');
    const momentAt = (time: number): Moment =>
      timeline.at(time).map((own, side) => {
        const recording = recordings[side] ?? { frames: [], strokes: [], steps: [] };
        const frame = frameAt(recording, own);
        const image = frame?.image.toString('base64') ?? '';
        return {
          taken: frame?.time ?? 0,
          image: image === '' ? '' : `data:image/jpeg;base64,${image}`,
          finger: fingerAt(recording, own) ?? null,
        };
      });

    const { write, end } = encoder(file);
    const stage = page.locator('main');
    let last: { key: string; frame: Buffer } = { key: '', frame: Buffer.alloc(0) };
    const draw = async (moment: Moment, tag: string): Promise<void> => {
      const key = JSON.stringify([moment.map(({ taken, finger }) => [taken, finger]), tag]);
      if (key !== last.key) {
        await page.evaluate(show, { moment, tag });
        last = { key, frame: await stage.screenshot({ type: 'jpeg', quality: 95 }) };
      }
      await write(last.frame);
    };
    // The first frame is what people see before they press play.
    const startSaysNothing = await firstLooksAlike(page, momentAt(0));
    const lead = startSaysNothing ? RESULT : 0;
    for (let time = 0; time < lead; time += 1000 / FPS) {
      await draw(momentAt(timeline.length), endLabel);
    }
    for (let time = 0; time <= timeline.length; time += 1000 / FPS) await draw(momentAt(time), '');
    await end();

    const seconds = (lead + timeline.length) / 1000;
    return { seconds, problems: await problemsOf(recordings, seconds, file) };
  } finally {
    await context.close();
  }
}

async function firstLooksAlike(page: Page, first: Moment): Promise<boolean> {
  if (first.length < 2) return false;
  await page.evaluate(show, { moment: first, tag: '' });
  return page.evaluate(lookAlike);
}

async function problemsOf(
  recordings: Recording[],
  seconds: number,
  file: string,
): Promise<Problem[]> {
  const problems: Problem[] = [];
  if (recordings.every((recording) => recording.frames.length < 2)) {
    problems.push({ message: 'nothing moves in the video' });
  }
  if (seconds * 1000 > LONG) {
    problems.push({
      message: `the video is ${seconds.toFixed(0)} s long: nobody waits that much to see one change`,
    });
  }
  const { size } = await stat(file);
  if (size > HEAVY) {
    const megabytes = (size / 1024 / 1024).toFixed(0);
    problems.push({ message: `the video is ${megabytes} MB, and GitHub takes 10 on a free plan` });
  }
  return problems;
}
