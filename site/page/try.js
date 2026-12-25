/**
 * Pointing at things, with the code that places the notes of a real picture:
 * src/place, the same files that are in the package.
 */
import { padBoxes } from '../../src/place/boxes.ts';
import { place } from '../../src/place/index.ts';
import { costsOf, INK, inkMap, RULE } from '../../src/place/ink.ts';
import { candidateLines, segmentsOf } from '../../src/place/lines.ts';
import { describe } from '../../src/place/problems.ts';
import recorded from '../recorded.json';
import { $, $$, copies, make, narrow, onceSeen, svg, tabs } from './dom.js';
import { fitStage, pinFor } from './stage.js';

const { width, height, noteWidth, things, pixels: address } = recorded.screen;
/** As in src/picture: the space between the screen and its notes, and how wide a line is. */
const GUTTER = 44;
const STROKE = 2.5;
const MOST = 5;
/** How many of the lines it tried are shown. */
const SHOWN = 170;

const root = $('#try');
const lines = svg('svg', { class: 'drawn boxed', width, height, fill: 'none' });
const tries = svg('svg', { class: 'tries', width, height, fill: 'none' });
const ink = make('canvas', { width, height });
const seen = make('div', { className: 'seen' }, ink);
const targets = make('div', { className: 'targets' });
const beside = make('div', { className: 'notes right' });
beside.style.width = `${noteWidth}px`;
const cut = make(
  'div',
  { className: 'cut' },
  make('img', { src: 'pictures/screen.webp', alt: 'A list of locations, in a made-up app' }),
  seen,
);
const screen = make('div', { className: 'screen' }, cut, tries, lines, targets);
screen.style.cssText = `width:${width}px;height:${height}px`;
const sheet = make(
  'div',
  { className: 'sheet' },
  make('div', { className: 'row' }, screen, beside),
);
fitStage($('.stage', root), sheet);

/** How a thing is written in the file. */
const written = (thing) =>
  typeof thing === 'string'
    ? `'${thing}'`
    : `{ ${Object.entries(thing)
        .map(([key, value]) => `${key}: '${value}'`)
        .join(', ')} }`;
const nameOf = (thing) => (typeof thing === 'string' ? thing : Object.values(thing)[0]);
const find = (name) => things.find(({ at }) => nameOf(at) === name);

let notes = [
  { thing: find('Northgate'), text: 'Customers see the **city** at checkout.' },
  { thing: find('Paused'), text: 'No orders come here.' },
];
let pixels;
let map;

/** A text with **bold**, as elements: it was written by whoever is looking. */
function rich(text) {
  return text
    .split(/\*\*(.+?)\*\*/)
    .map((part, i) => (i % 2 === 1 ? make('b', { textContent: part }) : part));
}

const parts = new Map();
/** What is drawn for a note, made once so that only a new one draws itself. */
function partsOf(note) {
  const known = parts.get(note);
  if (known !== undefined) return known;
  const box = svg('rect', { rx: 7, 'stroke-width': STROKE, pathLength: 1 });
  const line = svg('path', {
    class: 'route',
    'stroke-width': STROKE,
    'stroke-linejoin': 'round',
    pathLength: 1,
  });
  const dot = svg('circle', { r: 3.5 });
  const group = svg('g', {}, box, line, dot);
  const text = make('span');
  const badge = make('i');
  const label = make('div', { className: 'note drawn' }, text, badge);

  const input = make('input', {
    value: note.text,
    maxLength: 70,
    spellcheck: false,
    ariaLabel: `Note about ${nameOf(note.thing.at)}`,
  });
  input.addEventListener('input', () => {
    note.text = input.value;
    draw();
  });
  const remove = make('button', {
    type: 'button',
    textContent: 'Remove',
    ariaLabel: `Remove the note about ${nameOf(note.thing.at)}`,
  });
  remove.addEventListener('click', () => {
    notes = notes.filter((other) => other !== note);
    draw();
  });
  const number = make('i');
  const at = make('code');
  at.innerHTML = `<s>{</s> at<s>:</s> <q></q><s>,</s>`;
  $('q', at).textContent = written(note.thing.at);
  const entry = make(
    'li',
    {},
    number,
    make('div', {}, at, make('label', {}, make('code', { innerHTML: 'note<s>:</s>' }), input)),
    remove,
  );
  const made = { box, line, dot, group, text, badge, label, input, number, entry };
  parts.set(note, made);
  return made;
}

/** Every line the tool tries on the way out of each box, and whether it runs over text. */
function everyLine(boxes) {
  const costs = costsOf(map);
  const isInk = (x, y) => map.kind[Math.round(y) * width + Math.round(x)] === INK;
  const covers = ([a, b]) => {
    const length = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
    for (let i = 0; i < length; i++) {
      const part = i / length;
      if (isInk(a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part)) return true;
    }
    return false;
  };
  const padded = padBoxes(costsOf(map, 0.25), boxes);
  const tried = padded.flatMap((box, i) => {
    const all = [];
    // Every one of them ends with a level part, so that is where they can be seen.
    const listening = {
      ...costs,
      across: (y, from, to) => {
        const bottom = box.y + box.height;
        const points = [
          [from, y],
          [to, y],
        ];
        // The ones with a turn leave through the top or the bottom of the box.
        if (y < box.y) points.unshift([from, box.y]);
        if (y > bottom) points.unshift([from, bottom]);
        all.push(points);
        return costs.across(y, from, to);
      },
    };
    candidateLines(listening, padded, i, ['right']);
    return all;
  });
  const every = Math.max(1, Math.ceil(tried.length / SHOWN));
  return {
    count: tried.length,
    shown: tried
      .filter((_, i) => i % every === 0)
      .map((points) => ({ points, isOver: segmentsOf(points).some(covers) })),
  };
}

const say = $('.status', root);
let view = 0;

function draw() {
  if (map === undefined) return;
  const mine = notes.map(partsOf);
  notes.forEach((note, i) => mine[i].text.replaceChildren(...rich(note.text || '…')));
  beside.replaceChildren(...mine.map((part) => part.label));
  const boxes = notes.map((note) => note.thing.box);
  const start = performance.now();
  const placed = place(
    pixels,
    boxes.map((box, i) => ({ box, height: mine[i].label.offsetHeight || 24, side: 'right' })),
  );
  const ms = performance.now() - start;

  placed.notes.forEach((spot, i) => {
    const { box, line, dot, group, badge, label, number, entry } = mine[i];
    for (const name of ['x', 'y', 'width', 'height']) box.setAttribute(name, spot.box[name]);
    const path = [
      ...spot.points,
      [width + spot.turn, spot.points.at(-1)[1]],
      [width + spot.turn, spot.middle],
      [width + GUTTER - 1, spot.middle],
    ];
    line.setAttribute('d', `M${path.join('L')}`);
    dot.setAttribute('cx', spot.points[0][0]);
    dot.setAttribute('cy', spot.points[0][1]);
    dot.setAttribute('fill', spot.color);
    group.setAttribute('stroke', spot.color);
    dot.setAttribute('stroke', 'none');
    $('.pin', group)?.remove();
    group.append(pinFor(spot.box, spot.number, spot.color, width));
    badge.textContent = number.textContent = spot.number;
    for (const ball of [badge, number]) ball.style.setProperty('--b', spot.color);
    label.style.setProperty('--middle', `${spot.middle}px`);
    entry.style.setProperty('--c', spot.color);
  });
  for (const group of $$('g:not(.pin)', lines)) {
    if (!mine.some((part) => part.group === group)) group.remove();
  }
  for (const { group } of mine) if (group.parentNode !== lines) lines.append(group);
  const list = $('.writing ol', root);
  for (const entry of Array.from(list.children)) {
    if (!mine.some((part) => part.entry === entry)) entry.remove();
  }
  for (const { entry } of mine) if (entry.parentNode !== list) list.append(entry);
  for (const note of Array.from(parts.keys())) if (!notes.includes(note)) parts.delete(note);
  $$('button', targets).forEach((button, i) => {
    button.ariaPressed = String(notes.some((note) => note.thing === things[i]));
  });

  const { count, shown } = everyLine(boxes);
  tries.replaceChildren(
    ...shown.map(({ points, isOver }, i) => {
      const path = svg('path', {
        d: `M${points.join('L')}`,
        pathLength: 1,
        class: isOver ? 'over' : '',
      });
      path.style.setProperty('--i', i);
      return path;
    }),
  );
  const [problem] = placed.problems;
  root.classList.toggle('has-problem', problem !== undefined);
  const lineCount = `${count.toLocaleString('en')} lines tried in ${Math.max(1, Math.round(ms))} ms.`;
  say.textContent =
    notes.length === 0
      ? 'Click something on the screen to point at it.'
      : problem === undefined
        ? `${lineCount} ${['', 'The red ones run over text.', 'The red ones run over text.'][view] || 'No text covered, no lines crossed.'}`
        : `It tells you: ${describe(problem)}.`;
}

function toggle(thing) {
  root.classList.add('touched');
  const old = notes.find((note) => note.thing === thing);
  if (old !== undefined) notes = notes.filter((note) => note !== old);
  else if (notes.length === MOST) {
    say.textContent = `${MOST} notes are a lot for one picture. Remove one first.`;
    return;
  } else notes = [...notes, { thing, text: 'Say something about this.' }];
  draw();
  // A keyboard that comes up on a phone would cover the picture.
  if (old === undefined && matchMedia('(pointer: fine)').matches && !narrow.matches) {
    const { input } = partsOf(notes.at(-1));
    input.focus({ preventScroll: true });
    input.select();
  }
}

targets.append(
  ...things.map((thing) => {
    const { box } = thing;
    const button = make('button', { type: 'button', ariaLabel: `Point at ${nameOf(thing.at)}` });
    button.style.cssText = `left:${box.x - 5}px;top:${box.y - 5}px;width:${box.width + 10}px;height:${box.height + 10}px`;
    button.addEventListener('click', () => toggle(thing));
    if (nameOf(thing.at) === 'Store manager') button.classList.add('hint');
    return button;
  }),
);

tabs($('.views', root), (index) => {
  view = index;
  screen.classList.toggle('reading', index > 0);
  screen.classList.toggle('trying', index === 2);
  draw();
})(0);

copies($('.tab button', root), () =>
  [
    'notes: [',
    ...notes.map(
      ({ thing, text }) =>
        `  { at: ${written(thing.at)}, note: '${text.replace(/['\\]/g, '\\$&')}' },`,
    ),
    '],',
  ].join('\n'),
);

/** The tool looks at the picture at the size it is drawn: so does this. */
async function load() {
  const image = new Image();
  image.src = address;
  await image.decode();
  const canvas = make('canvas', { width, height });
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, width, height);
  pixels = { data: data.filter((_, i) => i % 4 !== 3), width, height };
  map = inkMap(pixels);
  const drawnInk = ink.getContext('2d');
  const shown = drawnInk.createImageData(width, height);
  map.kind.forEach((kind, i) => {
    if (kind === 0) return;
    shown.data.set(kind === RULE ? [71, 85, 105, 255] : [226, 232, 240, 255], i * 4);
  });
  drawnInk.putImageData(shown, 0, 0);
  draw();
}
/** The notes draw themselves when somebody gets there. */
export const setUpTry = () => onceSeen($('.stage', root), () => void load(), 0.3);
