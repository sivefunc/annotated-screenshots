# annotated-screenshots

Describe the screens of a web app in one file and get annotated screenshots back. Each shot becomes a sheet with the whole screen, the area you care about highlighted on it, and a close-up with numbered callouts and their legend.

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

## How a shot is built

1. The page loads, logged in if the shot names a session.
2. The steps run: click, fill a search box, scroll inside a panel.
3. Every callout is measured. The close-up is the union of the callouts, plus `include`, plus `padding`. It is never picked by hand, so the image shows exactly what the legend talks about.
4. Callouts are numbered in reading order, top to bottom and left to right, whatever order they have in the config.
5. The lines go around the text of the screenshot, and never cross each other. When a line can't get to the middle of what it points at, that gets an outline.
6. Whatever could not be avoided, like a line that covers a word, is printed for each note. With `--strict` it makes the command fail.

A shot fails with a clear message when a selector matches nothing, when a step never shows what it waits for, or when a callout lands outside the close-up (usually a selector that matched the same text somewhere else).

## Config

| Option                 | Default               | What it does                                                                 |
| ---------------------- | --------------------- | ---------------------------------------------------------------------------- |
| `baseUrl`              |                       | What relative `url`s are resolved against.                                   |
| `outDir`               |                       | Where everything is written, relative to the config file.                    |
| `viewport`             | `1440×900`            | The screen size of every shot.                                               |
| `deviceScaleFactor`    | `2`                   | Keeps text sharp when a sheet is printed or zoomed.                          |
| `locale`, `timezoneId` | the system's          | Dates and times as your users see them.                                      |
| `displayDomain`        | `baseUrl`'s host      | What the window's address bar reads.                                         |
| `hide`                 |                       | Selectors hidden before capturing, like a dev-mode badge or a cookie banner. |
| `beforeShot`           |                       | `(page, shot) => Promise<void>`, run on every page before the steps.         |
| `sessions`             |                       | Named ways to log in. See below.                                             |
| `browser`              | Playwright's Chromium | `executablePath`, `channel` or `headless`.                                   |
| `labels.closeUp`       | `Close-up`            | The text on the highlighted area and above the close-up.                     |

Each shot:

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
