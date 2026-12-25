import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { launchBrowser } from '../../src/capture.js';
import { type Picture, run } from '../../src/index.js';
import { toPng } from '../place/png.js';
import { card, paper, word } from '../place/scene.js';
import { newDir, startApp } from './app.js';

/** A screen with a button on it. */
function form(label = 60): Buffer {
  const image = paper(400, 300);
  card(image, { x: 250, y: 200, width: 100, height: 40 });
  word(image, 270, 215, label);
  return toPng(image);
}
const button = { box: [250, 200, 100, 40] } as const;

async function draw(
  dir: string,
  picture: Omit<Picture, 'name'>,
): Promise<{ files: string[]; problems: string[] }> {
  const problems: string[] = [];
  const files = await run(
    { outDir: 'out', shots: [{ name: 'form', ...picture }] },
    { baseDir: dir, onProblem: (_, problem) => problems.push(problem.message) },
  );
  return { files, problems };
}

describe('images you already have', () => {
  it('draws two of them as before and after, without `targets`', async () => {
    const dir = newDir();
    writeFileSync(join(dir, 'old.png'), form());
    writeFileSync(join(dir, 'new.png'), form(30));
    const { files, problems } = await draw(dir, {
      image: { before: 'old.png', after: 'new.png' },
      before: [{ at: button, note: 'It saved with **no name.**' }],
      after: [{ at: button, note: 'It waits for a name.' }],
    });
    expect(files).toEqual([join(dir, 'out', 'form.png')]);
    expect(problems).toEqual([]);
  });

  it('reads other formats too', async () => {
    const dir = newDir();
    const browser = await launchBrowser({ outDir: '', shots: [] });
    const page = await browser.newPage();
    const webp = await page.evaluate(async (base64) => {
      const image = new Image();
      image.src = `data:image/png;base64,${base64}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      canvas.getContext('2d')?.drawImage(image, 0, 0);
      return canvas.toDataURL('image/webp').split(',')[1] ?? '';
    }, form().toString('base64'));
    await browser.close();
    writeFileSync(join(dir, 'old.webp'), Buffer.from(webp, 'base64'));
    const notes = [{ at: button, note: 'The button.' }];
    const { files } = await draw(dir, { image: 'old.webp', notes });
    expect(files).toHaveLength(1);
    writeFileSync(join(dir, 'old.webp'), 'not an image');
    await expect(draw(dir, { image: 'old.webp', notes })).rejects.toThrow(
      /form: old.webp is not an image that can be read/,
    );
  });

  it('says what an image cannot know, and which file is missing', async () => {
    const dir = newDir();
    writeFileSync(join(dir, 'old.png'), form());
    const byText = [{ at: { text: 'Save' }, note: '' }];
    await expect(draw(dir, { image: 'old.png', notes: byText })).rejects.toThrow(
      /form: an image doesn't say where the text "Save" is|old.png: an image doesn't say/,
    );
    await expect(draw(dir, { image: 'gone.png', notes: byText })).rejects.toThrow(
      /there is no image at .*gone.png/,
    );
    const outside = [{ at: { box: [900, 0, 10, 10] } as const, note: '' }];
    await expect(draw(dir, { image: 'old.png', notes: outside })).rejects.toThrow(
      /points outside the image/,
    );
  });
});

describe('a finished Trazo run', () => {
  /** What Trazo leaves on disk, with an iPhone's three px per point. */
  async function store(dir: string): Promise<void> {
    const { DatabaseSync } = await import('node:sqlite');
    const folder = join(dir, '.trazo');
    const put = (hash: string, name: string, content: Buffer | string): void => {
      mkdirSync(join(folder, 'objects', hash.slice(0, 2)), { recursive: true });
      writeFileSync(join(folder, 'objects', hash.slice(0, 2), name), content);
    };
    const image = paper(390, 600);
    card(image, { x: 60, y: 300, width: 270, height: 90 });
    word(image, 150, 340, 80);
    put('aa11', '11.png', toPng(image));
    const save = { role: 'button', id: 'save', text: 'Save', bounds: [20, 100, 90, 30] };
    put('bb22', '22.json', JSON.stringify({ bounds: [0, 0, 130, 200], children: [save] }));
    const database = new DatabaseSync(join(folder, 'store.sqlite'));
    database.exec(`
      CREATE TABLE runs (id TEXT, started TEXT);
      CREATE TABLE flow_runs (id INTEGER, run TEXT);
      CREATE TABLE steps (flow_run INTEGER, idx INTEGER, platform TEXT, screen TEXT, image TEXT, tree TEXT, result TEXT);
      INSERT INTO runs VALUES ('one', '2026-01-01'), ('two', '2026-01-02');
      INSERT INTO flow_runs VALUES (1, 'one'), (2, 'two');
      INSERT INTO steps VALUES (1, 0, 'ios', 'form', 'aa11', 'bb22', 'ok'), (2, 0, 'ios', 'form', NULL, NULL, 'failed');
    `);
    database.close();
  }

  it('knows where things are, by id or by text', async () => {
    const dir = newDir();
    await store(dir);
    const { problems } = await draw(dir, {
      image: { trazo: '.trazo', screen: 'form' },
      notes: [{ at: { text: 'Save' }, note: 'Saves it.' }],
    });
    expect(problems).toEqual([]);
  });

  it('says which screen or run is not there', async () => {
    const dir = newDir();
    await store(dir);
    const notes = [{ at: { id: 'save' }, note: '' }];
    const other = { trazo: '.trazo', screen: 'form', run: 'two' };
    await expect(draw(dir, { image: other, notes })).rejects.toThrow(
      /Trazo has no screen "form" in two/,
    );
    await expect(draw(dir, { image: { ...other, trazo: 'no' }, notes })).rejects.toThrow(
      /there is no Trazo run in/,
    );
  });
});

describe('one side at a time', () => {
  let app: { url: string; close: () => void };
  beforeAll(async () => {
    app = await startApp();
  });
  afterAll(() => app.close());

  it('waits for the other side, and draws both when it has them', async () => {
    const dir = newDir();
    const lines: string[] = [];
    const down = 'http://127.0.0.1:9/';
    const take = async (side: 'before' | 'after', web: { before: string; after: string }) =>
      run(
        {
          outDir: 'out',
          targets: { web: { ...web, viewport: { width: 800, height: 600 } } },
          shots: [
            {
              name: 'form',
              before: [{ at: { id: 'hint' }, note: 'Nothing about the name.' }],
              after: [{ at: { id: 'hint' }, note: 'The name is needed.' }],
            },
          ],
        },
        { baseDir: dir, side, log: (line) => lines.push(line) },
      );
    // The other version is not running, and that is fine.
    expect(await take('before', { before: `${app.url}/before/`, after: down })).toEqual([]);
    expect(lines).toEqual(['form: now change the version and run it with --side after']);
    const files = await take('after', { before: down, after: `${app.url}/after/` });
    expect(files).toEqual([join(dir, 'out', 'form.web.png')]);
    expect(lines).toContainEqual(expect.stringMatching(/^form.web.before is from 20/));

    // What was captured can be used later as an image, with the boxes it has beside it.
    const reused = await draw(dir, {
      image: 'out/raw/form.web.after.png',
      notes: [{ at: { id: 'hint' }, note: 'Still knows where it is.' }],
    });
    expect(readFileSync(reused.files[0] ?? '').length).toBeGreaterThan(1000);
  });
});
