/** A small app to capture, with two versions: /before/ and /after/. */
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { type Config, type Picture, run } from '../../src/index.js';
import type { Capture } from '../../src/picture/types.js';

const form = (version: string): string => `<!doctype html><meta charset="utf-8">
<style>
  body { margin: 0; font: 16px sans-serif; }
  main { padding: 40px; }
  button { padding: 10px 16px; border: 1px solid #1d4ed8; background: #1d4ed8; color: #fff; }
  button { margin-right: 20px; }
  .list { margin-top: 30px; height: 60px; overflow: auto; border: 1px solid #ccc; }
  .list p { margin: 0; height: 40px; }
  dialog { padding: 30px; border: 1px solid #ccc; }
</style>
<main>
  <h1>Location</h1>
  <p>Signed in as <b id="who"></b></p>
  <label>Name <input id="name" placeholder="Riverside Library"></label>
  <p data-testid="hint">${version === 'after' ? '<span id="required">The name is required</span>' : 'Any name will do'}</p>
  <button data-testid="save">Save location</button>
  <button data-testid="ask">Delete</button>
  <div class="list"><p>First</p><p>Second</p><p>Third</p></div>
  <p>Twice</p><p>Twice</p>
  <p id="typed"></p>
</main>
<dialog>Are you sure?</dialog>
<h2 hidden>New one</h2><button data-testid="new">+ New one</button>
<script>
  document.getElementById('who').textContent = localStorage.getItem('user') ?? 'nobody';
  document.getElementById('name').oninput = (event) => {
    document.getElementById('typed').textContent = 'Typed: ' + event.target.value;
  };
  document.querySelector('[data-testid=ask]').onclick = () => document.querySelector('dialog').showModal();
</script>`;

export async function startApp(): Promise<{ url: string; close: () => void }> {
  const server = createServer((request, response) => {
    const version = /^\/(\w+)\//.exec(request.url ?? '')?.[1] ?? '';
    response.setHeader('content-type', 'text/html; charset=utf-8');
    response.end(form(version));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, close: () => server.close() };
}

/** Runs one picture on it, on both versions unless the config says something else. */
export function takeOn(
  app: () => { url: string },
): (
  picture: Omit<Picture, 'name'>,
  config?: Partial<Config>,
) => Promise<{ dir: string; files: string[]; problems: string[] }> {
  return async (picture, config = {}) => {
    const dir = newDir();
    const problems: string[] = [];
    const web = {
      before: `${app().url}/before/`,
      after: `${app().url}/after/`,
      viewport: { width: 800, height: 600 },
    };
    const files = await run(
      { targets: { web }, ...config, outDir: dir, shots: [{ name: 'form', ...picture }] },
      { onProblem: (_, problem) => problems.push(problem.message) },
    );
    return { dir, files, problems };
  };
}

export const newDir = (): string => mkdtempSync(join(tmpdir(), 'annotated-screenshots-'));

export const readCapture = (dir: string, name: string): Capture =>
  JSON.parse(readFileSync(join(dir, 'raw', `${name}.json`), 'utf8')) as Capture;
