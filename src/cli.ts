#!/usr/bin/env node
/**
 * annotated-screenshots <config> [--only a,b] [--side before] [--sheets-only] [--strict]
 */
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { register } from 'tsx/esm/api';

import { run } from './index.js';
import type { TargetName } from './picture/types.js';
import type { Config } from './types.js';

const USAGE = `Usage: annotated-screenshots <config> [options]

  <config>        A .ts, .mts, .js or .mjs file whose default export is a config
                  (see defineConfig).
  --only a,b      Only these shots, by name.
  --side before   Capture only the app without the change, or with --side after only
                  the app with it. For when both can't run at once.
  --on iphone     Run the pictures only there: web, iphone or android.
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

const listOf = (names: string): string[] =>
  names
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '');

function targetOf(name: string): TargetName {
  if (name === 'web' || name === 'iphone' || name === 'android') return name;
  throw new Error('--on is `web`, `iphone` or `android`, or several with commas');
}

const readArguments = (args: string[]) =>
  parseArgs({
    args,
    allowPositionals: true,
    options: {
      only: { type: 'string' },
      side: { type: 'string' },
      on: { type: 'string' },
      'sheets-only': { type: 'boolean' },
      strict: { type: 'boolean' },
    },
  });

async function main(args: string[]): Promise<void> {
  if (args.includes('--help') || args.includes('-h')) {
    console.log(USAGE);
    return;
  }
  const { values, positionals } = readArguments(args);
  const [file] = positionals;
  if (file === undefined) throw new Error(USAGE);
  const path = resolve(file);
  if (!existsSync(path)) throw new Error(`there is no ${path}`);
  const { side } = values;
  if (side !== undefined && side !== 'before' && side !== 'after') {
    throw new Error('--side is `before` or `after`');
  }
  const on = values.on === undefined ? undefined : listOf(values.on).map(targetOf);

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
    sheetsOnly: values['sheets-only'] ?? false,
    onProblem: () => problems++,
    ...(side === undefined ? {} : { side }),
    ...(on === undefined ? {} : { on }),
    ...(values.only === undefined ? {} : { only: listOf(values.only) }),
  });
  console.log(`${images.length} image(s) written`);
  if (problems > 0) {
    console.log(`${problems} problem(s) in the pictures, listed above`);
    if (values.strict === true) process.exitCode = 1;
  }
}

main(process.argv.slice(2)).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
