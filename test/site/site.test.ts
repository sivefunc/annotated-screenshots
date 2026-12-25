import { readFile } from 'node:fs/promises';

import { type Browser, chromium, type Page } from 'playwright';
import { afterAll, beforeAll, expect, test } from 'vitest';

const site = new URL('../../site/', import.meta.url);
const read = (path: string): Promise<string> => readFile(new URL(path, site), 'utf8');

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(() => browser.close());

/** The page with less motion: it doesn't play by itself. */
async function openSite(width: number): Promise<{ page: Page; errors: string[] }> {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(new URL('public/index.html', site).href);
  await page.locator('.say h2', { hasText: 'That is the picture' }).waitFor();
  return { page, errors };
}

test('the file on the page is the one that ran', async () => {
  const config = await read('annotate.config.ts');
  const { page } = await openSite(1280);
  const shown = await page.locator('.code > div').allTextContents();
  const lines = config.replace('../src/index.js', 'annotated-screenshots').trimEnd().split('\n');
  expect(shown.map((line) => line.trimEnd())).toEqual(lines);
});

test('every step shows what its lines did', async () => {
  const { page, errors } = await openSite(1280);
  const scrolled = (): Promise<number[]> =>
    page
      .locator('#stage iframe')
      .evaluateAll((frames) =>
        frames.map(
          (frame) =>
            (frame as HTMLIFrameElement).contentDocument?.getElementById('messages')?.scrollTop ??
            -1,
        ),
      );
  const steps = page.locator('.bars button');
  const notes = page.locator('#stage .note.drawn');

  await steps.nth(3).click();
  const [before = 0, after = 0] = await scrolled();
  expect(before).toBeGreaterThan(0);
  expect(after).toBe(before);
  expect(await notes.count()).toBe(0);

  await steps.nth(4).click();
  const moved = await scrolled();
  expect(moved[0]).toBe(before);
  expect(moved[1]).toBeLessThan(before - 500);

  await steps.nth(5).click();
  expect(await notes.allTextContents()).toEqual(['Three drags. The list did not move.1']);
  await steps.nth(6).click();
  expect(await notes.count()).toBe(2);
  expect(errors).toEqual([]);
});

test.each([400, 720, 1280])('nothing is wider than a screen of %i px', async (width) => {
  const { page, errors } = await openSite(width);
  const extra = await page.evaluate('document.documentElement.scrollWidth - innerWidth');
  expect(extra).toBe(0);
  expect(errors).toEqual([]);
});
