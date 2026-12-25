# annotated-screenshots

> Write one file. Get a picture of your app before and after a change, with numbered notes beside each side. For the web, iPhone and Android.

Write once what to open, what to do and what to say. The tool runs your app without the change and with it, and draws the picture.

![Two phone screens side by side. Before, three drags leave the last message where it was. After, they bring older messages in](https://annotated.joan.engineer/pictures/web.webp)

## Start

```sh
npm i -D annotated-screenshots
npx playwright install chromium
```

Start your app twice, without the change and with it. Then write `annotate.config.ts` and run `npx annotated-screenshots annotate.config.ts`. This one gave the picture above:

```ts
import { defineConfig } from 'annotated-screenshots';

export default defineConfig({
  outDir: 'screenshots',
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
        {
          drag: {
            from: ['38%', '33%'],
            to: ['38%', '73%'],
            times: 3,
          },
        },
      ],
      before: [
        {
          at: { text: 'See you at six!' },
          note: 'Three drags. The list **did not move.**',
        },
      ],
      after: [
        {
          at: { id: 'message', first: true },
          note: 'Three drags. **Older messages** came in.',
        },
      ],
    },
  ],
});
```

## What each line does

1. **Your app, without the change.** You start it, with its data. The tool only opens the address. When it ran: localhost:4310 answers.
2. **And your app with it.** Your branch, running at the same time on another port. When it ran: localhost:4311 answers.
3. **Both open the same screen.** It goes at the end of each address, so the two sides start equal. When it ran: /chat?messages=60 on both.
4. **Nothing happens until it is there.** Without this, the picture could be of a loading screen. When it ran: "messages" is on both.
5. **The same steps on both, at once.** A finger drags the list down three times, with real touch events. When it ran: before moved 0 px, after moved 1014 px.
6. **Say what to look at.** It finds the message by its text. Nobody measures pixels. When it ran: "See you at six!" is at 12, 663.
7. **And on the other side.** "first" takes the top message, whichever it is after the drag. When it ran: the first message is at 12, 81.
8. **That is the picture.** It goes in your pull request. When the app changes, run the file again. When it ran: screenshots/finger-scroll.web.png.

## How the notes find their place

The tool reads the pixels of the screen and tells text from borders by their shape. It tries every straight line out of each box and every line with one turn, and keeps the ones that cover no text and don't cross. What can't be avoided is reported, note by note. On https://annotated.joan.engineer/ you can point at things yourself and watch it.

## What else it makes

### On an iPhone

The shot stays as it was. The tool installs one build, does the steps, and then the other. Needs Xcode 27 and a simulator that is on. With an older Xcode, Maestro.

```ts
targets: {
  iphone: {
    device: 'iPhone 18 Pro',
    app: 'com.example.chat',
    url: 'example://',
    before: 'builds/before.app',
    after: 'builds/after.app',
  },
},
```

### On Android

Put it next to the others, and one run gives a picture for each place. Needs adb, and nothing else.

```ts
targets: {
  android: {
    device: 'emulator-5554',
    app: 'com.example.chat',
    url: 'example://',
    before: 'builds/before.apk',
    after: 'builds/after.apk',
  },
},
```

### As a video

For a change that is about movement. Both sides start each step together. Needs ffmpeg.

```ts
{
  name: 'finger-scroll',
  open: 'chat?messages=60',
  steps: [
    { waitFor: { id: 'messages' } },
    { drag: { from, to, times: 3 } },
  ],
  video: 'A finger drags the list down three times.',
}
```

### From images you have

You already took the pictures? It only adds the notes. Needs no server, no phone and no steps.

```ts
{
  name: 'save-button',
  image: {
    before: 'old-form.png',
    after: 'new-form.png',
  },
  before: [{ at: save, note: 'Save is **on**…' }],
  after: [{ at: save, note: 'Save is **off**…' }],
}
```

### A page for a manual

The whole screen, a close-up and a legend. When the app changes, the manual does too. Needs the same as the web: Chromium.

```ts
{
  name: 'new-location-form',
  title: 'The new location form',
  url: 'index.html',
  steps: [{ click: '#new-location' }],
  include: ['[role="dialog"]'],
  callouts: [
    { selector: '#name', text: 'The name…' },
    { selector: '#city', text: 'The city…' },
  ],
}
```

## With a coding agent

`npx skills add sivefunc/annotated-screenshots` adds its skill to Claude Code, Codex, Gemini CLI, Cursor and others: when a picture is worth it, and how to check it before you send it.
