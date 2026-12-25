import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { beforeAll, describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const FIXTURES = new URL('./fixtures/', import.meta.url).href;

/**
 * A project that installed the package: its own package.json, the package in
 * node_modules, and a config that imports it by name. The other tests import
 * the source by path, so they cannot see a broken `exports`.
 */
function project(type: 'module' | 'commonjs'): string {
  const dir = mkdtempSync(join(tmpdir(), `annotated-screenshots-${type}-`));
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify({ name: 'someone-elses-app', private: true, type }),
  );
  mkdirSync(join(dir, 'node_modules'));
  symlinkSync(ROOT, join(dir, 'node_modules', 'annotated-screenshots'), 'dir');
  writeFileSync(
    join(dir, 'annotate.config.ts'),
    `import { defineConfig } from 'annotated-screenshots';

export default defineConfig({
  baseUrl: ${JSON.stringify(FIXTURES)},
  outDir: 'screenshots',
  shots: [{ name: 'page', url: 'session.html', callouts: [{ selector: '#who', text: 'Who is signed in.' }] }],
});
`,
  );
  return dir;
}

describe('installed in another project', () => {
  beforeAll(() => {
    execFileSync(join(ROOT, 'node_modules', '.bin', 'tsc'), ['-p', 'tsconfig.build.json'], {
      cwd: ROOT,
    });
  });

  // `npm init` writes "type": "commonjs": there tsx turns the config's import
  // into a require, which an `exports` with only an "import" condition refuses.
  it.each(['commonjs', 'module'] as const)(
    'runs a config that imports the package in a %s project',
    async (type) => {
      const dir = project(type);
      await promisify(execFile)(
        process.execPath,
        [join(ROOT, 'dist', 'cli.js'), 'annotate.config.ts'],
        { cwd: dir },
      );
      expect(readdirSync(join(dir, 'screenshots'))).toContain('page.png');
    },
  );
});
