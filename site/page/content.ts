/**
 * What the website says. The page, its Markdown and llms.txt are all made from
 * this by site/build.ts, so that they can't say different things.
 */

export const SITE = 'https://annotated.joan.engineer/';
export const REPO = 'https://github.com/sivefunc/annotated-screenshots';

export const TITLE = 'annotated-screenshots: before and after screenshots, with notes';
export const DESCRIPTION =
  'Write one file. Get a picture of your app before and after a change, with numbered notes beside each side. For the web, iPhone and Android.';

export type Step = {
  name: string;
  /** What its first and its last line say. */
  lines: [first: string, last?: string];
  title: string;
  text: string;
  /** What the tool found when it ran. */
  fact: string;
};

type Found = { x: number; y: number };
const at = ({ x, y }: Found): string => `at ${Math.round(x)}, ${Math.round(y)}`;

/** The file, line by line. `found` is where the two notes point at, and `moved` how far each list went. */
export const stepsOf = (
  [first, second]: [Found, Found],
  moved: { before: number; after: number },
): Step[] => [
  {
    name: 'Before',
    lines: ["before: 'http"],
    title: 'Your app, without the change',
    text: 'You start it, with its data. The tool only opens the address.',
    fact: 'localhost:4310 answers',
  },
  {
    name: 'After',
    lines: ["after: 'http"],
    title: 'And your app with it',
    text: 'Your branch, running at the same time on another port.',
    fact: 'localhost:4311 answers',
  },
  {
    name: 'Open',
    lines: ['open:'],
    title: 'Both open the same screen',
    text: 'It goes at the end of each address, so the two sides start equal.',
    fact: '/chat?messages=60 on both',
  },
  {
    name: 'Wait',
    lines: ['waitFor'],
    title: 'Nothing happens until it is there',
    text: 'Without this, the picture could be of a loading screen.',
    fact: '"messages" is on both',
  },
  {
    name: 'Drag',
    lines: ['drag: {', 'times'],
    title: 'The same steps on both, at once',
    text: 'A finger drags the list down three times, with real touch events.',
    fact: `before moved ${moved.before} px, after moved ${moved.after} px`,
  },
  {
    name: 'Note 1',
    lines: ['before: [', 'did not move'],
    title: 'Say what to look at',
    text: 'It finds the message by its text. Nobody measures pixels.',
    fact: `"See you at six!" is ${at(first)}`,
  },
  {
    name: 'Note 2',
    lines: ['after: [', 'came in'],
    title: 'And on the other side',
    text: '"first" takes the top message, whichever it is after the drag.',
    fact: `the first message is ${at(second)}`,
  },
  {
    name: 'Picture',
    lines: ['name:'],
    title: 'That is the picture',
    text: 'It goes in your pull request. When the app changes, run the file again.',
    fact: 'screenshots/finger-scroll.web.png',
  },
];

export type Example = {
  tab: string;
  title: string;
  file: string;
  size: [width: number, height: number];
  alt: string;
  code: string;
  /** The lines to look at have one of these. */
  marked: string[];
  text: string;
  needs: string;
};

export const EXAMPLES: Example[] = [
  {
    tab: 'iPhone',
    title: 'On an iPhone',
    file: 'iphone.webp',
    size: [1960, 1326],
    alt: 'The same three drags on an iPhone, before and after',
    code: `targets: {
  iphone: {
    device: 'iPhone 18 Pro',
    app: 'com.example.chat',
    url: 'example://',
    before: 'builds/before.app',
    after: 'builds/after.app',
  },
},`,
    marked: ['before:', 'after:'],
    text: 'The shot stays as it was. The tool installs one build, does the steps, and then the other.',
    needs: 'Needs Xcode 27 and a simulator that is on. With an older Xcode, Maestro.',
  },
  {
    tab: 'Android',
    title: 'On Android',
    file: 'android.webp',
    size: [1960, 1326],
    alt: 'The same three drags on Android, before and after',
    code: `targets: {
  android: {
    device: 'emulator-5554',
    app: 'com.example.chat',
    url: 'example://',
    before: 'builds/before.apk',
    after: 'builds/after.apk',
  },
},`,
    marked: ['before:', 'after:'],
    text: 'Put it next to the others, and one run gives a picture for each place.',
    needs: 'Needs adb, and nothing else.',
  },
  {
    tab: 'Video',
    title: 'As a video',
    file: 'video.mp4',
    size: [1960, 1380],
    alt: 'The steps as a video, both sides playing at once',
    code: `{
  name: 'finger-scroll',
  open: 'chat?messages=60',
  steps: [
    { waitFor: { id: 'messages' } },
    { drag: { from, to, times: 3 } },
  ],
  video: 'A finger drags the list down three times.',
}`,
    marked: ['video:'],
    text: 'For a change that is about movement. Both sides start each step together.',
    needs: 'Needs ffmpeg.',
  },
  {
    tab: 'Your own images',
    title: 'From images you have',
    file: 'saved.webp',
    size: [1884, 2102],
    alt: 'Two pictures of a form, before and after, each with a note about its Save button',
    code: `{
  name: 'save-button',
  image: {
    before: 'old-form.png',
    after: 'new-form.png',
  },
  before: [{ at: save, note: 'Save is **on**…' }],
  after: [{ at: save, note: 'Save is **off**…' }],
}`,
    marked: ['image:', "'old-form", "'new-form"],
    text: 'You already took the pictures? It only adds the notes.',
    needs: 'Needs no server, no phone and no steps.',
  },
  {
    tab: 'A manual',
    title: 'A page for a manual',
    file: 'sheet.webp',
    size: [2400, 1180],
    alt: 'The whole screen, a dialog up close with four numbers, and their legend',
    code: `{
  name: 'new-location-form',
  title: 'The new location form',
  url: 'index.html',
  steps: [{ click: '#new-location' }],
  include: ['[role="dialog"]'],
  callouts: [
    { selector: '#name', text: 'The name…' },
    { selector: '#city', text: 'The city…' },
  ],
}`,
    marked: ['callouts:', 'selector:'],
    text: 'The whole screen, a close-up and a legend. When the app changes, the manual does too.',
    needs: 'Needs the same as the web: Chromium.',
  },
];

const escape = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** A line of TypeScript as HTML: the two sides, the texts and the punctuation can have a color. */
const colored = (line: string): string =>
  line
    .split(/('[^']*')/)
    .map((part, i) =>
      i % 2 === 1
        ? `<q>${escape(part)}</q>`
        : escape(part)
            .replace(/[{}[\]():,;]+/g, '<s>$&</s>')
            .replace(/\b(before|after)\b/g, '<b class="$1">$1</b>'),
    )
    .join('');

/** Code as HTML, a line in each `div`. */
export const codeHtml = (code: string, marked: string[] = []): string =>
  code
    .split('\n')
    .map((line) => {
      const isMarked = marked.some((part) => line.includes(part));
      return `<div${isMarked ? ' class="now"' : ''}>${colored(line) || ' '}</div>`;
    })
    .join('');
