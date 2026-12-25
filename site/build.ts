/**
 * `bun run site:build`: writes what gets published besides the script. The page
 * with all its text already in it, for whoever reads it without running
 * JavaScript, and the same in Markdown for language models.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { codeHtml, DESCRIPTION, EXAMPLES, REPO, SITE, stepsOf, TITLE } from './page/content.js';

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));
const read = (path: string): Promise<string> => readFile(here(path), 'utf8');
const RAW = REPO.replace('github.com', 'raw.githubusercontent.com');

type Recorded = {
  config: string;
  found: [{ x: number; y: number }, { x: number; y: number }];
  /** The last number of each one is where the list was. */
  moves: { before: number[][]; after: number[][] };
};
const { config, found, moves } = JSON.parse(await read('./recorded.json')) as Recorded;
const movedOf = (samples: number[][]): number =>
  (samples.at(0)?.at(-1) ?? 0) - (samples.at(-1)?.at(-1) ?? 0);
const steps = stepsOf(found, { before: movedOf(moves.before), after: movedOf(moves.after) });

/** For search engines: what this is, in the words of schema.org. */
const about = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'annotated-screenshots',
  description: DESCRIPTION,
  url: SITE,
  image: `${SITE}social.png`,
  applicationCategory: 'DeveloperApplication',
  operatingSystem: 'macOS, Linux, Windows',
  softwareRequirements: 'Node.js 22.12 or newer',
  license: `${REPO}/blob/main/LICENSE`,
  isAccessibleForFree: true,
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  author: { '@type': 'Person', name: 'Joan García', url: 'https://joan.engineer' },
  sameAs: [REPO, 'https://www.npmjs.com/package/annotated-screenshots'],
};

const stepHtml = steps
  .map(
    ({ title, text, fact }) =>
      `<li><h3>${title}</h3><p>${text}</p><code class="fact">${fact}</code></li>`,
  )
  .join('\n');

const exampleHtml = EXAMPLES.map(({ title, file, size, alt, code, marked, text, needs }, i) => {
  const [width, height] = size;
  const data = `src="pictures/${file}" width="${width}" height="${height}"`;
  const picture = file.endsWith('.mp4')
    ? `<video ${data} aria-label="${alt}" muted loop playsinline controls preload="none"></video>`
    : `<img ${data} alt="${alt}" loading="lazy" decoding="async">`;
  return `<article role="tabpanel" id="example-${i + 1}" aria-labelledby="example-tab-${i + 1}">
<div><div class="about"><h3>${title}</h3><p>${text}</p><p>${needs}</p></div>
<div class="pane"><pre class="code still">${codeHtml(code, marked)}</pre></div></div>
<figure>${picture}</figure>
</article>`;
}).join('\n');

const tabHtml = EXAMPLES.map(
  ({ tab }, i) =>
    `<button type="button" role="tab" id="example-tab-${i + 1}" aria-controls="example-${i + 1}">${tab}</button>`,
).join('\n');

const parts: Record<string, string> = {
  title: TITLE,
  description: DESCRIPTION,
  site: SITE,
  repo: REPO,
  about: JSON.stringify(about),
  config: codeHtml(config),
  steps: stepHtml,
  tabs: tabHtml,
  examples: exampleHtml,
};
const template = await read('./page/index.html');
const html = template.replace(/\{\{(\w+)\}\}/g, (whole, name: string) => {
  const part = parts[name];
  if (part === undefined) throw new Error(`page/index.html asks for ${whole}`);
  return part;
});

const INSTALL = `\`\`\`sh
npm i -D annotated-screenshots
npx playwright install chromium
\`\`\``;

const markdown = `# annotated-screenshots

> ${DESCRIPTION}

Write once what to open, what to do and what to say. The tool runs your app without the change and with it, and draws the picture.

![Two phone screens side by side. Before, three drags leave the last message where it was. After, they bring older messages in](${SITE}pictures/web.webp)

## Start

${INSTALL}

Start your app twice, without the change and with it. Then write \`annotate.config.ts\` and run \`npx annotated-screenshots annotate.config.ts\`. This one gave the picture above:

\`\`\`ts
${config}
\`\`\`

## What each line does

${steps.map(({ title, text, fact }, i) => `${i + 1}. **${title}.** ${text} When it ran: ${fact}.`).join('\n')}

## How the notes find their place

The tool reads the pixels of the screen and tells text from borders by their shape. It tries every straight line out of each box and every line with one turn, and keeps the ones that cover no text and don't cross. What can't be avoided is reported, note by note. On ${SITE} you can point at things yourself and watch it.

## What else it makes

${EXAMPLES.map(
  ({ title, text, needs, code }) => `### ${title}\n\n${text} ${needs}\n\n\`\`\`ts\n${code}\n\`\`\``,
).join('\n\n')}

## With a coding agent

\`npx skills add sivefunc/annotated-screenshots\` adds its skill to Claude Code, Codex, Gemini CLI, Cursor and others: when a picture is worth it, and how to check it before you send it.
`;

const DOCS = [
  {
    file: 'pictures.md',
    name: 'Before and after pictures',
    about:
      'every option, how to point at things, the steps, video, images you already have, and what each warning means. Read it before you write a config',
  },
  {
    file: 'phones.md',
    name: 'iPhone and Android',
    about: 'what each one needs, how it touches an iPhone, and what to do when something fails',
  },
  {
    file: 'sheets.md',
    name: 'Sheets',
    about: 'a page for a manual: the whole screen, a close-up and a legend',
  },
  {
    file: 'config.md',
    name: 'Config',
    about: 'what every shot shares, logging in, and running it from code',
  },
];
/** The docs of the repo. Their pictures stay there. */
const docs = await Promise.all(
  DOCS.map(async (doc) => ({
    ...doc,
    text: (await read(`../docs/${doc.file}`)).replace(
      /(!\[[^\]]*\]\()(?!https?:)/g,
      `$1${RAW}/main/docs/`,
    ),
  })),
);
const skill = await read('../skills/annotated-screenshots/SKILL.md');

const llms = `# annotated-screenshots

> ${DESCRIPTION}

Base URL: ${SITE}

It is an npm package with a command, for Node.js 22.12 or newer. A config in TypeScript says what to open, what to do and what each note says. The tool runs the real app, without the change and with it, finds each thing by its id, its text or a selector, and writes a PNG.

- Install: \`npm i -D annotated-screenshots\` and \`npx playwright install chromium\`
- Run: \`npx annotated-screenshots annotate.config.ts --strict\`. With \`--strict\` it fails if something is still wrong in a picture
- It doesn't start the app: both versions have to be running already
- It never guesses. If a note could point at two things, or at nothing, it stops and says what is on the screen
- After changing only the texts, \`--sheets-only\` draws again without opening the app
- In a sandbox where a browser can't start, ask for permission to run it outside. Don't draw the picture with another tool

## Docs

- [Overview](${SITE}index.md): the website in Markdown, with a whole config and what each line does
${docs.map(({ name, file, about: what }) => `- [${name}](${SITE}docs/${file}): ${what}`).join('\n')}
- [Everything in one file](${SITE}llms-full.txt): all of the above and the skill

## For agents

- [Skill](${SITE}skill.md): when a picture is worth it, how to prove which version each side runs, how to write a note, and how to publish it

## Source

- [GitHub](${REPO}): the code, with examples that run
- [npm](https://www.npmjs.com/package/annotated-screenshots): the package
- [Changelog](${RAW}/main/CHANGELOG.md): what changed in each version
`;

const full = [
  markdown,
  ...docs.map(({ text }) => text),
  skill.replace(/^---\n[\s\S]*?\n---\n+/, ''),
]
  .map((text) => text.trim())
  .join('\n\n---\n\n');

await mkdir(here('./public/docs'), { recursive: true });
const files: Record<string, string> = {
  'index.html': html,
  'index.md': markdown,
  'llms.txt': llms,
  'llms-full.txt': `${full}\n`,
  'skill.md': skill,
  'robots.txt': `User-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`,
  'sitemap.xml': `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${SITE}</loc></url>\n</urlset>\n`,
  ...Object.fromEntries(docs.map(({ file, text }) => [`docs/${file}`, text])),
};
await Promise.all(
  Object.entries(files).map(([name, text]) => writeFile(here(`./public/${name}`), text)),
);
console.log(`site/public: ${Object.keys(files).join(', ')}`);
