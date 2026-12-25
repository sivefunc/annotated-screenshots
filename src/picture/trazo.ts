/**
 * A screen of a finished Trazo run: its image, and the list of what was on it.
 * It is read from Trazo's folder, so nothing has to run again.
 */
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { Element } from './elements.js';
import type { TrazoScreen } from './types.js';

/** How Trazo writes an element. */
type Node = {
  id?: string;
  text?: string;
  bounds?: [x: number, y: number, width: number, height: number];
  children?: Node[];
};

function elementOf({ id, text, bounds, children = [] }: Node): Element {
  const element: Element = { children: children.map(elementOf) };
  if (id !== undefined) element.id = id;
  if (text !== undefined) element.text = text;
  if (bounds !== undefined) {
    const [x, y, width, height] = bounds;
    element.box = { x, y, width, height };
  }
  return element;
}

type Row = { image: string; tree: string | null };

async function findStep(store: string, wanted: TrazoScreen): Promise<Row> {
  const file = join(store, 'store.sqlite');
  if (!existsSync(file)) throw new Error(`there is no Trazo run in ${store}`);
  const { DatabaseSync } = await import('node:sqlite').catch(() => {
    throw new Error('reading a Trazo run needs Node 22.13 or newer');
  });
  const database = new DatabaseSync(file, { readOnly: true });
  try {
    const row = database
      .prepare(
        `SELECT steps.image, steps.tree FROM steps
         JOIN flow_runs ON flow_runs.id = steps.flow_run
         JOIN runs ON runs.id = flow_runs.run
         WHERE steps.screen = :screen AND steps.image IS NOT NULL AND steps.result = 'ok'
           AND (:run IS NULL OR runs.id = :run)
           AND (:platform IS NULL OR steps.platform = :platform)
         ORDER BY runs.started DESC, steps.idx DESC LIMIT 1`,
      )
      .get({
        screen: wanted.screen,
        run: wanted.run ?? null,
        platform: wanted.platform ?? null,
      });
    if (row === undefined) {
      const where = [wanted.run, wanted.platform].filter((part) => part !== undefined);
      const inRun = where.length > 0 ? ` in ${where.join(', ')}` : '';
      throw new Error(`Trazo has no screen "${wanted.screen}"${inRun}, in ${store}`);
    }
    return row as Row;
  } finally {
    database.close();
  }
}

export async function readTrazo(
  store: string,
  wanted: TrazoScreen,
): Promise<{ image: Buffer; elements?: Element }> {
  const { image, tree } = await findStep(store, wanted);
  const fileOf = (hash: string, extension: string): string =>
    join(store, 'objects', hash.slice(0, 2), `${hash.slice(2)}.${extension}`);
  const webp = fileOf(image, 'webp');
  const bytes = await readFile(existsSync(webp) ? webp : fileOf(image, 'png'));
  if (tree === null) return { image: bytes };
  const root = JSON.parse(await readFile(fileOf(tree, 'json'), 'utf8')) as Node;
  return { image: bytes, elements: elementOf(root) };
}
