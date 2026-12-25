/**
 * `bun run site:record`: runs the tool for real and keeps what the website
 * replays: the lines of the config, how the finger and the list moved, and the
 * picture as the tool drew it. Nothing on the page was placed by hand.
 *
 * With `--video` it films the example again too. That needs ffmpeg.
 */
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Browser, BrowserContext, Page } from 'playwright';

import { serve } from '../examples/compare/serve.js';
import { decodePng, defineConfig, launchBrowser, run } from '../src/index.js';
import type { Box } from '../src/index.js';
import { runPictures } from '../src/picture/index.js';
import type { Capture } from '../src/picture/types.js';
import { padBoxes } from '../src/place/boxes.js';
import { type Costs, costsOf, INK, inkMap, PLAIN, RULE } from '../src/place/ink.js';
import { candidateLines, type Point, segmentsOf } from '../src/place/lines.js';
import { cut, shrink } from '../src/place/pixels.js';
import config from './annotate.config.js';

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));
const PUBLIC = here('./public/');
const PICTURES = join(PUBLIC, 'pictures');

/** What a finger did, and where the list was: [ms, x, y, is it down, scrollTop]. */
type Sample = [number, number, number, 0 | 1, number];

/** Runs inside the page, before the page's own code. */
const WATCH = `
  const samples = (window.fingerSamples = []);
  let finger = [0, 0, 0];
  const add = () => {
    const list = document.getElementById('messages');
    const now = [Math.round(performance.now()), ...finger, Math.round(list?.scrollTop ?? 0)];
    if (String(now.slice(1)) !== String(samples.at(-1)?.slice(1))) samples.push(now);
  };
  for (const type of ['touchstart', 'touchmove', 'touchend']) {
    addEventListener(type, ({ changedTouches: [touch] }) => {
      finger = [Math.round(touch.clientX), Math.round(touch.clientY), type === 'touchend' ? 0 : 1];
      add();
    }, { capture: true, passive: true });
  }
  const look = () => { add(); requestAnimationFrame(look); };
  requestAnimationFrame(look);
`;

/** The page of the example, on its own port as a real app would be. */
async function serveVersion(page: string, port: number, version: string): Promise<() => void> {
  const html = page
    .replace("location.pathname.startsWith('/after/')", String(version === 'after'))
    .replace('<head>', `<head><script>${WATCH}</script>`);
  const server = createServer((_, response) => {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(html);
  });
  await new Promise<void>((done) => server.listen(port, 'localhost', done));
  return () => server.close();
}

/** Calls `look` with each page right before its context closes. */
function watching(browser: Browser, look: (page: Page) => Promise<void>): Browser {
  return new Proxy(browser, {
    get(target, key) {
      if (key !== 'newContext') {
        const value: unknown = Reflect.get(target, key);
        return typeof value === 'function' ? (value.bind(target) as unknown) : value;
      }
      return async (options: Parameters<Browser['newContext']>[0]): Promise<BrowserContext> => {
        const context = await target.newContext(options);
        const close = context.close.bind(context);
        context.close = async () => {
          for (const page of context.pages()) await look(page);
          await close();
        };
        return context;
      };
    },
  });
}

/** The picture as HTML, without its screenshots. */
const sheetOf = (page: Page): Promise<string | undefined> =>
  page.evaluate(() => {
    const sheet = document.querySelector('.sheet');
    for (const image of sheet?.querySelectorAll('img') ?? []) image.remove();
    return sheet?.outerHTML;
  });

/** Any image as a WebP, by the browser that is already open. */
async function toWebp(browser: Browser, image: Buffer, file: string, quality: number) {
  const page = await browser.newPage();
  const data = await page.evaluate(
    async ({ source, quality: wanted }) => {
      const picture = new Image();
      picture.src = source;
      await picture.decode();
      const canvas = document.createElement('canvas');
      canvas.width = picture.naturalWidth;
      canvas.height = picture.naturalHeight;
      canvas.getContext('2d')?.drawImage(picture, 0, 0);
      return canvas.toDataURL('image/webp', wanted);
    },
    { source: `data:image/png;base64,${image.toString('base64')}`, quality },
  );
  await writeFile(join(PICTURES, file), Buffer.from(data.split(',')[1] ?? '', 'base64'));
  await page.close();
}

/** What the tool sees: text in one color, borders in another, and nothing else. */
async function drawInk(browser: Browser, ink: ReturnType<typeof inkMap>): Promise<void> {
  const page = await browser.newPage();
  const data = await page.evaluate(
    ({ width, height, kind, plain, rule }) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      const image = context?.createImageData(width, height);
      if (!context || !image) throw new Error('no canvas');
      kind.forEach((what, i) => {
        if (what === plain) return;
        image.data.set(what === rule ? [71, 85, 105, 255] : [226, 232, 240, 255], i * 4);
      });
      context.putImageData(image, 0, 0);
      return canvas.toDataURL('image/png');
    },
    { ...ink, kind: [...ink.kind], plain: PLAIN, rule: RULE },
  );
  await writeFile(join(PICTURES, 'ink.png'), Buffer.from(data.split(',')[1] ?? '', 'base64'));
  await page.close();
}

const browser = await launchBrowser(config);
const baseDir = await mkdtemp(join(tmpdir(), 'annotated-screenshots-site-'));
const options = {
  baseDir,
  onProblem: (name: string, problem: unknown) => {
    throw new Error(`${name} has something wrong: ${JSON.stringify(problem)}`);
  },
};
const readRaw = async (name: string): Promise<Capture> =>
  JSON.parse(await readFile(join(baseDir, `screenshots/raw/${name}.json`), 'utf8')) as Capture;

/** The one that runs line by line. */
async function recordRun() {
  const chat = await readFile(here('../examples/compare/chat.html'), 'utf8');
  const closers = await Promise.all([
    serveVersion(chat, 4310, 'before'),
    serveVersion(chat, 4311, 'after'),
  ]);
  let sheet: string | undefined;
  const moves: Record<string, Sample[]> = {};
  const watched = watching(browser, async (page) => {
    sheet = (await sheetOf(page)) ?? sheet;
    const samples = await page.evaluate(
      () => (globalThis as { fingerSamples?: unknown }).fingerSamples as Sample[] | undefined,
    );
    if (samples !== undefined) moves[page.url().includes(':4310') ? 'before' : 'after'] = samples;
  });
  await runPictures(watched, config, config.shots, options);
  for (const close of closers) close();
  const raws = await Promise.all(
    ['before', 'after'].map((version) => readRaw(`finger-scroll.web.${version}`)),
  );
  return {
    // The page on the website has no address of its own to read this from.
    page: chat.replace('location.search', "'?messages=60'"),
    sheet,
    moves,
    found: raws.map(({ boxes }) => Object.values(boxes)[0]),
  };
}

const TABLE = new URL('../examples/demo/index.html', import.meta.url).href;
const TABLE_SCREEN = { width: 860, height: 600 };
const PADDING = 12;
/** How many of the lines it tried go on the page. */
const SHOWN = 170;

/** The one that shows how a line finds its way. */
async function recordTable() {
  const named = [{ text: 'Northgate' }, { text: 'Paused' }];
  const table = defineConfig({
    outDir: 'screenshots',
    targets: { web: { url: TABLE, viewport: TABLE_SCREEN } },
    shots: [
      {
        name: 'table',
        open: '',
        steps: [{ waitFor: 'table' }],
        crop: 'table',
        padding: PADDING,
        notes: [
          { at: { text: 'Northgate' }, note: 'Customers see the **city** at checkout.' },
          { at: { text: 'Paused' }, note: 'No orders come here.' },
        ],
      },
    ],
  });
  let sheet: string | undefined;
  let drawn = { width: 0, height: 0 };
  const watched = watching(browser, async (page) => {
    const screen = page.locator('.sheet .screen');
    if ((await screen.count()) === 0) return;
    drawn = (await screen.boundingBox()) ?? drawn;
    sheet = await sheetOf(page);
  });
  await runPictures(watched, table, table.shots, options);

  // The same questions the tool asks to place its lines, to show the answers.
  const { size, boxes } = await readRaw('table.web');
  const found = (key: string): Box => {
    const box = boxes[key];
    if (box === undefined) throw new Error(`${key} is not in ${Object.keys(boxes).join(', ')}`);
    return box;
  };
  const around = found('table');
  const view = {
    x: around.x - PADDING,
    y: around.y - PADDING,
    width: around.width + 2 * PADDING,
    height: around.height + 2 * PADDING,
  };
  const pixels = decodePng(await readFile(join(baseDir, 'screenshots/raw/table.web.png')));
  const density = pixels.width / size.width;
  const shown = cut(pixels, {
    x: view.x * density,
    y: view.y * density,
    width: view.width * density,
    height: view.height * density,
  });
  const width = Math.round(drawn.width);
  const height = Math.round(drawn.height);
  const scale = width / view.width;
  const ink = inkMap(shrink(shown, width, height));
  const targets = named.map((thing) => {
    const box = found(JSON.stringify(thing));
    return {
      x: (box.x - view.x) * scale,
      y: (box.y - view.y) * scale,
      width: box.width * scale,
      height: box.height * scale,
    };
  });
  const costs = costsOf(ink);
  const padded = padBoxes(costsOf(ink, 0.25), targets);
  const isInk = (x: number, y: number): boolean =>
    ink.kind[Math.round(y) * width + Math.round(x)] === INK;
  /** Whether a straight part runs over text, in steps of 1 px. */
  const covers = ([x1, y1]: Point, [x2, y2]: Point): boolean => {
    const length = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
    return Array.from({ length }, (_, i) => i / length).some((part) =>
      isInk(x1 + (x2 - x1) * part, y1 + (y2 - y1) * part),
    );
  };
  // Every line it tries ends with a level part, so that is where they can be seen.
  const tried = padded.flatMap((box, i) => {
    const lines: [points: Point[], isOverText: boolean][] = [];
    const listening: Costs = {
      ...costs,
      across: (y, from, to) => {
        const bottom = box.y + box.height;
        const points: Point[] = [
          [from, y],
          [to, y],
        ];
        // The ones with a turn leave through the top or the bottom of the box.
        if (y < box.y) points.unshift([from, box.y]);
        if (y > bottom) points.unshift([from, bottom]);
        lines.push([
          points.map(([x, at]) => [Math.round(x), Math.round(at)]),
          segmentsOf(points).some(([a, b]) => covers(a, b)),
        ]);
        return costs.across(y, from, to);
      },
    };
    candidateLines(listening, padded, i, ['left', 'right']);
    return lines;
  });
  const every = Math.ceil(tried.length / SHOWN);
  const lines = tried.filter((_, i) => i % every === 0);
  await drawInk(browser, ink);
  const page = await browser.newPage({ viewport: TABLE_SCREEN, deviceScaleFactor: 2 });
  await page.goto(TABLE);
  await toWebp(browser, await page.screenshot({ clip: view }), 'table.webp', 0.92);
  await page.close();
  return { sheet, width, height, lines, tried: tried.length };
}

/** The same pictures as the README. The phones are not turned on for this. */
async function copyPictures(): Promise<void> {
  const names = { iphone: 'iphone', android: 'android', saved: 'saved', example: 'sheet' };
  await Promise.all(
    Object.entries(names).map(async ([from, to]) =>
      toWebp(browser, await readFile(here(`../docs/${from}.png`)), `${to}.webp`, 0.9),
    ),
  );
}

async function film(): Promise<void> {
  const { url, close } = await serve();
  process.env['APP'] = url;
  const { default: compare } = await import('../examples/compare/annotate.config.js');
  await run(compare, { baseDir, only: ['finger-scroll'] });
  close();
  await copyFile(join(baseDir, 'out/finger-scroll.web.mp4'), join(PICTURES, 'video.mp4'));
}

await mkdir(PICTURES, { recursive: true });
const [recorded, table] = await Promise.all([recordRun(), recordTable(), copyPictures()]);
// On its own: how smooth it is depends on nothing else running.
if (process.argv.includes('--video')) await film();
await browser.close();
await rm(baseDir, { recursive: true });

const source = await readFile(here('./annotate.config.ts'), 'utf8');
const RUN = {
  config: source.replace('../src/index.js', 'annotated-screenshots').trimEnd(),
  ...recorded,
  table,
};
await writeFile(
  join(PUBLIC, 'run.js'),
  `// Written by site/record.ts. Don't edit it: run \`bun run site:record\`.\nwindow.RUN = ${JSON.stringify(RUN)};\n`,
);
console.log(
  `site/public/run.js: ${table.tried} lines tried for the table, ${table.lines.length} of them shown`,
);
