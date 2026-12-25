/** The same file in other places. All of it is already in the page: this only shows one at a time. */
import { $, $$, calm, make, tabs } from './dom.js';

const more = $('#more');
const examples = $$('article', more);
const dialog = $('dialog');

for (const picture of $$('img', more)) {
  const open = make('button', { type: 'button', ariaLabel: `Make it bigger: ${picture.alt}` });
  open.addEventListener('click', () => {
    const bigger = $('img', dialog);
    bigger.src = picture.src;
    bigger.alt = picture.alt;
    dialog.showModal();
  });
  picture.replaceWith(open);
  open.append(picture);
}
dialog.addEventListener('click', () => dialog.close());

const choose = tabs($('.places', more), (index) => {
  examples.forEach((example, i) => {
    example.hidden = i !== index;
    const video = $('video', example);
    if (video === null) return;
    // It plays by itself, unless somebody asked for less motion.
    video.controls = calm;
    if (i === index && !calm) void video.play().catch(() => (video.controls = true));
    else video.pause();
  });
});
export const setUpMore = () => choose(0);
