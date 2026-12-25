/**
 * `bun run site:record`: runs the tool for real and keeps what the website
 * shows: the lines of the config, how the finger and the list moved, the picture
 * as the tool drew it, and where things are on a screen. Nothing on the page was
 * placed by hand.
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
import { decodePng, launchBrowser, type Pixels, run } from '../src/index.js';
import { runPictures } from '../src/picture/index.js';
import { layoutsFor } from '../src/picture/layout.js';
import type { At, Capture } from '../src/picture/types.js';
import { addressesOf, WebDevice } from '../src/picture/web.js';
import { cut, shrink } from '../src/place/pixels.js';
import config from './annotate.config.js';

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));
const PICTURES = here('./public/pictures/');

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

const browser = await launchBrowser(config);
const baseDir = await mkdtemp(join(tmpdir(), 'annotated-screenshots-site-'));
const options = {
  baseDir,
  onProblem: (name: string, problem: unknown) => {
    throw new Error(`${name} has something wrong: ${JSON.stringify(problem)}`);
  },
};
/** Plain pixels as a PNG, in an address the page can read back without a server. */
async function toPng({ data, width, height }: Pixels): Promise<string> {
  const page = await browser.newPage();
  const url = await page.evaluate(
    ({ values, w, h }) => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const context = canvas.getContext('2d');
      const image = context?.createImageData(w, h);
      if (!context || !image) throw new Error('no canvas');
      for (let i = 0; i < w * h; i++) {
        image.data.set([...values.slice(i * 3, i * 3 + 3), 255], i * 4);
      }
      context.putImageData(image, 0, 0);
      return canvas.toDataURL('image/png');
    },
    { values: [...data], w: width, h: height },
  );
  await page.close();
  return url;
}
const readRaw = async (name: string): Promise<Capture> =>
  JSON.parse(await readFile(join(baseDir, `screenshots/raw/${name}.json`), 'utf8')) as Capture;

/** The one that runs line by line. */
async function recordRun(chat: string) {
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
  const picture = await readFile(join(baseDir, 'screenshots/finger-scroll.web.png'));
  await toWebp(browser, picture, 'web.webp', 0.9);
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

const SCREEN = new URL('../examples/demo/index.html', import.meta.url).href;
const SCREEN_SIZE = { width: 880, height: 452 };
/** What can be pointed at there, as it would be written in a config. */
const THINGS: At[] = [
  'h1',
  { id: 'search' },
  { id: 'new-location' },
  ...['Name', 'City', 'Contact', 'Status'].map((text) => ({ text })),
  ...['Riverside Library', 'Riverside', 'Front desk'].map((text) => ({ text })),
  ...['North Station Kiosk', 'Northgate', 'Kiosk staff'].map((text) => ({ text })),
  ...['Harbor Community Center', 'Port Harbor', 'Reception', 'Paused'].map((text) => ({ text })),
  ...['Hillside Market', 'Hillside', 'Store manager'].map((text) => ({ text })),
  ...[1, 2, 4].map((row) => `#rows tr:nth-child(${row}) .pill`),
];

/** The one to point at things on: the page places the notes itself, with the code in src/place. */
async function recordScreen() {
  const [address] = addressesOf({ url: SCREEN }, SCREEN_SIZE);
  if (address === undefined) throw new Error('there is no address');
  const device = await WebDevice.start(browser, address, { context: { deviceScaleFactor: 2 } });
  await device.open('');
  const { boxes, image } = await device.capture(['main', ...THINGS]);
  await device.close();
  const [view, ...found] = boxes;
  if (view === undefined) throw new Error('there is no main');
  const [layout] = layoutsFor([view], true);
  const scale = layout?.scales[0] ?? 1;
  const width = Math.round(view.width * scale);
  const height = Math.round(view.height * scale);
  const pixels = decodePng(image);
  const density = pixels.width / SCREEN_SIZE.width;
  const shown = cut(pixels, {
    x: view.x * density,
    y: view.y * density,
    width: view.width * density,
    height: view.height * density,
  });
  const page = await browser.newPage({ viewport: SCREEN_SIZE, deviceScaleFactor: 2 });
  await page.goto(SCREEN);
  await toWebp(browser, await page.screenshot({ clip: view }), 'screen.webp', 0.92);
  await page.close();
  return {
    width,
    height,
    noteWidth: layout?.noteWidth,
    // At the size it is drawn, which is what the tool looks at.
    pixels: await toPng(shrink(shown, width, height)),
    things: found.map((box, i) => ({
      at: THINGS[i],
      box: {
        x: (box.x - view.x) * scale,
        y: (box.y - view.y) * scale,
        width: box.width * scale,
        height: box.height * scale,
      },
    })),
  };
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
const chat = await readFile(here('../examples/compare/chat.html'), 'utf8');
const [recorded, screen] = await Promise.all([recordRun(chat), recordScreen(), copyPictures()]);
// On its own: how smooth it is depends on nothing else running.
if (process.argv.includes('--video')) await film();
await browser.close();
await rm(baseDir, { recursive: true });

const source = await readFile(here('./annotate.config.ts'), 'utf8');
await writeFile(
  here('./recorded.json'),
  JSON.stringify({
    config: source.replace('../src/index.js', 'annotated-screenshots').trimEnd(),
    ...recorded,
    screen,
  }),
);
