# Before and after pictures

Every option of a picture: a shot without `callouts`. Phones have [their own page](phones.md), and what all shots share is in [the config](config.md).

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

- The servers are yours. Start both versions with their backend and the same data. The tool opens the addresses, and stops if nothing answers at one of them.
- Both sides take each step at the same time. If they come out identical it says so: that usually means both addresses run the same version.
- With one version, `web` is just the address and the notes go in `notes`.
- The picture is at most 980 px wide. GitHub shows it at about 780, and the notes can still be read there.

What `targets.web` takes, besides a plain address:

| Option            | What it does                                                                                             |
| ----------------- | -------------------------------------------------------------------------------------------------------- |
| `before`, `after` | The address of each version                                                                              |
| `url`             | The address, when there is only one version and you need `viewport` or `mobile`                          |
| `viewport`        | The size of the screen: `{ width: 390, height: 780 }`. The one of the config by default                  |
| `mobile`          | Behave as the browser of a phone, with touch and no scrollbars. By default, when it is narrower than 500 |

What each picture takes:

| Option            | What it does                                                                                                                             |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `name`            | File name: `<name>.<target>.png`.                                                                                                        |
| `image`           | An image you already have, instead of running the app. See [Images](#images-you-already-have).                                           |
| `open`            | What goes after the target's address. Without it, the address itself.                                                                    |
| `on`              | The only targets it runs on, like `['web']`. All of them by default.                                                                     |
| `video`           | Write a video of the steps too, with this text on top. See [Video](#a-video-of-the-steps).                                               |
| `steps`           | What to do first. The list is after these tables.                                                                                        |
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

The steps, in order:

| Step                                | What it does                                                                                                               | On phones                       |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| `{ waitFor: at }`                   | Waits until it can be seen                                                                                                 | Yes                             |
| `{ click: at }`                     | Clicks, or touches                                                                                                         | Yes                             |
| `{ fill: at, value }`               | Empties a field and types in it                                                                                            | Yes. Android can't type accents |
| `{ scrollTo: at }`                  | Scrolls until it can be seen                                                                                               | Yes                             |
| `{ drag: { from, to, ms, times } }` | A finger. `from` and `to` are `['38%', '33%']`, `[148, 257]` in px, or the middle of something. 400 ms and once by default | Yes                             |
| `{ wheel: { by, over } }`           | The wheel of a mouse, `by` px down                                                                                         | No                              |

They find things as `at` does, and each one can have a `waitFor` of its own: `{ click: { id: 'new' }, waitFor: '[role="dialog"]' }`. Use `drag` or `wheel` by what the change is about: a page can listen to one and not the other. `drag` needs Chromium.

Never write a step that saves, sends or confirms. It runs against your real app.

## A video of the steps

For a change that is about movement, `video` writes `<name>.<target>.mp4` too, with its text on top:

```ts
video: 'A finger drags the list down three times.',
```

Both sides play at once and start every step together, with a circle where the finger is. When both start out looking the same, the end is shown first, because the first frame is all people see before they press play. It is made for GitHub: as big as it plays there, in H.264, and it tells you if it is over 10 MB or 10 seconds.

Only on the web for now. It needs [ffmpeg](https://ffmpeg.org) on your machine: `brew install ffmpeg` or `apt install ffmpeg`.

## Images you already have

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

- One this tool captured, in `raw/`, for whatever its notes pointed at.
- A screen of a finished [Trazo](https://github.com/sivefunc/trazo) run, on a phone or on the web: `image: { trazo: '.trazo/local', screen: 'home', platform: 'ios' }`. It takes the last run that has it, or the one in `run`. It needs Node 22.13.

## When both versions can't run at once

```sh
npx annotated-screenshots annotate.config.ts --side before
# change the version of the app, and then:
npx annotated-screenshots annotate.config.ts --side after
```

The first run keeps its side, and the second one draws both. It says when the other side was taken.

## What it writes

```
screenshots/
  finger-scroll.web.png              the picture, one for each target
  finger-scroll.web.mp4              its video, if it has one
  raw/finger-scroll.web.before.png   the screen, without notes
  raw/finger-scroll.web.before.json  where each thing was, and when it was taken
```

A picture made from images you already have is just `<name>.png`.

If only a text changed, `--sheets-only` draws it again from `raw/`, without opening the app. If a note points at something else, capture it again.

## What it warns about

The picture is always written. If something could not be avoided, it is printed for each note, and with `--strict` the command fails.

| It says                                                                                                        | What to do                                                                                  |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| its box covers text, its line covers text                                                                      | There was no free way. Crop closer, point at something else, or take a note out             |
| its line looks like an underline                                                                               | The same: it goes right under some words                                                    |
| its color is hard to see there                                                                                 | It is on a photo or a strong color, and it already has a white edge. Look if it can be read |
| its box touches the one of note 2, its line crosses the one of note 2, its line goes through the box of note 2 | Two notes are too close. One picture for each may be clearer                                |
| before and after are the same screen                                                                           | Both addresses may be running the same version                                              |
| nothing moves in the video                                                                                     | The steps didn't do anything, or the change is not about movement                           |
| the video is 12 s long, the video is 14 MB                                                                     | Fewer steps                                                                                 |
