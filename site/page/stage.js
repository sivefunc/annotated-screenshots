import { $, $$, make, narrow, svg } from './dom.js';

/** Keeps a picture as wide as its stage, whatever size it was drawn at. */
export function fitStage(stage, sheet) {
  const fit = make('div', { className: 'fit' }, sheet);
  stage.append(fit);
  const resize = () => {
    const scale = stage.clientWidth / sheet.offsetWidth;
    fit.style.transform = `scale(${scale})`;
    stage.style.height = `${sheet.offsetHeight * scale}px`;
    // The notes stay readable when the picture gets small.
    sheet.style.setProperty('--read', Math.min(1.12, Math.max(1, 0.86 / scale)));
  };
  new ResizeObserver(resize).observe(stage);
  new ResizeObserver(resize).observe(sheet);
  narrow.addEventListener('change', resize);
  resize();
}

/** The number of a note on the picture itself, for when there is no room beside it. Never past its edge. */
export function pinFor(box, number, color, pictureWidth) {
  const x = Math.min(pictureWidth - 15, box.x + box.width + 5);
  const y = Math.max(15, box.y - 5);
  const text = svg('text', { x, y: y + 6 }, String(number));
  return svg('g', { class: 'pin' }, svg('circle', { cx: x, cy: y, r: 14, fill: color }), text);
}

/** A picture as the tool drew it, ready to be drawn again piece by piece. */
export function drawnSheet(html) {
  const holder = make('div', { innerHTML: html });
  const sheet = $('.sheet', holder);
  const boxes = $$('.screen rect', sheet);
  $$('.note', sheet).forEach((note, i) => {
    const box = boxes[i];
    const lines = box.parentNode;
    const badge = $('i', note);
    const color = badge.style.background;
    badge.style.cssText = `--b:${color}`;
    box.setAttribute('pathLength', 1);
    const line = $('path', lines);
    line.setAttribute('pathLength', 1);
    line.classList.add('route');
    // The middle of a note is where its line ends, however tall its text is here.
    note.style.setProperty('--middle', `${line.getAttribute('d').split(' ').at(-1)}px`);
    const [x, y, width] = ['x', 'y', 'width'].map((name) => Number(box.getAttribute(name)));
    const pictureWidth = Number(lines.getAttribute('width'));
    lines.append(pinFor({ x, y, width }, badge.textContent, color, pictureWidth));
  });
  return sheet;
}
