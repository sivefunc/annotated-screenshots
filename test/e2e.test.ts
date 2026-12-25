import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import demo from '../examples/demo/annotate.config.js';
import { defineConfig, run, type ShotResult } from '../src/index.js';

/** Width and height from a PNG's header. */
function pngSize(file: string): { width: number; height: number } {
  const bytes = readFileSync(file);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

describe('end to end', () => {
  it('captures the demo and writes one sheet per shot', async () => {
    const out = mkdtempSync(join(tmpdir(), 'annotated-screenshots-'));
    const sheets = await run(
      { ...demo, outDir: out },
      { baseDir: fileURLToPath(new URL('../examples/demo/', import.meta.url)) },
    );
    expect(sheets).toHaveLength(3);
    for (const sheet of sheets) expect(pngSize(sheet).width).toBe(2400);

    const form = JSON.parse(
      readFileSync(join(out, 'raw', 'new-location-form.json'), 'utf8'),
    ) as ShotResult;
    expect(form.path).toBe('/locations');
    expect(form.callouts).toHaveLength(4);
    for (const { box } of form.callouts) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(form.crop.width + 1);
    }
  });

  it('gets to the cells of a table without going over the text around them', async () => {
    const out = mkdtempSync(join(tmpdir(), 'annotated-screenshots-'));
    const problems: string[] = [];
    const shot = {
      name: 'table',
      url: 'index.html',
      include: ['table'],
      callouts: [
        { selector: 'td:has-text("Northgate")', text: 'The city.' },
        { selector: 'td:has-text("Reception")', text: 'Who to ask for.' },
        { selector: 'text=Paused', text: 'Customers do not see it.' },
      ],
    };
    await run(
      { ...demo, outDir: out, shots: [shot] },
      { onProblem: (_, p) => problems.push(p.message) },
    );
    expect(problems).toEqual([]);
  });

  it('redraws the sheets with the current legend texts without opening the app', async () => {
    const out = mkdtempSync(join(tmpdir(), 'annotated-screenshots-'));
    const baseDir = fileURLToPath(new URL('../examples/demo/', import.meta.url));
    await run({ ...demo, outDir: out }, { baseDir, only: ['new-location-button'] });
    const edited = {
      ...demo,
      outDir: out,
      shots: demo.shots.map((s) =>
        s.name === 'new-location-button' ? { ...s, url: 'nothing-here.html' } : s,
      ),
    };
    // The URL now points at nothing: this only works if the app is not opened again.
    const sheets = await run(edited, { baseDir, only: ['new-location-button'], sheetsOnly: true });
    expect(sheets).toHaveLength(1);
  });

  it('logs in with a prepare session before loading the page', async () => {
    const out = mkdtempSync(join(tmpdir(), 'annotated-screenshots-'));
    const config = defineConfig({
      baseUrl: new URL('./fixtures/', import.meta.url).href,
      outDir: out,
      sessions: {
        ada: {
          prepare: async (context) => {
            await context.addInitScript(() => localStorage.setItem('user', 'Ada'));
          },
        },
      },
      shots: [
        {
          name: 'signed-in',
          url: 'session.html',
          session: 'ada',
          waitFor: 'text=Signed in as Ada',
          callouts: [{ selector: '#who', text: 'Who is signed in.' }],
        },
      ],
    });
    const sheets = await run(config);
    expect(sheets).toHaveLength(1);
  });
});
