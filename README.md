<div align="center">

[![annotated-screenshots: before and after, with notes. Web, iPhone and Android, from one file.](https://raw.githubusercontent.com/sivefunc/annotated-screenshots/main/docs/banner.png)](https://annotated.joan.engineer)

[Website](https://annotated.joan.engineer) · [npm](https://www.npmjs.com/package/annotated-screenshots) · [Pictures](https://github.com/sivefunc/annotated-screenshots/blob/main/docs/pictures.md) · [Phones](https://github.com/sivefunc/annotated-screenshots/blob/main/docs/phones.md) · [Sheets](https://github.com/sivefunc/annotated-screenshots/blob/main/docs/sheets.md) · [Config](https://github.com/sivefunc/annotated-screenshots/blob/main/docs/config.md) · [Skill](https://github.com/sivefunc/annotated-screenshots/blob/main/skills/annotated-screenshots/SKILL.md) · [Changelog](https://github.com/sivefunc/annotated-screenshots/blob/main/CHANGELOG.md)

[![CI](https://github.com/sivefunc/annotated-screenshots/actions/workflows/ci.yml/badge.svg)](https://github.com/sivefunc/annotated-screenshots/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/annotated-screenshots?logo=npm&logoColor=white&color=CB3837)](https://www.npmjs.com/package/annotated-screenshots)
![Node 22.12 or newer](https://img.shields.io/badge/Node-%E2%89%A522.12-5FA04E?logo=nodedotjs&logoColor=white)
![TypeScript 7.1](https://img.shields.io/badge/TypeScript-7.1-3178C6?logo=typescript&logoColor=white)
![Playwright 1.66](https://img.shields.io/badge/Playwright-1.66-2EAD33)
![Bun 1.5](https://img.shields.io/badge/Bun-1.5-000000?logo=bun&logoColor=white)
![Vitest 5.1](https://img.shields.io/badge/Vitest-5.1-6E9F18?logo=vitest&logoColor=white)
<br>
![Android with adb](https://img.shields.io/badge/Android-adb-3DDC84?logo=android&logoColor=white)
![iPhone with Xcode](https://img.shields.io/badge/iPhone-Xcode_27-147EFB?logo=xcode&logoColor=white)
![Video with ffmpeg](https://img.shields.io/badge/video-ffmpeg-007808?logo=ffmpeg&logoColor=white)
![MIT license](https://img.shields.io/badge/license-MIT-blue)

</div>

Write once what to open, what to do and what to say. Get a picture of your app without a change and with it, with numbered notes beside each side, ready for a pull request.

![Two phone screens side by side. Before, three drags leave the last message where it was. After, they bring older messages in](https://raw.githubusercontent.com/sivefunc/annotated-screenshots/main/docs/compare.png)

## What it is

It runs your real app, does the same steps on both versions, finds each thing by its id or its text, and draws the notes. The lines go around the text of the screen and never cross. When the app changes, you run it again.

<table>
  <tr>
    <td align="center"><img src="https://raw.githubusercontent.com/sivefunc/annotated-screenshots/main/docs/iphone.png" alt="The same three drags on an iPhone, before and after" width="420"></td>
    <td align="center"><img src="https://raw.githubusercontent.com/sivefunc/annotated-screenshots/main/docs/android.png" alt="The same three drags on Android, before and after" width="420"></td>
  </tr>
  <tr>
    <td align="center">The same shot on an iPhone</td>
    <td align="center">And on Android</td>
  </tr>
  <tr>
    <td align="center"><img src="https://raw.githubusercontent.com/sivefunc/annotated-screenshots/main/docs/saved.png" alt="Two saved pictures of a form, before and after, each with a note about its Save button" width="420"></td>
    <td align="center"><img src="https://raw.githubusercontent.com/sivefunc/annotated-screenshots/main/docs/example.png" alt="A sheet: the whole screen, a dialog up close with four numbers, and their legend" width="420"></td>
  </tr>
  <tr>
    <td align="center">From two images you already have</td>
    <td align="center">A sheet, for a manual</td>
  </tr>
</table>

## Quick start

```sh
npm install --save-dev annotated-screenshots
npx playwright install chromium
```

Start your app twice, without the change and with it. Then write `annotate.config.ts`:

```ts
import { defineConfig } from 'annotated-screenshots';

export default defineConfig({
  outDir: 'screenshots',
  targets: {
    web: { before: 'http://localhost:4310/', after: 'http://localhost:4311/' },
  },
  shots: [
    {
      name: 'save-needs-a-name',
      open: 'locations',
      steps: [{ click: { text: 'New location' }, waitFor: '[role="dialog"]' }],
      crop: '[role="dialog"]',
      before: [{ at: { text: 'Save' }, note: 'Save is **on** with no name.' }],
      after: [{ at: { text: 'Save' }, note: 'Save is **off** with no name.' }],
    },
  ],
});
```

```sh
npx annotated-screenshots annotate.config.ts
```

It writes `screenshots/save-needs-a-name.web.png`. To see it work without an app of yours, [try it on the website](https://annotated.joan.engineer/#try), or clone this repo and run `bun run demo:compare`.

## What it can do

| You want                                          | Write                                            | More                                                                                                           |
| ------------------------------------------------- | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Before and after, on the web                      | `targets.web` with two addresses                 | [Pictures](https://github.com/sivefunc/annotated-screenshots/blob/main/docs/pictures.md)                       |
| The same on phones                                | `targets.iphone`, `targets.android`              | [Phones](https://github.com/sivefunc/annotated-screenshots/blob/main/docs/phones.md)                           |
| A video of the steps, both sides at once          | `video: 'What to watch.'`                        | [Video](https://github.com/sivefunc/annotated-screenshots/blob/main/docs/pictures.md#a-video-of-the-steps)     |
| Notes on images you already have                  | `image: { before: 'old.png', after: 'new.png' }` | [Images](https://github.com/sivefunc/annotated-screenshots/blob/main/docs/pictures.md#images-you-already-have) |
| One version, with notes                           | `notes` instead of `before` and `after`          | [Pictures](https://github.com/sivefunc/annotated-screenshots/blob/main/docs/pictures.md)                       |
| A page for a manual, with a close-up and a legend | `callouts`                                       | [Sheets](https://github.com/sivefunc/annotated-screenshots/blob/main/docs/sheets.md)                           |

And in the command:

| Option          | What it does                                                                       |
| --------------- | ---------------------------------------------------------------------------------- |
| `--only a,b`    | Only these shots, by name                                                          |
| `--on iphone`   | Only on this target: `web`, `iphone` or `android`                                  |
| `--side before` | Only this version, and keep the other one, for an app that can't run twice at once |
| `--sheets-only` | Draw again with the texts of the config, without opening the app                   |
| `--strict`      | Fail if something is still wrong in a picture, like a line that covers text        |

## Stack

| Part                        | What                                                                                                                              |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Language                    | [TypeScript](https://www.typescriptlang.org) 7, ESM. It works in CommonJS projects too                                            |
| Runs on                     | [Node](https://nodejs.org) 22.12 or newer                                                                                         |
| Web, and all the drawing    | [Playwright](https://playwright.dev) with Chromium                                                                                |
| Reading your config         | [tsx](https://tsx.is)                                                                                                             |
| Reading the pixels of a PNG | Node's own `zlib`                                                                                                                 |
| Android                     | `adb`, from Android's own tools                                                                                                   |
| iPhone simulator            | Xcode 27: `simctl`, and `mcpbridge` to touch the screen. With an older Xcode, [Maestro](https://maestro.dev), which needs Java 17 |
| Video                       | [ffmpeg](https://ffmpeg.org), H.264                                                                                               |
| Working on this repo        | [Bun](https://bun.com) 1.5 to install, lint, format and check types, [Vitest](https://vitest.dev) 5 for the tests                 |

Only Playwright and tsx are installed with the package. The rest is for whoever needs it: nobody who shoots the web needs Xcode or ffmpeg.

## For coding agents

The package brings a [skill](https://github.com/sivefunc/annotated-screenshots/blob/main/skills/annotated-screenshots/SKILL.md) with what goes around the tool: when a picture is worth it, how to prove which version each side runs, how to write a note, and how to publish it. It is a plain [`SKILL.md`](https://agentskills.io), so it works with Claude Code, Codex, Gemini CLI, Cursor, GitHub Copilot, OpenCode and others.

With the package installed in a project, this links it for the agents you name:

```sh
npx skills sync -a codex gemini-cli claude-code
```

Or for all your projects:

```sh
npx skills add sivefunc/annotated-screenshots -g -a codex gemini-cli claude-code
```

[`skills`](https://github.com/vercel-labs/skills) is a tool of its own. Without it, link the folder where your agent looks:

| Agent                                                  | In a project      | In all of them      |
| ------------------------------------------------------ | ----------------- | ------------------- |
| Codex, Gemini CLI, Cursor, GitHub Copilot and OpenCode | `.agents/skills/` | `~/.agents/skills/` |
| Claude Code                                            | `.claude/skills/` | `~/.claude/skills/` |

```sh
mkdir -p .agents/skills
ln -s ../../node_modules/annotated-screenshots/skills/annotated-screenshots .agents/skills/
```

Codex runs commands in a sandbox where a browser can't start, so it asks you to run this one outside of it. With `codex exec` nobody can answer: add `--approve-for-me`.

## Documentation

- [Before and after pictures](https://github.com/sivefunc/annotated-screenshots/blob/main/docs/pictures.md): every option, how to point at things, the steps, video, images you already have, and what each warning means
- [iPhone and Android](https://github.com/sivefunc/annotated-screenshots/blob/main/docs/phones.md): what each one needs, how it touches an iPhone, and what to do when something goes wrong
- [Sheets](https://github.com/sivefunc/annotated-screenshots/blob/main/docs/sheets.md): the whole screen, a close-up and a legend, and how to build your own layout
- [Config](https://github.com/sivefunc/annotated-screenshots/blob/main/docs/config.md): what every shot shares, logging in, and running it from your own code
- [Changelog](https://github.com/sivefunc/annotated-screenshots/blob/main/CHANGELOG.md)

## Development

```sh
bun install
bunx playwright install chromium
bun run check          # format, lint, types and tests
bun run demo           # sheets of a small page
bun run demo:compare   # before and after, and its video (needs ffmpeg)
```

How the code is organized, the rules, and what was learned the hard way are in [AGENTS.md](https://github.com/sivefunc/annotated-screenshots/blob/main/AGENTS.md), for people too. The tests run on Node 22, 24 and 26, because that is where the library runs. `examples/phones` has a small chat for each phone, to try the tool on one.

## License

[MIT](https://github.com/sivefunc/annotated-screenshots/blob/main/LICENSE)
