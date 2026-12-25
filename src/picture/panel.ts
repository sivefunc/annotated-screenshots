/** From a screen and what the config says about it to what gets drawn. */
import type { Box } from '../layout.js';
import type { Config } from '../types.js';
import { notesOf } from './capture.js';
import { listOf } from './device.js';
import type { Panel } from './draw.js';
import type { Screen } from './saved.js';
import type { Note, Picture, Version } from './types.js';

const PADDING = 16;

/** The smallest box around some others. */
function around(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  return { x, y, width: right - x, height: bottom - y };
}

function grow(box: Box, pad: Note['pad']): Box {
  if (pad === undefined) return box;
  const {
    top = 0,
    right = 0,
    bottom = 0,
    left = 0,
  } = typeof pad === 'number' ? { top: pad, right: pad, bottom: pad, left: pad } : pad;
  return {
    x: box.x - left,
    y: box.y - top,
    width: box.width + left + right,
    height: box.height + top + bottom,
  };
}

/** The part of the screen that is shown. */
function viewOf(picture: Picture, screen: Screen): Box {
  const { width, height } = screen.size;
  if (picture.crop === undefined) return { x: 0, y: 0, width, height };
  const crop = around(listOf(picture.crop).map(screen.find));
  const wanted = grow(crop, picture.padding ?? PADDING);
  const x = Math.max(0, wanted.x);
  const y = Math.max(0, wanted.y);
  return {
    x,
    y,
    width: Math.min(width, wanted.x + wanted.width) - x,
    height: Math.min(height, wanted.y + wanted.height) - y,
  };
}

export function panelOf(
  config: Config,
  picture: Picture,
  screen: Screen,
  screens: Screen[],
): Panel {
  const { version, image, pixels, size } = screen;
  const titles: Record<Version, string> = {
    before: config.labels?.before ?? 'Before',
    after: config.labels?.after ?? 'After',
  };
  return {
    ...(version === undefined ? {} : { title: titles[version] }),
    palette: version ?? 'plain',
    source: `data:image/png;base64,${image.toString('base64')}`,
    pixels,
    size,
    view: viewOf(picture, screen),
    notes: notesOf(picture, version).map((note) => {
      const from = note.boxFrom ?? version;
      const other = screens.find((one) => one.version === from) ?? screen;
      return { box: grow(around(listOf(note.at).map(other.find)), note.pad), text: note.note };
    }),
  };
}
