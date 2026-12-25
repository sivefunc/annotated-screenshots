import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { serve } from '../../examples/compare/serve.js';
import { run } from '../../src/index.js';
import { newDir, readCapture, startApp, takeOn } from './app.js';

const widthOf = (file: string): number => readFileSync(file).readUInt32BE(16);

let app: { url: string; close: () => void };
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());
const take = takeOn(() => app);
const save = { at: { id: 'save' }, note: 'Saves it.' };

describe('before and after', () => {
  it('drags with a finger on both, and only the fixed one moves', async () => {
    const { url, close } = await serve();
    process.env['APP'] = url;
    const { default: config } = await import('../../examples/compare/annotate.config.js');
    // Its video is another test's.
    const example = {
      ...config,
      shots: config.shots.map((shot) => ({ ...shot, video: false })),
    };
    const dir = newDir();
    const baseDir = fileURLToPath(new URL('../../examples/compare/', import.meta.url));
    const problems: string[] = [];
    const files = await run(
      { ...example, outDir: dir },
      { baseDir, onProblem: (_, problem) => problems.push(problem.message) },
    );
    close();
    expect(problems).toEqual([]);
    expect(files.map((file) => file.slice(dir.length))).toEqual([
      '/finger-scroll.web.png',
      '/save-button.png',
    ]);
    // As wide as GitHub still shows with notes that can be read, at 2 px per point.
    expect(widthOf(files[0] ?? '')).toBe(980 * 2);
    // The last message is only on the screen where the finger does nothing.
    const before = readCapture(dir, 'finger-scroll.web.before').boxes;
    expect(Object.keys(before)).toEqual(['{"text":"See you at six!"}']);
    expect(before['{"text":"See you at six!"}']?.y).toBeGreaterThan(600);

    // A new text is drawn without the app, which is already closed.
    const [shot] = example.shots;
    const edited = {
      ...example,
      outDir: dir,
      shots: [
        {
          ...shot,
          name: 'finger-scroll',
          before: [{ at: { text: 'See you at six!' }, note: 'New.' }],
        },
      ],
    };
    const old = readFileSync(files[0] ?? '');
    await run(edited, { sheetsOnly: true });
    expect(readFileSync(files[0] ?? '').equals(old)).toBe(false);
  });

  it('puts wide screens one above the other, with the box borrowed from the other side', async () => {
    const { dir, files, problems } = await take({
      steps: [
        { fill: { text: 'Riverside Library' }, value: 'North', waitFor: { text: 'Typed: North' } },
      ],
      crop: ['h1', { id: 'hint' }],
      before: [{ at: { id: 'required' }, boxFrom: 'after', note: 'Nothing says it.' }],
      after: [{ at: { id: 'required' }, note: 'Now it says so.' }],
    });
    expect(problems).toEqual([]);
    expect(widthOf(files[0] ?? '')).toBeLessThanOrEqual(980 * 2);
    expect(readCapture(dir, 'form.web.before').boxes).not.toHaveProperty('{"id":"required"}');
    expect(readdirSync(join(dir, 'raw')).toSorted()).toEqual([
      'form.web.after.json',
      'form.web.after.png',
      'form.web.before.json',
      'form.web.before.png',
    ]);
  });

  it('says so when both sides are the same screen', async () => {
    const same = `${app.url}/before/`;
    const { problems } = await take(
      { before: [save], after: [save] },
      { targets: { web: { before: same, after: same } } },
    );
    expect(problems).toEqual([expect.stringContaining('are the same screen')]);
  });

  it('logs in on each version', async () => {
    const urls: (string | undefined)[] = [];
    const { dir } = await take(
      {
        session: 'ada',
        before: [{ at: { text: 'Ada' }, note: 'Signed in.' }],
        after: [{ at: { text: 'Ada' }, note: 'Signed in.' }],
      },
      {
        sessions: {
          ada: {
            login: async (page, { url }) => {
              urls.push(url);
              await page.goto(url ?? '');
              await page.evaluate("localStorage.setItem('user', 'Ada')");
            },
          },
        },
      },
    );
    expect(urls).toEqual([`${app.url}/before/`, `${app.url}/after/`]);
    expect(readCapture(dir, 'form.web.after').boxes).toHaveProperty('{"text":"Ada"}');
  });
});
