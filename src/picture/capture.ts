/**
 * Takes the screens a picture is made of: one for each version of the app, with
 * the same steps at the same time, so that nothing but the change is different.
 */
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { type Device, keyOf, listOf } from './device.js';
import type { At, Capture, Note, Picture, Version } from './types.js';

/** The notes of one side: those of its version, or `notes` when there is only one. */
export function notesOf(picture: Picture, version: Version | undefined): Note[] {
  return (version === undefined ? picture.notes : picture[version]) ?? [];
}

/** Everything that has to be found on one side: what its notes point at, what the other side borrows, and the crop. */
function thingsOf(picture: Picture, version: Version | undefined): At[] {
  const own = notesOf(picture, version).filter((note) => note.boxFrom === undefined);
  const lent = [...(picture.before ?? []), ...(picture.after ?? [])].filter(
    (note) => version !== undefined && note.boxFrom === version,
  );
  const crop = picture.crop === undefined ? [] : listOf(picture.crop);
  const things = [...[...own, ...lent].flatMap((note) => listOf(note.at)), ...crop];
  return [...new Map(things.map((at) => [keyOf(at), at])).values()];
}

/** Fails early on what would only be noticed once everything has been captured. */
export function checkNotes(picture: Picture, versions: (Version | undefined)[]): void {
  const compares = versions.some((version) => version !== undefined);
  if (compares && picture.notes !== undefined) {
    throw new Error(
      `${picture.name}: it has two versions, so its notes go in \`before\` and \`after\`, not in \`notes\``,
    );
  }
  if (!compares && (picture.before !== undefined || picture.after !== undefined)) {
    throw new Error(
      `${picture.name}: it has notes for \`before\` and \`after\`, but there is only one version`,
    );
  }
  if (versions.every((version) => notesOf(picture, version).length === 0)) {
    throw new Error(`${picture.name}: a picture needs at least one note`);
  }
}

export const captureName = (name: string, target: string, version: Version | undefined): string =>
  [name, target, version].filter((part) => part !== undefined).join('.');

export async function captureDevices(
  devices: Device[],
  picture: Picture,
  target: string,
  rawDir: string,
): Promise<Capture[]> {
  const all = <T>(run: (device: Device) => Promise<T>): Promise<T[]> =>
    Promise.all(devices.map(run));
  await all((device) => device.open(picture.open ?? ''));
  // One step on both sides, then the next: a slow side never gets left behind.
  for (const step of picture.steps ?? []) await all((device) => device.run(step));
  return all(async (device) => {
    const things = thingsOf(picture, device.version);
    const { boxes, image } = await device.capture(things);
    const capture: Capture = {
      name: picture.name,
      target,
      ...(device.version === undefined ? {} : { version: device.version }),
      taken: new Date().toISOString(),
      size: device.size,
      boxes: Object.fromEntries(
        things.flatMap((at, i) => {
          const box = boxes[i];
          return box === undefined ? [] : [[keyOf(at), box]];
        }),
      ),
    };
    const file = resolve(rawDir, captureName(picture.name, target, device.version));
    await writeFile(`${file}.png`, image);
    await writeFile(`${file}.json`, `${JSON.stringify(capture, null, 2)}\n`);
    return capture;
  });
}
