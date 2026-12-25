# Sheets

A shot with `callouts` is a sheet: the whole screen with an area highlighted, that area up close with numbers, and a legend. It is made for a manual.

![A sheet: the whole screen on the left with the dialog highlighted, the dialog up close on the right with four numbered callouts and a legend](https://raw.githubusercontent.com/sivefunc/annotated-screenshots/main/docs/example.png)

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

## How a sheet is built

1. The page loads, logged in if the shot names a session.
2. The steps run: click, fill a search box, scroll inside a panel.
3. Every callout is measured. The close-up is the union of the callouts, plus `include`, plus `padding`. It is never picked by hand, so the image shows exactly what the legend talks about.
4. Callouts are numbered in reading order, top to bottom and left to right, whatever order they have in the config.
5. The lines go around the text of the screenshot, and never cross each other. When a line can't get to the middle of what it points at, that gets an outline.
6. Whatever could not be avoided, like a line that covers a word, is printed for each note. With `--strict` it makes the command fail.

A shot fails with a clear message when a selector matches nothing, when a step never shows what it waits for, or when a callout lands outside the close-up (usually a selector that matched the same text somewhere else).

## Options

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
