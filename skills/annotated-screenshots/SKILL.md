---
name: annotated-screenshots
description: Use when a pull request, an issue or a manual needs a picture or a short video of an app, such as before and after a visual change, a bug that shows on screen, or a screen with numbered notes. Works on the web, iPhone, Android, and with images that already exist.
---

# Annotated screenshots

The `annotated-screenshots` tool finds the elements, takes the screens and places the notes. This is what it can't do: decide what is worth showing, and make sure that it is true.

If the project doesn't have it: `npm install --save-dev annotated-screenshots` and `npx playwright install chromium`.

Every option is in `node_modules/annotated-screenshots/docs/`: read `pictures.md` before writing a config, and `phones.md` if it is for a phone.

## Steps

1. **Decide what to make.**
   - Something looks different: a picture.
   - Something moves differently: a video, and the picture that comes with it.
   - The change is a number (time, size, px): a table.
   - Nothing visible changes: nothing.
2. **Write the claim in one sentence.** "A finger didn't scroll the list, and now it does." If it takes two sentences, it is two pictures. A detail that shows in the same picture gets a note there, not a picture of its own.
3. **Find or make a screen that a link can open**, with made-up data that never changes: fixed names, dates and times. State comes from the link or from a step, never from a timer.
4. **Run both versions**: the code before the change, untouched, and the code with it. Use ports nobody else is using. Then prove which is which (see below).
5. **Write one config and run it with `--strict`.** Crop to what matters: a whole laptop screen comes out too small to read.
6. **Fix what it reports.** Then open the image and look at it at 780 px wide, which is how GitHub shows it.
7. **Try to prove each note wrong**, looking only at the picture: true, false, or can't be told from here. Rewrite or remove what isn't true.
8. **Show it to whoever asked, and publish only after they agree.** With several, publish one first and look at it on the page, signed out.

## The config

```ts
import { defineConfig } from 'annotated-screenshots';

export default defineConfig({
  outDir: 'screenshots',
  targets: {
    web: { before: 'http://localhost:4310/', after: 'http://localhost:4311/' },
  },
  shots: [
    {
      name: 'finger-scroll',
      open: 'chat?messages=60',
      steps: [
        { waitFor: { id: 'messages' } },
        { drag: { from: ['38%', '33%'], to: ['38%', '73%'], times: 3 } },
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

```sh
npx annotated-screenshots annotate.config.ts --strict
npx annotated-screenshots annotate.config.ts --sheets-only   # only a text changed
```

- **Run it outside of your sandbox, if you have one**, and ask for permission the first time. It opens a browser and talks to your servers and phones, and a sandbox like the one of Codex doesn't allow that.
- If it can't run, say so and stop. Don't draw the picture with something else: then nothing checks where the notes point.
- Prefer `{ id }` and `{ text }` to numbers. Numbers are for images that already exist: measure them on the image at full size, never by eye on a small one.
- `drag` is a finger and `wheel` is a mouse. Use the one the bug is about.
- Only one version can run at a time: `--side before`, change the version, `--side after`.

## Before trusting a capture

- **Which version is each side running?** Look for something only the new code has: `curl -s http://localhost:4310/ | grep -c 'the new text'` has to give 0 before and 1 or more after. If the page is built in the browser, look in its script. A server left over from another session, or an old build, looks exactly like "the fix doesn't work".
- **Same data, same clock, same steps, from a cold start** on both sides.
- **An empty field looks full** when it has gray example text. Say in the note that it is empty.
- **Nothing in the way:** a loading screen, a keyboard, a cookie banner, a development error bar.
- **"It finished" is not "it worked".** Is the file new? Does it show the screen you meant?
- **The change seems to break something else?** Run the untouched version on the same device first. It may have been like that.

## Notes

- One fact each, 9 words or fewer, that can be understood without the others.
- Say what is seen: "The last message is still here", and not "scrolling is broken".
- No "always", "never" or "only", unless it was measured.
- A number only if it was read in that same run.
- 1 to 3 notes on each side. More than that is another picture.
- A picture shows one moment. "Save is off with no name" can be seen, and "until there is a name" can't.

## Video

- 3 to 7 seconds, and one claim.
- Watch it once in full, and look at the first frame: it is all people see before they press play.
- The text goes on top. The player's bar covers the bottom.

## Phones

- They need the simulator or the emulator to be on. **Ask before starting one**, use one at a time with `--on iphone` or `--on android`, and turn off only what you started.
- Never use a real phone unless you were told which one.
- The app needs links that open its screens, and ids on what the notes point at: `testID` in React Native.
- Android's `adb` can't type accents.
- An iPhone needs Xcode 27, and the first time Xcode asks for permission on the screen: tell the person before running it. With an older Xcode, `driver: 'maestro'`.

## Publishing

- Nothing private in the picture or in the text around it: real names, e-mails, tokens, internal addresses, paths of this machine.
- In a repository of yours, upload the image to the pull request itself instead of committing it.
- In someone else's, follow what they ask of contributions. Upload it in a draft pull request on your fork, close it, and use those links.
- Under the picture, write how it was made: which versions, which browser or device, and what was not checked.
