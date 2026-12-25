// Replays what site/record.ts kept from a real run. See run.js.
const { RUN } = window;
const $ = (query, from = document) => from.querySelector(query);
const $$ = (query, from = document) => [...from.querySelectorAll(query)];
const make = (tag, props = {}, ...children) => {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children);
  return element;
};
const svg = (tag, attributes) => {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
};
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const narrow = matchMedia('(max-width: 640px)');

/** Puts the picture in a stage, as the tool drew it, and keeps it as wide as the stage. */
function setStage(stage, html, legend) {
  const fit = make('div', { className: 'fit', innerHTML: html });
  stage.append(fit);
  const sheet = $('.sheet', fit);
  for (const screen of $$('.screen', sheet)) {
    const lines = $('svg', screen);
    $$('rect', lines).forEach((box, i) => {
      const line = $$('path', lines)[i];
      box.setAttribute('pathLength', 1);
      line.setAttribute('pathLength', 1);
      line.classList.add('route');
    });
  }
  const notes = $$('.note', sheet);
  // In the order of their numbers, whatever side they are on.
  const boxes = $$('.screen rect', sheet);
  notes.forEach((note, i) => {
    const box = boxes[i];
    const badge = $('i', note);
    note.style.setProperty(
      '--middle',
      `${Number.parseFloat(note.style.top) + note.offsetHeight / 2}px`,
    );
    const pin = svg('g', { class: 'pin' });
    const x = Number(box.getAttribute('x')) + Number(box.getAttribute('width')) + 5;
    const y = Number(box.getAttribute('y')) - 5;
    const number = svg('text', { x, y: y + 6 });
    number.textContent = badge.textContent;
    pin.append(svg('circle', { cx: x, cy: y, r: 14, fill: badge.style.background }), number);
    box.parentNode.append(pin);
    legend.append(make('li', {}, badge.cloneNode(true), $('span', note).cloneNode(true)));
  });
  const resize = () => {
    const width = stage.clientWidth;
    const scale = width / sheet.offsetWidth;
    const height = sheet.offsetHeight * scale;
    stage.style.minHeight = `${height}px`;
    fit.style.transform = `translateY(${(stage.clientHeight - height) / 2}px) scale(${scale})`;
    // The notes stay readable when the picture gets small.
    sheet.style.setProperty('--read', Math.min(1.2, Math.max(1, 0.86 / scale)));
  };
  new ResizeObserver(resize).observe(stage);
  narrow.addEventListener('change', resize);
  resize();
  return sheet;
}

/* The file, line by line. */

const player = $('.player');
const stage = $('#stage');
const sheet = setStage(stage, RUN.sheet, $('.legend', player));
const sides = ['before', 'after'].map((name, i) => {
  const section = $(`section.${name}`, sheet);
  const cut = $('.cut', section);
  const scale = cut.clientWidth / 390;
  const place = ([x, y, width, height]) =>
    `left:${x * scale}px;top:${y * scale}px;width:${width * scale}px;height:${height * scale}px`;
  const frame = make('iframe', { srcdoc: RUN.page, title: name, tabIndex: -1, scrolling: 'no' });
  frame.style.cssText = `width:390px;height:780px;transform:scale(${scale})`;
  frame.setAttribute('aria-hidden', 'true');
  const address = make('div', { className: 'address' }, `localhost:${4310 + i}/`, make('b'));
  const mark = make('div', { className: 'mark' });
  mark.style.cssText = place([4, 60, 382, 655]);
  const finger = make('div', { className: 'finger' });
  cut.append(address, frame, mark, finger);

  // From the moment the finger came down, on each side.
  const all = RUN.moves[name];
  const start = all.findIndex((sample) => sample[3] === 1);
  const moves = all.slice(start).map(([ms, ...rest]) => [ms - all[start][0], ...rest]);
  return { name, section, cut, frame, address, mark, finger, scale, moves, top: all[start][4] };
});
const LEAD = 700;
const dragTime = Math.max(...sides.map((side) => side.moves.at(-1)[0]));

const at = (box) => `at ${Math.round(box.x)}, ${Math.round(box.y)}`;
const STEPS = [
  {
    lines: ["before: 'http"],
    title: 'Your app, without the change',
    text: 'You start it, with its data. The tool only opens the address.',
    fact: 'localhost:4310 answers',
    to: () => [$('h2', sides[0].section)],
    color: 'var(--before)',
    ms: 3400,
  },
  {
    lines: ["after: 'http"],
    title: 'And your app with it',
    text: 'Your branch, running at the same time on another port.',
    fact: 'localhost:4311 answers',
    to: () => [$('h2', sides[1].section)],
    color: 'var(--after)',
    ms: 2800,
  },
  {
    lines: ['open:'],
    title: 'Both open the same screen',
    text: 'It goes at the end of each address, so the two sides start equal.',
    fact: '/chat?messages=60 on both',
    to: () => sides.map((side) => $('h2', side.section)),
    ms: 3600,
  },
  {
    lines: ['waitFor'],
    title: 'Nothing happens until it is there',
    text: 'Without this, the picture could be of a loading screen.',
    fact: '"messages" is on both',
    to: () => sides.map((side) => $('h2', side.section)),
    ms: 3000,
  },
  {
    lines: ['drag: {', 'times'],
    title: 'The same steps on both, at once',
    text: 'A finger drags the list down three times, with real touch events.',
    to: () => sides.map((side) => $('h2', side.section)),
    ms: LEAD + dragTime + 1100,
  },
  {
    lines: ['before: [', 'did not move'],
    title: 'Say what to look at',
    text: 'It finds the message by its text. Nobody measures pixels.',
    fact: `"See you at six!" is ${at(RUN.found[0])}`,
    to: () => [$('.before .note', sheet)],
    color: 'var(--before)',
    ms: 4600,
  },
  {
    lines: ['after: [', 'came in'],
    title: 'And on the other side',
    text: '"first" takes the top message, whichever it is after the drag.',
    fact: `the first message is ${at(RUN.found[1])}`,
    to: () => [$('.after .note', sheet)],
    color: '#2563eb',
    ms: 4600,
  },
  {
    lines: ['name:'],
    title: 'That is the picture',
    text: 'It goes in your pull request. When the app changes, run the file again.',
    fact: 'screenshots/finger-scroll.web.png',
    to: () => [$('.fact', player)],
    ms: 6500,
  },
];

const code = $('.code');
const source = RUN.config.split('\n');
const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
code.innerHTML = source
  .map((line) => {
    const parts = line.split(/('[^']*')/).map((part, i) =>
      i % 2 === 1
        ? escape(part)
        : escape(part)
            .replace(/[{}[\]():,;]+/g, '<s>$&</s>')
            .replace(/\b(before|after)\b/g, '<span class="$1">$1</span>'),
    );
    return `<div>${parts.join('') || ' '}</div>`;
  })
  .join('');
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

const bars = STEPS.map((step, i) => {
  const bar = make('button', { type: 'button', ariaLabel: `Step ${i + 1}: ${step.title}` });
  bar.addEventListener('click', () => jump(i));
  return bar;
});
$('.bars').append(...bars);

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

/** From the line of code to what it did. */
function drawWires() {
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
      bottom: box.bottom - frame.top,
      middle: (box.top + box.bottom) / 2 - frame.top,
      center: (box.left + box.right) / 2 - frame.left,
    };
  };
  const step = STEPS[now];
  const picture = boxOf(stage);
  const pane = boxOf(code);
  const line = boxOf(step.elements[0]);
  const y = line.middle - scrollLeft();
  const start = Math.min(line.right, pane.right);
  const turn = picture.left - (picture.left - pane.right) / 2;
  wires.style.setProperty('--c', step.color ?? 'var(--wire)');
  wires.append(svg('circle', { class: 'start', cx: start, cy: y, r: 2.5 }));
  for (const element of step.to()) {
    const target = boxOf(element);
    const isTitle = element.tagName === 'H2';
    // Straight in when nothing is in the way, and if not over the top of the picture.
    const direct = target.left - picture.left < 60;
    const lane = picture.top + 7;
    const end = isTitle ? [target.center, target.top - 2] : [target.center, target.top - 7];
    const points = direct
      ? [
          [start, y],
          [turn, y],
          [turn, target.middle],
          [target.left - 8, target.middle],
        ]
      : [[start, y], [turn, y], [turn, lane], [end[0], lane], end];
    const last = points.at(-1);
    wires.append(
      svg('path', { d: route(points, isTitle ? 6 : 9), pathLength: 1 }),
      svg('circle', { cx: last[0], cy: last[1], r: 3 }),
    );
  }
}

/** Where the code has to be for its lines to be seen, and how far it still is from there. */
let codeTop = 0;
const scrollLeft = () => codeTop - code.scrollTop;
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
  followCode();
  $('.say h2').textContent = step.title;
  $('.say p').textContent = step.text;
  $('.fact').textContent = step.fact ?? '';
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
    $$('.legend li', player)[i].classList.toggle('drawn', isDrawn);
  });
  stage.classList.toggle('flash', playing && now === STEPS.length - 1);
  drawWires();
  draw();
}

/** What depends on how long the step has been going. */
function draw() {
  const step = STEPS[now];
  bars.forEach((bar, i) => {
    const done = i < now ? 1 : i === now ? (playing ? elapsed / step.ms : 1) : 0;
    bar.style.setProperty('--done', Math.min(1, done));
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
    $('.fact').textContent = `before moved ${before} px, after moved ${after} px`;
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
  $('.say').ariaLive = playing ? 'off' : 'polite';
  if (playing && isSeen && !wasRunning) requestAnimationFrame(tick);
}

function jump(index) {
  setPlaying(false);
  enter((index + STEPS.length) % STEPS.length);
}

$('.play').addEventListener('click', () => {
  const isOver = !playing && now === STEPS.length - 1;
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
  codeTop = code.scrollTop;
});

/* How a line finds its way. */

const table = $('#table');
const legend = $('#lines .legend');
const tableSheet = setStage(table, RUN.table.sheet, legend);
{
  const cut = $('.cut', tableSheet);
  cut.append(
    make('img', {
      src: 'pictures/table.webp',
      alt: 'A table of locations with a note on a city and another on a status',
    }),
    make('div', { className: 'seen' }, make('img', { src: 'pictures/ink.png', alt: '' })),
    make('div', { className: 'scan' }),
  );
  const { width, height, lines } = RUN.table;
  const tries = svg('svg', { class: 'tries', width, height });
  lines.forEach(([points, isOverText], i) => {
    const path = svg('path', {
      d: `M${points.join('L')}`,
      pathLength: 1,
      class: isOverText ? 'over' : 'clean',
    });
    path.style.setProperty('--i', i);
    tries.append(path);
  });
  $('.screen > svg', tableSheet).before(tries);
}

const LOOKS = [
  ['It finds what you named', 'Each thing by its id, its text or a selector.'],
  ['It reads the pixels', 'Text and borders, told apart by their shape.'],
  [
    'It tries the ways out',
    `${RUN.table.tried.toLocaleString('en')} lines for these two notes. Here are a few: the red ones run over text.`,
  ],
  ['It keeps the clean ones', 'No text covered, no lines crossed. If that can’t be, it tells you.'],
];
const PAUSES = [1800, 2300, 3600];

/** A list of choices. `show` gets the one that is on. */
function choices(list, items, show) {
  const buttons = items.map((children, i) => {
    const button = make('button', { type: 'button' }, ...children);
    button.addEventListener('click', () => choose(i, true));
    return button;
  });
  list.append(...buttons);
  function choose(index, byHand = false) {
    buttons.forEach((button, i) => (button.ariaPressed = String(i === index)));
    show(index, byHand);
  }
  return choose;
}

let looking;
// It plays by itself the first time it is seen, unless somebody was faster.
let wasTouched = false;
const look = choices(
  $('#lines .list'),
  LOOKS.map(([title, text]) => [
    make('strong', { textContent: title }),
    make('span', { textContent: text }),
  ]),
  (index, byHand) => {
    clearTimeout(looking);
    wasTouched ||= byHand;
    const screen = $('.screen', tableSheet);
    screen.classList.toggle('reading', index === 1 || index === 2);
    screen.classList.toggle('trying', index === 2);
    const isDrawn = index === 3;
    $('.screen > svg:not(.tries)', tableSheet).setAttribute(
      'class',
      `boxed ${isDrawn ? 'drawn' : ''}`,
    );
    for (const note of [...$$('.note', tableSheet), ...$$('li', legend)]) {
      note.classList.toggle('drawn', isDrawn);
    }
    if (!byHand && index < 3) looking = setTimeout(() => look(index + 1), PAUSES[index]);
  },
);
if (calm) look(3);
else {
  const seen = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      seen.disconnect();
      if (!wasTouched) look(0);
    },
    { threshold: 0.6 },
  );
  seen.observe(table);
}

/* The other pictures. */

const MORE = [
  [
    'On an iPhone',
    "iphone: { …, before: 'old.app', after: 'new.app' }",
    'iphone.webp',
    1960,
    1326,
    'The same three drags on an iPhone, before and after',
  ],
  [
    'On Android',
    "android: { …, before: 'old.apk', after: 'new.apk' }",
    'android.webp',
    1960,
    1326,
    'The same three drags on Android, before and after',
  ],
  [
    'As a video',
    "video: 'A finger drags the list down three times.'",
    'video.mp4',
    1960,
    1326,
    'Both sides playing at once',
  ],
  [
    'From two images you have',
    "image: { before: 'old.png', after: 'new.png' }",
    'saved.webp',
    1884,
    2102,
    'Two pictures of a form, before and after, each with a note about its Save button',
  ],
  [
    'A page for a manual',
    "callouts: [{ target: '#name', note: '…' }]",
    'sheet.webp',
    2400,
    1180,
    'The whole screen, a dialog up close with four numbers, and their legend',
  ],
];
const figure = $('#more figure');
const pictures = MORE.map(([, , file, width, height, alt]) => {
  const src = `pictures/${file}`;
  const picture = file.endsWith('.mp4')
    ? make('video', {
        src,
        muted: true,
        loop: true,
        playsInline: true,
        preload: 'none',
        controls: calm,
        ariaLabel: alt,
      })
    : make('img', { src, alt, loading: 'lazy', decoding: 'async' });
  picture.width = width;
  picture.height = height;
  return file.endsWith('.mp4') ? picture : make('a', { href: src, target: '_blank' }, picture);
});
figure.append(...pictures);
choices(
  $('#more .list'),
  MORE.map(([title, line]) => [
    make('strong', { textContent: title }),
    make('code', { textContent: line }),
  ]),
  (index) => {
    pictures.forEach((picture, i) => {
      picture.classList.toggle('on', i === index);
      if (picture.tagName !== 'VIDEO') return;
      if (i === index && !calm) void picture.play().catch(() => (picture.controls = true));
      else picture.pause();
    });
  },
)(0);

for (const button of $$('.copy')) {
  button.addEventListener('click', async () => {
    await navigator.clipboard.writeText(button.dataset.copy);
    button.classList.add('done');
    setTimeout(() => button.classList.remove('done'), 1600);
  });
}

/** The lists can be scrolled once their pages are there. */
async function begin() {
  const isThere = (frame) => frame.contentDocument?.getElementById('messages');
  await Promise.all(
    sides
      .filter(({ frame }) => !isThere(frame))
      .map(
        ({ frame }) => new Promise((done) => frame.addEventListener('load', done, { once: true })),
      ),
  );
  // With less motion it opens on the finished picture, and each step is a click away.
  enter(STEPS.length - 1);
  if (calm) return;
  // It starts by drawing the end, for whoever only looks once.
  elapsed = STEPS[now].ms - 4400;
  setPlaying(true);
}
void begin();
void document.fonts.ready.then(drawWires);
