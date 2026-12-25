import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { type Config, defineConfig } from '../../src/index.js';
import { readCapture, startApp, takeOn } from './app.js';

let app: { url: string; close: () => void };
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());
const take = takeOn(() => app);
const save = { at: { id: 'save' }, note: 'Saves it.' };

describe('one version', () => {
  const web = (): Partial<Config> => ({
    targets: { web: { url: `${app.url}/before/`, viewport: { width: 700, height: 500 } } },
  });

  it('has its notes in `notes`, and goes around the button a text is in', async () => {
    const { dir, problems } = await take(
      {
        notes: [
          { at: { text: 'Save location' }, note: 'The button.' },
          { at: { text: 'Any name will do', tight: true }, note: 'The hint.' },
        ],
      },
      web(),
    );
    expect(problems).toEqual([]);
    const { boxes } = readCapture(dir, 'form.web');
    const button = boxes['{"text":"Save location"}'];
    // The padding of the button is 10 px above and below its text.
    expect(button?.height).toBeGreaterThan(35);
    const hint = boxes['{"text":"Any name will do","tight":true}'];
    expect(hint?.width).toBeLessThan(200);
  });

  it.each([
    [{ at: { text: 'Twice' }, note: '' }, /"Twice" is on the screen 2 times, at \[.+\] and \[.+\]/],
    [{ at: { text: 'Third' }, note: '' }, /"Third" is not on the screen. On it now: "Location"/],
    [{ at: { text: 'Nowhere' }, note: '' }, /"Nowhere" is not on the screen/],
  ])('refuses to point at %j', async (note, message) => {
    await expect(take({ notes: [note] }, web())).rejects.toThrow(message);
  });

  it('takes what can be seen before something hidden with that exact text', async () => {
    const { dir } = await take(
      {
        steps: [{ click: { text: 'New one' } }],
        notes: [{ at: { text: 'New one' }, note: 'The button, and not the hidden title.' }],
      },
      web(),
    );
    expect(readCapture(dir, 'form.web').boxes['{"text":"New one"}']?.height).toBeGreaterThan(30);
  });

  it('refuses to point at what a dialog covers', async () => {
    await expect(take({ steps: [{ click: { id: 'ask' } }], notes: [save] }, web())).rejects.toThrow(
      /something is on top of the id "save"/,
    );
  });

  it('says what a step was waiting for, and where', async () => {
    const steps = [{ waitFor: '#never' }];
    const slow = take({ steps, notes: [save] }, { ...web(), timeout: 300 });
    await expect(slow).rejects.toThrow(/web: before going on, "#never" never showed up/);
  });
});

describe('what the config says', () => {
  it('fails before opening anything when a server is not up', async () => {
    const targets = { web: { before: 'http://127.0.0.1:9/', after: `${app.url}/after/` } };
    await expect(take({ before: [save] }, { targets })).rejects.toThrow(
      /web before: nothing answers at http:\/\/127.0.0.1:9\/. Start it first/,
    );
  });

  it.each([
    [{ notes: [save] }, /its notes go in `before` and `after`/],
    [{ before: [] }, /at least one note/],
    [{ on: [], before: [save] }, /it needs an `image`, or `targets`/],
  ])('refuses %j', async (picture, message) => {
    await expect(take(picture)).rejects.toThrow(message);
  });

  it('takes sheets and pictures in the same file', () => {
    const config = defineConfig({
      baseUrl: app.url,
      outDir: 'out',
      targets: { web: app.url },
      shots: [
        { name: 'sheet', url: '/', callouts: [{ selector: 'h1', text: 'The title.' }] },
        { name: 'picture', notes: [save] },
      ],
    });
    expect(config.shots).toHaveLength(2);
  });
});
