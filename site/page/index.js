import recorded from '../recorded.json';
import { $, $$, copies } from './dom.js';
import { setUpMore } from './more.js';
import { begin, drawWires } from './player.js';
import { setUpTry } from './try.js';

for (const button of $$('.copy')) copies(button, () => button.dataset.copy);
copies($('.link'), () => recorded.config);
setUpTry();
setUpMore();
void begin();
void document.fonts.ready.then(drawWires);
