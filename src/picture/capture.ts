/**
 * Takes the screens a picture is made of: one for each version of the app, with
 * the same steps at the same time, so that nothing but the change is different.
 */
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { type Device, keyOf, listOf } from './device.js';
import type { Recording } from './recording.js';
import type { Action, At, Capture, Note, Picture, Version } from './types.js';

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

/** A drag repeated three times is three steps, so that both sides start each one together. */
function stepsOf(picture: Picture): Action[] {
  return (picture.steps ?? []).flatMap((step): Action[] => {
    if (!('drag' in step)) return [step];
    const { times = 1, ...drag } = step.drag;
    return Array.from({ length: times }, (_, i) => {
      const isLast = i === times - 1;
      return isLast && step.waitFor !== undefined ? { drag, waitFor: step.waitFor } : { drag };
    });
  });
}

/** Runs the steps on every device: one on all of them, and then the next. A slow side never gets left behind. */
async function runSteps(devices: Device[], picture: Picture): Promise<Recording[]> {
  const steps = stepsOf(picture);
  // Waiting for the screen is not part of what there is to see.
  const start = steps.findIndex((step) => !('waitFor' in step) || Object.keys(step).length > 1);
  const isFilmed = picture.video !== undefined && picture.video !== false;
  if (isFilmed && start < 0) {
    throw new Error(`${picture.name}: a video needs a step that moves something`);
  }
  const times: Recording['steps'][] = devices.map(() => []);
  for (const [i, step] of steps.entries()) {
    if (isFilmed && i === start) await Promise.all(devices.map((device) => device.record()));
    await Promise.all(
      devices.map(async (device, side) => {
        const from = Date.now();
        await device.run(step);
        if (isFilmed && i >= start) times[side]?.push({ from, to: Date.now() });
      }),
    );
  }
  if (!isFilmed) return [];
  return Promise.all(
    devices.map(async (device, side) => {
      const recording = await device.stopRecording();
      const taken = times[side] ?? [];
      // What was still moving after the last step is part of it.
      const last = taken.at(-1);
      if (last !== undefined) last.to = Math.max(last.to, recording.frames.at(-1)?.time ?? 0);
      return { ...recording, steps: taken };
    }),
  );
}

export type Filmed = { version: Version | undefined; size: Device['size']; recording: Recording };

/** Leaves each screen in `raw/`, and gives back what was filmed. */
export async function captureDevices(
  devices: Device[],
  picture: Picture,
  target: string,
  rawDir: string,
): Promise<Filmed[]> {
  await Promise.all(devices.map((device) => device.open(picture.open ?? '')));
  const recordings = await runSteps(devices, picture);
  await Promise.all(
    devices.map(async (device) => {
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
    }),
  );
  return recordings.map((recording, side) => ({
    version: devices[side]?.version,
    size: devices[side]?.size ?? { width: 0, height: 0 },
    recording,
  }));
}
