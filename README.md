# annotated-screenshots

Describe the screens of a web app in one file and get annotated screenshots back. Each shot becomes a sheet with the whole screen, the area you care about highlighted on it, and a close-up with numbered callouts and their legend. Or a picture of the app before and after a change, with notes beside it, ready for a pull request.

![A sheet: the whole screen on the left with the dialog highlighted, the dialog up close on the right with four numbered callouts and a legend](https://raw.githubusercontent.com/sivefunc/annotated-screenshots/main/docs/example.png)

It runs against the real app with Playwright, so when the app changes you run it again instead of retaking and redrawing screenshots by hand.

## Install

```sh
npm install --save-dev annotated-screenshots
npx playwright install chromium
```

It needs Node 22.12 or newer, and works the same in ESM and CommonJS projects.

Instead of Playwright's Chromium you can point it at a browser you already have: `browser: { channel: 'chrome' }` in the config, or the `ANNOTATED_SCREENSHOTS_BROWSER` environment variable with the path to a Chromium executable.

## Quick start

Write a config next to your project, `annotate.config.ts`:

```ts
import { defineConfig } from 'annotated-screenshots';

export default defineConfig({
  baseUrl: 'http://localhost:3000',
  outDir: 'screenshots',
  shots: [
    {
      name: 'new-location-form',
      title: 'The new location form',
      url: '/locations',
      // Open the dialog. Never click what saves: this runs against the real app.
      steps: [{ click: 'button:has-text("New location")', waitFor: '[role="dialog"]' }],
      include: ['[role="dialog"]'],
      callouts: [
        {
          selector: '#name',
          text: 'The name customers see when they choose where to pick up their order.',
        },
        { selector: '#city', text: 'The city, used to sort the list.' },
        {
          selector: 'button:has-text("Save location")',
          text: 'Saves the location and makes it visible right away.',
        },
      ],
    },
  ],
});
```

Run it:

```sh
npx annotated-screenshots annotate.config.ts
```

You get:

```
screenshots/
  new-location-form.png          the sheet
  raw/new-location-form.png      the close-up, plain
  raw/new-location-form.full.png the whole screen, plain
  raw/new-location-form.json     where every callout is
```

To try it without an app, `bun run demo` in this repo captures a small page in `examples/demo`.

## Before and after a change

A shot without `callouts` is a picture: the screen with notes beside it. Give the config the address of your app without the change and with it, and every shot shows both.

![Two phone screens side by side. Before, three drags leave the last message where it was. After, they bring older messages in](https://raw.githubusercontent.com/sivefunc/annotated-screenshots/main/docs/compare.png)

```ts
export default defineConfig({
  outDir: 'screenshots',

  // Where the app runs, and its two versions. Start your servers first.
  targets: {
    web: {
      before: 'http://localhost:4310/',
      after: 'http://localhost:4311/',
      viewport: { width: 390, height: 780 },
    },
  },

  shots: [
    {
      name: 'finger-scroll',
      open: 'chat?messages=60',
      steps: [
        { waitFor: { id: 'messages' } },
        { drag: { from: ['38%', '33%'], to: ['38%', '73%'], ms: 480, times: 3 } },
      ],
      before: [
        {
          at: { text: 'See you at six!' },
          note: 'Three drags, and the last message is **still here.**',
        },
      ],
      after: [
        {
          at: { id: 'message', first: true },
          note: 'Three drags, and **older messages** came in.',
        },
      ],
    },
  ],
});
```

It writes `screenshots/finger-scroll.web.png`. To see it run in this repo: `bun run demo:compare`.

- **The servers are yours.** Start both versions with their backend and the same data. The tool opens the addresses, and stops if nothing answers at one of them.
- **Both sides take each step at the same time.** If they come out identical it says so: that usually means both addresses run the same version.
- **With one version**, `web` is just the address and the notes go in `notes`.
- **The picture is at most 980 px wide.** GitHub shows it at about 780, and the notes can still be read there.

| Option            | What it does                                                                                                                             |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `name`            | File name: `<name>.<target>.png`.                                                                                                        |
| `image`           | An image you already have, instead of running the app. See below.                                                                        |
| `open`            | What goes after the target's address. Without it, the address itself.                                                                    |
| `on`              | The only targets it runs on, like `['web']`. All of them by default.                                                                     |
| `video`           | Write a video of the steps too, with this text on top. See below.                                                                        |
| `steps`           | See below.                                                                                                                               |
| `before`, `after` | The notes of each side: `{ at, note }`, with `**bold**` and `` `code` ``.                                                                |
| `notes`           | The notes when there is only one version.                                                                                                |
| `crop`, `padding` | Show only what is around something, with 16 px of space by default. It is written like `at`, and it is what makes a big screen readable. |
| `session`         | Which session to log in with. A `login` runs once per version, and gets its address in `url`.                                            |

What a note points at, in `at`:

| `at`                    | What it finds                                                                                                                                                                                                                            |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `'#save'`               | A Playwright selector.                                                                                                                                                                                                                   |
| `{ id: 'save' }`        | A `data-testid` or an `id`.                                                                                                                                                                                                              |
| `{ text: 'Save' }`      | What it says, or its placeholder. The whole text if something says exactly that, and if not, a part of it. Inside a button, a bubble or a small box that says little more, the box goes around that. `tight: true` keeps it on the text. |
| `{ box: [x, y, w, h] }` | Numbers, in px.                                                                                                                                                                                                                          |
| `[…, …]`                | One box around several.                                                                                                                                                                                                                  |

It has to be on the screen, and only once: if not, the shot fails and lists where it is, or what is on the screen instead. `first: true` takes the top one. A note can also have `pad`, for more space around it, and `boxFrom: 'after'`, to mark on one side where something of the other is missing.

The steps are `{ waitFor }`, `{ click }`, `{ fill, value }`, `{ scrollTo }`, `{ drag }` and `{ wheel }`. They take anything `at` does, and each one can have a `waitFor` of its own: `{ click: { id: 'new' }, waitFor: '[role="dialog"]' }`. `drag` is a finger and `wheel` is the wheel of a mouse, and never one for the other: a page can listen to one and not the other. `drag` needs Chromium.

### iPhone and Android

The same shot runs on phones too. Add where they are, and each one gets its own picture, with both versions:

![The same three drags on an iPhone, before and after](https://raw.githubusercontent.com/sivefunc/annotated-screenshots/main/docs/iphone.png)

```ts
targets: {
  web: { before: 'http://localhost:4310/', after: 'http://localhost:4311/' },
  iphone: {
    device: 'iPhone 18 Pro',
    app: 'com.example.chat',
    url: 'example://',
    before: 'builds/before.app',
    after: 'builds/after.app',
  },
  android: {
    device: 'emulator-5554',
    app: 'com.example.chat',
    url: 'example://',
    before: 'builds/before.apk',
    after: 'builds/after.apk',
  },
},
```

- **`open` goes after `url`**, so the app has to open its screens with links: `example://chat?messages=60`.
- **A phone holds one version at a time.** Each build is installed over the other one, with its data as it was. With no builds, it uses what is installed: run it with `--side before`, change the version, and run it with `--side after`.
- **Only one phone can be on at a time?** `--on iphone`, and then `--on android`.
- **`{ id }` is React Native's `testID`**, or a native id. The box of a `{ text }` goes around the bubble it is in when the bubble has an id too.
- **To try it:** `examples/phones` has a small chat for each phone, in one file each. `./build.sh` builds its two versions with what Xcode and Android's SDK bring.
- **It never turns a phone on**, never picks one for you, and refuses a real Android phone unless its target says `physical: true`. The status bar shows 9:41 while it works, and then goes back to how it was.

| To shoot | It needs                                                                                                 |
| -------- | -------------------------------------------------------------------------------------------------------- |
| Android  | `adb`, from Android's own tools. It can't type accents, or list a screen that never stops moving.        |
| iPhone   | A simulator, and [Maestro](https://maestro.dev) 2.13 with Java. Apple's `simctl` can't touch the screen. |

### A video of the steps

For a change that is about movement, `video` writes `<name>.<target>.mp4` too, with its text on top:

```ts
video: 'A finger drags the list down three times.',
```

Both sides play at once and start every step together, with a circle where the finger is. When both start out looking the same, the end is shown first, because the first frame is all people see before they press play. It is made for GitHub: as big as it plays there, in H.264, and it tells you if it is over 10 MB or 10 seconds.

Only on the web for now. It needs [ffmpeg](https://ffmpeg.org) on your machine: `brew install ffmpeg` or `apt install ffmpeg`.

### Images you already have

For a version that can't run any more, a design, or a screenshot someone sent you. No server and no `targets`:

```ts
const saveButton = { box: [592, 470, 240, 74] } as const;

{
  name: 'save-button',
  image: { before: 'old-form.png', after: 'new-form.png' },
  before: [{ at: saveButton, note: 'Save is **on** with no name.' }],
  after: [{ at: saveButton, note: 'Save is **off** with no name.' }],
}
```

An image doesn't know where its button is, so the box is in numbers: left, top, width and height, in px of the image. With a single image, `image` is just its path and the notes go in `notes`. It can be anything a browser opens: PNG, JPEG, WebP.

Two kinds of image do know where things are, and there `{ id }` and `{ text }` work:

- **One this tool captured**, in `raw/`, for whatever its notes pointed at.
- **A screen of a finished [Trazo](https://github.com/sivefunc/trazo) run**, on a phone or on the web: `image: { trazo: '.trazo/local', screen: 'home', platform: 'ios' }`. It takes the last run that has it, or the one in `run`. It needs Node 22.13.

### When both versions can't run at once

```sh
npx annotated-screenshots annotate.config.ts --side before
# change the version of the app, and then:
npx annotated-screenshots annotate.config.ts --side after
```

The first run keeps its side, and the second one draws both. It says when the other side was taken.

## How a sheet is built

1. The page loads, logged in if the shot names a session.
2. The steps run: click, fill a search box, scroll inside a panel.
3. Every callout is measured. The close-up is the union of the callouts, plus `include`, plus `padding`. It is never picked by hand, so the image shows exactly what the legend talks about.
4. Callouts are numbered in reading order, top to bottom and left to right, whatever order they have in the config.
5. The lines go around the text of the screenshot, and never cross each other. When a line can't get to the middle of what it points at, that gets an outline.
6. Whatever could not be avoided, like a line that covers a word, is printed for each note. With `--strict` it makes the command fail.

A shot fails with a clear message when a selector matches nothing, when a step never shows what it waits for, or when a callout lands outside the close-up (usually a selector that matched the same text somewhere else).

## Config

| Option                 | Default               | What it does                                                                                     |
| ---------------------- | --------------------- | ------------------------------------------------------------------------------------------------ |
| `baseUrl`              |                       | What relative `url`s are resolved against.                                                       |
| `outDir`               |                       | Where everything is written, relative to the config file.                                        |
| `viewport`             | `1440×900`            | The screen size of every shot.                                                                   |
| `deviceScaleFactor`    | `2`                   | Keeps text sharp when a sheet is printed or zoomed.                                              |
| `locale`, `timezoneId` | the system's          | Dates and times as your users see them.                                                          |
| `displayDomain`        | `baseUrl`'s host      | What the window's address bar reads.                                                             |
| `hide`                 |                       | Selectors hidden before capturing, like a dev-mode badge or a cookie banner.                     |
| `beforeShot`           |                       | `(page, shot) => Promise<void>`, run on every page before the steps.                             |
| `sessions`             |                       | Named ways to log in. See below.                                                                 |
| `targets`              |                       | Where the app runs, for pictures. See above.                                                     |
| `clock`                |                       | The time the page believes it is, so that both sides show the same one: `'2026-01-15T09:41:00'`. |
| `timeout`              | `15000`               | How long a picture waits for something to show up, in ms.                                        |
| `browser`              | Playwright's Chromium | `executablePath`, `channel` or `headless`.                                                       |
| `labels`               | in English            | The texts of the drawing: `closeUp`, `before`, `after` and `end`.                                |

Each sheet:

| Option        | What it does                                                                       |
| ------------- | ---------------------------------------------------------------------------------- |
| `name`        | File name. Letters, digits, dashes and underscores.                                |
| `url`         | Relative to `baseUrl`, or absolute.                                                |
| `title`       | The sheet's title.                                                                 |
| `session`     | Which session to log in with.                                                      |
| `waitFor`     | A selector that has to be visible before anything happens.                         |
| `reload`      | Load the page once more, for what changes just by visiting it.                     |
| `steps`       | `{ click }`, `{ fill, value }` or `{ scrollTo }`, each with an optional `waitFor`. |
| `callouts`    | `{ selector, text }`: what gets a number, and its legend.                          |
| `include`     | Selectors that go in the close-up without a number.                                |
| `padding`     | Space around the close-up, in px. `16` by default.                                 |
| `displayPath` | The path in the address bar. Local files show only their file name.                |

Selectors are [Playwright selectors](https://playwright.dev/docs/other-locators): `#id`, `text=Save`, `button:has-text("Save")`, `[role="dialog"]`. Add `>> xpath=..` to point at an element's parent.

## Sessions

A session is resolved once per run and reused by every shot that names it.

Fill the login form once:

```ts
sessions: {
  admin: {
    login: async (page) => {
      await page.goto('http://localhost:3000/login');
      await page.fill('#email', 'admin@example.test');
      await page.fill('#password', process.env.DEMO_PASSWORD ?? '');
      await page.click('button[type="submit"]');
      await page.waitForURL('**/dashboard');
    },
  },
},
```

Reuse a saved Playwright state, for instance one recorded with `npx playwright codegen --save-storage=state.json http://localhost:3000`:

```ts
sessions: { admin: { storageState: 'state.json' } },
```

Or prepare every browser context, for an app that keeps its token in `localStorage`:

```ts
sessions: {
  admin: {
    prepare: async (context) => {
      const token = await getTokenFromYourApi();
      await context.addInitScript((t) => localStorage.setItem('token', t), token);
    },
  },
},
```

Use test accounts and fake data. Whatever is on the screen ends up in the images.

## Fixing a legend without capturing again

The legend texts come from the config when the sheet is drawn. After editing a `text`, redraw without opening the app:

```sh
npx annotated-screenshots annotate.config.ts --sheets-only
```

`--only name,name` limits a run to some shots.

## For coding agents

The package brings a [skill](skills/annotated-screenshots/SKILL.md) with everything around the tool: when a picture is worth it, how to make sure each side runs the version you think, how to write a note, and how to publish it. For Claude Code:

```sh
mkdir -p ~/.claude/skills
ln -s "$PWD/node_modules/annotated-screenshots/skills/annotated-screenshots" ~/.claude/skills/
```

## Building your own layout

The pieces behind the sheet are exported, for when you want the drawing inside your own page, a manual or a PDF:

```ts
import { closeUpHtml, STYLES, windowHtml } from 'annotated-screenshots';
```

`windowHtml` draws the screen in a window with the highlighted area, `closeUpHtml` returns the close-up and its legend apart so you can place them, and `STYLES` has the CSS. Every class starts with `as-`, and `--as-accent`, `--as-text` and `--as-line` change the colors.

Pass them the image's `pixels`, from `decodePng`, and the lines and the frame go around the text. The simpler layout math is exported too: `numberInReadingOrder` and `placeMarkers`.

## Development

[Bun](https://bun.com) 1.5 installs, lints, formats and type checks this repo. The library itself runs on Node, and so do its tests.

```bash
bun install
bunx playwright install chromium
bun run check   # format, lint, types and tests, including end-to-end runs of the demo
bun fmt         # fix the format
bun run demo
```

## License

MIT
