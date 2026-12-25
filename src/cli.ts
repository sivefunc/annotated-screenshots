#!/usr/bin/env node
/**
 * annotated-screenshots <config> [--only a,b] [--sheets-only] [--strict]
 */
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { register } from 'tsx/esm/api';

import { run } from './index.js';
import type { Config } from './types.js';

const USAGE = `Usage: annotated-screenshots <config> [--only name,name] [--sheets-only] [--strict]

  <config>        A .ts, .mts, .js or .mjs file whose default export is a config
                  (see defineConfig).
  --only          Only these shots, by name.
  --sheets-only   Do not open the app: redraw the sheets from the last capture,
                  with the legend texts as they are now in the config.
  --strict        Fail if something is still wrong in a picture, like a line that
                  covers text. Without it, it is only printed.`;

function isConfig(value: unknown): value is Config {
  if (typeof value !== 'object' || value === null) return false;
  return (
    'outDir' in value &&
    typeof value.outDir === 'string' &&
    'shots' in value &&
    Array.isArray(value.shots)
  );
}

function defaultOf(value: unknown): unknown {
  return typeof value === 'object' && value !== null && 'default' in value
    ? value.default
    : undefined;
}

/**
 * The config a module exports as default. In a "type": "commonjs" project the
 * config compiles to `exports.default = ...`, and importing that from ESM
 * nests it one level deeper: `{ default: { default: config } }`.
 */
function configOf(module: unknown): Config | undefined {
  const exported = defaultOf(module);
  if (isConfig(exported)) return exported;
  const nested = defaultOf(exported);
  return isConfig(nested) ? nested : undefined;
}

async function main(args: string[]): Promise<void> {
  if (args.includes('--help') || args.includes('-h')) {
    console.log(USAGE);
    return;
  }
  const file = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--only');
  if (file === undefined) throw new Error(USAGE);
  const path = resolve(file);
  if (!existsSync(path)) throw new Error(`there is no ${path}`);
  const onlyAt = args.indexOf('--only');
  const onlyValue = onlyAt >= 0 ? args[onlyAt + 1] : undefined;
  if (onlyAt >= 0 && onlyValue === undefined) throw new Error('--only needs a list of shot names');

  // tsx for the whole process, not tsImport: tsImport tags every module it
  // loads with ?namespace=..., and on Node 22 a CommonJS config that requires
  // this package (ESM) then looks for dist/index.js?namespace=... and fails.
  register();
  const config = configOf(await import(pathToFileURL(path).href));
  if (config === undefined)
    throw new Error(
      `${file} has to export a config as default (export default defineConfig({ ... }))`,
    );

  let problems = 0;
  const images = await run(config, {
    baseDir: dirname(path),
    log: (line) => console.log(line),
    sheetsOnly: args.includes('--sheets-only'),
    onProblem: () => problems++,
    ...(onlyValue === undefined
      ? {}
      : {
          only: onlyValue
            .split(',')
            .map((n) => n.trim())
            .filter((n) => n !== ''),
        }),
  });
  console.log(`${images.length} image(s) written`);
  if (problems > 0) {
    console.log(`${problems} problem(s) in the pictures, listed above`);
    if (args.includes('--strict')) process.exitCode = 1;
  }
}

main(process.argv.slice(2)).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
