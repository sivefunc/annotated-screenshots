/** `bun run demo:compare`: starts the page and takes its picture. */
import { fileURLToPath } from 'node:url';

import { run } from '../../src/index.js';
import { serve } from './serve.js';

const { url, close } = await serve();
process.env['APP'] = url;
const { default: config } = await import('./annotate.config.js');
await run(config, { baseDir: fileURLToPath(new URL('./', import.meta.url)), log: console.log });
close();
