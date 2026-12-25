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

The steps are `{ waitFor }`, `{ click }`, `{ fill, value }`, `{ scrollTo }`, `{ drag }` and `{ wheel }`. They take anything `at` does, and each one can have a `waitFor` of its own: `{ click: { id: 'new' }, waitFor: '[role="dialog"]' }`. `drag` is a finger and `wheel` is the wheel of a mouse, and never one for the other: a page can listen to one and not the other. `drag` needs Chromium.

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
