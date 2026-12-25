# AGENTS.md

annotated-screenshots runs an app in two versions, does the same steps on both, and draws numbered notes beside each side.
It works on the web, on an iPhone simulator, on Android, and with images that already exist. It also makes sheets for manuals.
It is a published npm package, and this repo is public.

These rules are for every change, by a person or by an agent.

## Commands

| Command                                     | What it does                                                                             |
| ------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `bun install`                               | Install. Bun 1.5 is pinned in `packageManager`                                           |
| `bunx playwright install chromium`          | The browser that the tests and the drawing use. Once                                     |
| `bun run check`                             | Format, lint, types and every test. About 20 seconds. Run it before each commit          |
| `bun fmt`                                   | Fix the format                                                                           |
| `bun lint`, `bun check --no-script`         | Lint, or types, on their own. Without `--no-script`, Bun runs the `check` script instead |
| `bunx vitest run test/picture/phone`        | Only some tests, by path                                                                 |
| `bun run demo`                              | Draws the sheets of a small page, in `examples/demo/out`                                 |
| `bun run demo:compare`                      | Draws a before and after, and its video, in `examples/compare/out`. Needs `ffmpeg`       |
| `examples/phones/build.sh ios` or `android` | Builds the two versions of the example app, in seconds                                   |
| `bun run site:build`                        | Writes what the website publishes. After a change in `site`, `docs`, `skills` or `place` |
| `bun run site:record`                       | Runs the tool again for the website, and builds it. About 15 seconds                     |

Bun is only for working here. The library and its tests run on Node, 22.12 or newer, so there is no `Bun.*` in `src/`.

## Rules

- Never push to `main`. One branch and one pull request for each change. Only the maintainer merges, publishes to npm and deletes branches.
- Nothing private goes in: no real names, e-mails, company or project names, paths of a computer, or screenshots of real data. Examples and tests use made-up data.
- No new dependency without a reason that is written down. The package installs two, Playwright and tsx.
- A config that works today keeps working. If one can't, the changelog says what to change.
- Never guess for the person who uses it. If a note could point at two things, or at nothing, it is an error that says what is on the screen instead.
- Look at the picture. A passing test says that a file was written, and not that the note points at the right thing.
- The tool never sends, saves or confirms anything in the app, never turns a phone on, and never says yes to a question it wasn't told about.
- No test, example or code path puts the focus on a password field. On a Mac it can lock the keyboard for other programs.

## Where things are

```
src/cli.ts                 the command: reads the options and the config
src/index.ts               run(), and everything that is exported
src/types.ts               the config, and the shots that are sheets
src/capture.ts, sheet.ts, draw.ts, layout.ts    sheets
src/sessions.ts            logging in, for sheets and pictures

src/place/                 where boxes, lines and notes go. Pure: pixels and boxes in, positions out
  pixels.ts                reads and shrinks a PNG, with node:zlib
  ink.ts                   tells text from borders, by their shape
  boxes.ts, lines.ts, margin.ts, colors.ts
  problems.ts              what is still wrong once everything is placed

src/picture/               pictures: before and after
  types.ts                 the config of a picture. Start reading here
  device.ts                what every place where an app runs has to know how to do
  web.ts, in-page.ts       a browser
  phone/                   phone.ts is what both share. android.ts, iphone.ts
    driver.ts              what touches an iPhone: xcode.ts or maestro.ts, over mcp.ts
  elements.ts              finds things in the list of a phone or of Trazo
  targets.ts, capture.ts   runs the steps on each target and keeps raw/
  saved.ts, trazo.ts       images that already exist
  panel.ts, layout.ts, draw.ts    the picture
  recording.ts, video.ts   the video

skills/                    the skill that travels in the package
docs/                      the reference. It goes in the package too
examples/                  demo (sheets), compare (web, images, video), phones
site/                      the website, annotated.joan.engineer. It is not in the package
  annotate.config.ts       the file it shows, line by line
  record.ts                runs it for real, and writes recorded.json and public/pictures
  page/                    content.ts is what it says. index.html, player.js, try.js, more.js
  build.ts                 makes index.html, its Markdown, llms.txt and the copies of docs/
  public/                  what gets published. Only style.css, 404.html and _headers are written by hand
```

### The way of a picture

1. `targets.ts` opens each version: both at once on the web, one after the other on a phone.
2. `capture.ts` does one step on every side, and then the next.
3. Each side gives its image and the boxes of what its notes point at. Both go to `raw/`.
4. `panel.ts` joins the boxes with the texts of the config. That is why `--sheets-only` can draw again without the app.
5. `draw.ts` tries the layouts, asks `place/` where everything goes, and keeps the one with the fewest problems.

To add a place where an app can run, write another `Device` (`device.ts`). To add a way to touch an iPhone, write another `Driver` (`phone/driver.ts`). Nothing else should need to know.

## What was learned the hard way

Read the part you are going to touch.

### Placing

- "0 points covered" is not a good picture. It was true with a note nobody could see, with crossed lines, and with a line that read as an underline. `problems.ts` looks at each thing apart.
- Text is told from borders by shape and not by contrast. By contrast, pale text got struck through.
- The lines are chosen all together. One by one, the picture changed with the order of the notes.
- Before you trust a check of what overlaps, break the code on purpose and see it fail. One of them did not see lines drawn on top of each other.
- Pictures are at most 980 px wide. GitHub shows them at about 780, and the notes have to be read there.

### The web

- What runs inside the page (`in-page.ts`) can't use anything from outside. tsx also adds a helper that doesn't exist there, so `web.ts` puts one.
- A text can be in a closed dialog too. What can be seen goes before an exact text that is hidden.
- `drag` sends touch events, and `wheel` turns the wheel. Never one for the other: a page can listen to one and not the other.
- A drag does not end at the same pixel each time, so a note after one uses `first: true` and not a text.

### Coding agents

- The skill is for all of them, so it names no tool that only one has. Codex, Gemini CLI and others look in `.agents/skills`, and Claude Code in `.claude/skills`.
- Codex runs commands in a sandbox, and on a Mac Chromium can't start there. Before the error said so, Codex drew the picture with ImageMagick and said it was done.
- `codex debug prompt-input hi` shows the skills it found, without calling a model. To see that one is really followed, run `codex exec --approve-for-me` in a folder of its own and ask for a picture without naming the skill. Without that option it has to say that it couldn't, and draw nothing.

### Video

- Each side can take longer than the other. Steps start together, and the one that ends first waits.
- On a slow computer the first look can come after the click, and the last one before its effect. The recorder looks once before the first step, and goes on until nothing moves. CI found this one.

### The website

- It shows nothing that didn't run. The steps, the finger and the first picture come from `site/record.ts`. Where you point at things yourself, the page runs the real `src/place`. After a change in how pictures are drawn, record it again and look at the page.
- It is minimal on purpose. Glass, glow and 3D were tried, and it was too much. Only the notes and the two sides have a color.
- The two chats are the real page of `examples/compare` in an `iframe`, moved as the recording says. The picture is the HTML that `draw.ts` made, so its rules are copied in `style.css`.
- All its text is in the HTML, and JavaScript only shows a part at a time. Search engines and language models read the page without running it.
- A change in `docs/` or in the skill has to go through `bun run site:build`: the site has a copy for language models. CI fails if what is published is not what the sources give.
- `STEPS` in `page/player.js` finds its lines by what they say. If one is not in the file any more, the page stops with an error, and a test sees it.
- `(cd site && cf deploy public)` publishes it, with `--dry-run` to only check. Only the maintainer does it.

### Phones

- The list of what is on the screen and the picture are two questions. It lists, takes the picture and lists again. If something changed, it starts over.
- An iPhone counts in points and Android in px. The scale is the width of the image over the width of the screen in the list.
- An iPhone lists what is under its title bar as if it could be seen. `barsOf` finds the bars. Android only lists what can be seen.
- `xcrun simctl io <id> screenshot -` writes a file named `-`, whatever its help says.
- iOS asks before a link opens an app for the first time, and on a new simulator it takes seconds to ask. Only that question gets a yes (`openButtonOf`).
- `uiautomator` gives up while something on the screen keeps moving, and `adb input text` only knows plain letters.

### Xcode and Maestro

- Xcode's tool is `xcrun mcpbridge`. Its guide comes out with `xcrun agent skills export <folder>`, in `device-interaction`.
- The permission goes to the program that asks, which is `node`. Xcode only asks when a project is opened.
- It cuts what a long field says, so letters can't be counted to erase it. `xcode.ts` erases until the field says it is empty, and "I can't tell" does not count as empty.
- It doesn't escape the quotes inside a text.
- Only one session can use a simulator, and a process that dies keeps it. Ours have the process number in their name, and only those of a dead process are taken over.
- `maestro mcp` stays open. `maestro hierarchy` takes about 15 seconds each time.

## Tests

- Write one where a defect would be silent: where things go, what a list means, what is found. There is no need to test that a file exists.
- `src/place/` is tested with small pictures made in memory (`test/place/scene.ts`).
- The web is tested in a real browser, on `test/picture/app.ts`.
- Phones are tested with stand-ins (`fake-xcode.mjs`, `fake-maestro.mjs`, and a made-up `adb`), and with real lists in `test/picture/phone/lists/`. When a phone does something new, save its list there and test with it.
- A stand-in only knows what we already know. A change to the phones also has to run on a real one.
- A test writes in `tmpdir()` and doesn't clean up. `test/temp.ts` gives the whole run one folder, and deletes it at the end.
- CI runs everything on Node 22, 24 and 26. It has no phones.

### Trying it on a phone

Ask first if the computer isn't yours. Use one phone at a time, and turn off only what you started.

```sh
# iPhone: one of its own, so that nobody else's is touched
id=$(xcrun simctl create annotated-screenshots "iPhone 18 Pro")
xcrun simctl boot "$id" && xcrun simctl bootstatus "$id" -b
examples/phones/build.sh ios
IPHONE=$id bunx tsx src/cli.ts examples/phones/annotate.config.ts --on iphone --strict
DRIVER=maestro IPHONE=$id bunx tsx src/cli.ts examples/phones/annotate.config.ts --on iphone --strict
xcrun simctl shutdown "$id"; xcrun simctl delete "$id"

# Android: read only, so that the emulator stays as it was
emulator -avd <name> -port 5584 -read-only -no-window -no-audio -no-snapshot-save &
examples/phones/build.sh android
ANDROID=emulator-5584 bunx tsx src/cli.ts examples/phones/annotate.config.ts --on android --strict
adb -s emulator-5584 emu kill
```

Then open `examples/phones/out` and look.

## Writing

- English, plain and short. One idea for each sentence. No em dashes, and no bold inside a list.
- Say what something does and why. A comment is for what the code can't say, like what went wrong before.
- An error says what happened, where, and what to do about it.
- Every option goes in `docs/`. The README stays short: what it makes, how to start, and where the rest is. Run what you write in it.
- Images and links of the README are absolute, because npm shows it too.
- `docs/banner.png` is `docs/banner/banner.svg` drawn by a browser. The text is in the SVG.

## Commits and pull requests

- Conventional Commits: `feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `style:`.
- The pull request says what changed and why, what was checked and how, and what was not. With a picture, if something visible changed.
- Merges keep the commits. The pictures of the pull requests point at them.

## Publishing

Only the maintainer does it.

1. Set the version in `package.json` and write its part of `CHANGELOG.md`, in the pull request.
2. Try it as a stranger: `npm pack`, install the `.tgz` in an empty folder with `npm init -y`, and run a config there with `npx`.
3. Once it is merged and `main` passes, `npm publish`. It runs `bun run check` first.
