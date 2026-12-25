/** The file, line by line, and what each line does. */
import recorded from '../recorded.json';
import { stepsOf } from './content.ts';
import { $, $$, calm, copies, make, svg } from './dom.js';
import { drawnSheet, fitStage } from './stage.js';

const player = $('.player');
const stage = $('#stage');
const pane = $('.pane', player);
const code = $('.code', player);
const sheet = drawnSheet(recorded.sheet);
fitStage(stage, sheet);
const legend = $$('.note', sheet).map((note) =>
  make('li', {}, $('i', note).cloneNode(true), $('span', note).cloneNode(true)),
);
$('.legend', player).append(...legend);

const sides = ['before', 'after'].map((name, i) => {
  const section = $(`section.${name}`, sheet);
  const cut = $('.cut', section);
  const scale = cut.clientWidth / 390;
  const frame = make('iframe', {
    srcdoc: recorded.page,
    title: name,
    tabIndex: -1,
    scrolling: 'no',
  });
  frame.style.transform = `scale(${scale})`;
  frame.ariaHidden = 'true';
  const address = make('div', { className: 'address' }, `localhost:${4310 + i}/`, make('b'));
  const mark = make('div', { className: 'mark' });
  const finger = make('div', { className: 'finger' });
  cut.append(address, frame, mark, finger);

  // From the moment the finger came down, on each side.
  const all = recorded.moves[name];
  const down = all.findIndex((sample) => sample[3] === 1);
  const moves = all.slice(down).map(([ms, ...rest]) => [ms - all[down][0], ...rest]);
  return { name, section, cut, frame, address, mark, finger, scale, moves, top: all[down][4] };
});
const LEAD = 700;
const dragTime = Math.max(...sides.map((side) => side.moves.at(-1)[0]));

const says = $$('.say > li', player);
const titles = (...wanted) => wanted.map((side) => $('h2', side.section));
/** Where the wire of each step goes, its color, and how long it stays. */
const HOW = [
  { to: () => titles(sides[0]), color: 'var(--before)', ms: 3400 },
  { to: () => titles(sides[1]), color: 'var(--after)', ms: 2800 },
  { to: () => titles(...sides), ms: 3600 },
  { to: () => titles(...sides), ms: 3000 },
  { to: () => titles(...sides), ms: LEAD + dragTime + 1100 },
  { to: () => [$('.before .note', sheet)], color: 'var(--before)', ms: 4600 },
  { to: () => [$('.after .note', sheet)], color: 'var(--blue)', ms: 4600 },
  { to: () => [$('.fact', says.at(-1))], ms: 6500 },
];
const STEPS = stepsOf(recorded.found, { before: 0, after: 0 }).map((step, i) => ({
  ...step,
  ...HOW[i],
}));
const LAST = STEPS.length - 1;

const source = recorded.config.split('\n');
for (const step of STEPS) {
  const [first, last = first] = step.lines;
  const from = source.findIndex((line) => line.includes(first));
  const to = source.findIndex((line, i) => i >= from && line.includes(last));
  if (from < 0 || to < 0) throw new Error(`"${first}" is not in the file any more`);
  step.elements = [...code.children].slice(from, to + 1);
  for (const line of step.elements) {
    line.classList.add('step');
    line.addEventListener('click', () => jump(STEPS.indexOf(step)));
  }
}
copies($('.tab button', player), () => recorded.config);

const rail = STEPS.map((step, i) => {
  const button = make('button', { type: 'button', textContent: step.name });
  button.addEventListener('click', () => jump(i));
  return button;
});
$('.rail', player).append(...rail);

/** Where the finger and the list were at a moment of the drag. */
function moveTo(side, ms) {
  let last = side.moves[0];
  let next = last;
  for (const move of side.moves) {
    next = move;
    if (move[0] > ms) break;
    last = move;
  }
  const part = next === last ? 0 : Math.min(1, Math.max(0, (ms - last[0]) / (next[0] - last[0])));
  // Between two drags the finger is up: it doesn't slide back.
  const glide = last[3] === 1 ? part : 0;
  const between = (i, how) => last[i] + (next[i] - last[i]) * how;
  side.finger.style.left = `${between(1, glide) * side.scale}px`;
  side.finger.style.top = `${between(2, glide) * side.scale}px`;
  side.finger.classList.toggle('down', ms >= -250 && last[3] === 1 && ms <= dragTime);
  const top = between(4, part);
  scrollList(side, top);
  return Math.round(side.top - top);
}

function scrollList(side, top) {
  const list = side.frame.contentDocument?.getElementById('messages');
  if (list) list.scrollTop = top;
}

/** A line with round corners through some points. */
function route(points, radius = 9) {
  let d = `M${points[0]}`;
  points.slice(1, -1).forEach((corner, i) => {
    const toward = (point) => {
      const length = Math.hypot(point[0] - corner[0], point[1] - corner[1]);
      const share = Math.min(radius, length / 2) / (length || 1);
      return corner.map((value, axis) => value + (point[axis] - value) * share);
    };
    d += `L${toward(points[i])}Q${corner} ${toward(points[i + 2])}`;
  });
  return `${d}L${points.at(-1)}`;
}

let now = 0;
let elapsed = 0;
let playing = false;
/** Where the code is going to be once it has scrolled. */
let codeTop = 0;

/** From the line of code to what it did. */
export function drawWires() {
  const wires = $('.wires');
  wires.replaceChildren();
  if (getComputedStyle(wires).display === 'none') return;
  const frame = player.getBoundingClientRect();
  const boxOf = (element) => {
    const box = element.getBoundingClientRect();
    return {
      left: box.left - frame.left,
      right: box.right - frame.left,
      top: box.top - frame.top,
      middle: (box.top + box.bottom) / 2 - frame.top,
      center: (box.left + box.right) / 2 - frame.left,
    };
  };
  const step = STEPS[now];
  const picture = boxOf(stage);
  const edge = boxOf(pane).right;
  const y = boxOf(step.elements[0]).middle - (codeTop - code.scrollTop);
  const turn = (edge + picture.left) / 2;
  wires.append(svg('circle', { class: 'start', cx: edge, cy: y, r: 3 }));
  for (const element of step.to()) {
    const target = boxOf(element);
    const isTitle = element.tagName === 'H2';
    // Straight in when nothing is in the way, and if not over the top of the picture.
    const isDirect = target.left - picture.left < 60;
    const lane = picture.top + 7;
    const end = [target.center, target.top - (isTitle ? 2 : 7)];
    const points = isDirect
      ? [
          [edge, y],
          [turn, y],
          [turn, target.middle],
          [target.left - 8, target.middle],
        ]
      : [[edge, y], [turn, y], [turn, lane], [end[0], lane], end];
    const last = points.at(-1);
    wires.append(
      svg('path', { d: route(points, isTitle ? 6 : 9), pathLength: 1 }),
      svg('circle', { cx: last[0], cy: last[1], r: 3 }),
    );
  }
}

function followCode() {
  const { elements } = STEPS[now];
  const top = elements[0].offsetTop;
  const bottom = elements.at(-1).offsetTop + elements.at(-1).offsetHeight;
  const height = code.clientHeight;
  const most = code.scrollHeight - height;
  codeTop = Math.round(Math.max(0, Math.min(most, (top + bottom - height) / 2)));
  code.scrollTo({ top: codeTop, behavior: calm ? 'instant' : 'smooth' });
}

function enter(index) {
  now = index;
  elapsed = 0;
  const step = STEPS[now];
  STEPS.forEach((other, i) => {
    for (const line of other.elements) line.classList.toggle('now', i === now);
  });
  rail.forEach((button, i) => (button.ariaCurrent = i === now ? 'step' : null));
  player.style.setProperty('--c', step.color ?? 'var(--wire)');
  followCode();
  says.forEach((say, i) => say.classList.toggle('now', i === now));
  sides.forEach((side, i) => {
    side.section.classList.toggle('on', now >= i);
    side.cut.classList.toggle('open', now > 2);
    $('b', side.address).textContent = now > 2 ? 'chat?messages=60' : '';
    side.mark.classList.toggle('on', now === 3);
    side.finger.classList.remove('down');
    if (now !== 4) scrollList(side, now < 4 ? side.top : side.moves.at(-1)[4]);
    const isDrawn = now >= 5 + i;
    $('.screen > svg', side.section).setAttribute('class', isDrawn ? 'boxed drawn' : '');
    $('.note', side.section).classList.toggle('drawn', isDrawn);
    legend[i].classList.toggle('drawn', isDrawn);
  });
  stage.classList.toggle('flash', playing && now === LAST);
  drawWires();
  draw();
}

/** What depends on how long the step has been going. */
function draw() {
  const step = STEPS[now];
  rail.forEach((button, i) => {
    const done = i < now ? 1 : i === now ? (playing ? elapsed / step.ms : 1) : 0;
    button.style.setProperty('--done', Math.min(1, done));
  });
  if (now === 2) {
    const typed = playing ? Math.round((elapsed - 700) / 45) : 99;
    for (const side of sides) {
      $('b', side.address).textContent = 'chat?messages=60'.slice(0, Math.max(0, typed));
      side.cut.classList.toggle('open', typed > 26);
    }
  }
  if (now === 4) {
    const [before, after] = sides.map((side) => moveTo(side, (playing ? elapsed : 1e6) - LEAD));
    $('.fact', says[4]).textContent = `before moved ${before} px, after moved ${after} px`;
  }
}

let isSeen = false;
let last;
function tick(time) {
  if (!playing || !isSeen) {
    last = undefined;
    return;
  }
  // After a while in another tab it goes on from where it was.
  elapsed += Math.min(100, time - (last ?? time));
  last = time;
  if (elapsed >= STEPS[now].ms) enter((now + 1) % STEPS.length);
  else draw();
  requestAnimationFrame(tick);
}

function setPlaying(value) {
  const wasRunning = playing && isSeen;
  playing = value;
  player.classList.toggle('playing', playing);
  $('.play').ariaLabel = playing ? 'Pause' : 'Play';
  if (playing && isSeen && !wasRunning) requestAnimationFrame(tick);
}

function jump(index) {
  setPlaying(false);
  enter((index + STEPS.length) % STEPS.length);
}

$('.play').addEventListener('click', () => {
  const isOver = !playing && now === LAST;
  setPlaying(!playing);
  if (isOver) enter(0);
});
player.addEventListener('keydown', ({ key }) => {
  if (key === 'ArrowRight') jump(now + 1);
  if (key === 'ArrowLeft') jump(now - 1);
});
new IntersectionObserver(
  ([entry]) => {
    const wasSeen = isSeen;
    isSeen = entry.isIntersecting;
    if (playing && isSeen && !wasSeen) requestAnimationFrame(tick);
  },
  { threshold: 0.25 },
).observe(stage);
new ResizeObserver(() => {
  followCode();
  drawWires();
}).observe(player);
code.addEventListener('scrollend', () => {
  if (Math.abs(codeTop - code.scrollTop) < 2) return;
  codeTop = code.scrollTop;
  drawWires();
});

/** The lists can be scrolled once their pages are there. */
export async function begin() {
  const isThere = (frame) => frame.contentDocument?.getElementById('messages');
  await Promise.all(
    sides
      .filter(({ frame }) => !isThere(frame))
      .map(
        ({ frame }) => new Promise((done) => frame.addEventListener('load', done, { once: true })),
      ),
  );
  // With less motion it opens on the finished picture, and each step is a click away.
  enter(LAST);
  if (calm) return;
  // It starts by drawing the end, for whoever only looks once.
  elapsed = STEPS[LAST].ms - 4400;
  setPlaying(true);
}
