# iPhone and Android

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

- `open` goes after `url`, so the app has to open its screens with links: `example://chat?messages=60`.
- A phone holds one version at a time. Each build is installed over the other one, with its data as it was. With no builds, it uses what is installed: run it with `--side before`, change the version, and run it with `--side after`.
- Only one phone can be on at a time? `--on iphone`, and then `--on android`.
- `{ id }` is React Native's `testID`, or a native id. The box of a `{ text }` goes around the bubble it is in when the bubble has an id too.
- To try it: `examples/phones` has a small chat for each phone, in one file each. `./build.sh` builds its two versions with what Xcode and Android's SDK bring.
- It never turns a phone on, never picks one for you, and refuses a real Android phone unless its target says `physical: true`. The status bar shows 9:41 while it works, and then goes back to how it was.

| To shoot | It needs                                                                                                 |
| -------- | -------------------------------------------------------------------------------------------------------- |
| Android  | `adb`, from Android's own tools. It can't type accents, or list a screen that never stops moving.        |
| iPhone   | A simulator and Xcode 27. With an older Xcode, [Maestro](https://maestro.dev) 2.13 or later and Java 17. |

What each phone takes:

| Option            | What it is                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------ |
| `device`          | The name or the id of the simulator, or the name that `adb devices` gives. It has to be on |
| `app`             | The app to close and open again before each picture: `com.example.chat`                    |
| `url`             | How its links begin: `example://`                                                          |
| `before`, `after` | The build of each version, `.app` or `.apk`                                                |
| `driver`          | Only on an iPhone. `'xcode'` or `'maestro'`, see below                                     |
| `physical`        | Only on Android. `true` allows a real phone                                                |

To try it with the example of this repo:

```sh
examples/phones/build.sh ios
IPHONE="iPhone 18 Pro" bunx tsx src/cli.ts examples/phones/annotate.config.ts --on iphone
```

## How it touches an iPhone

Android's `adb` can do everything. Apple's `simctl` installs the app, opens the link and takes the picture, but it can't touch the screen or say where anything is. For that there are two ways, and `driver` picks one:

```ts
iphone: {
  device: 'iPhone 18 Pro',
  app: 'com.example.chat',
  url: 'example://',
  driver: 'maestro', // 'xcode' if you leave it out
},
```

| `driver`  | What it needs                      | The example in this repo |
| --------- | ---------------------------------- | ------------------------ |
| `xcode`   | Xcode 27. Nothing to install       | 27 seconds               |
| `maestro` | Maestro 2.13 or later, and Java 17 | 53 seconds               |

Both find the same things and do the same steps.

### The permission of Xcode

The first time, Xcode asks on your screen if it can be used. Say yes, and it goes on by itself.

- It gives the permission to Node, and not only to this tool: any program that runs on Node could then use Xcode's tools. If you don't want that, use `driver: 'maestro'`.
- Xcode only asks when a project is opened, so it gets an empty one, which is deleted right after.
- To see who has permission: `xcrun mcp-server status`. To take it all back: `sudo xcrun mcp-server clear-permissions`.
- It works with Xcode closed if its windowless mode is on: `sudo xcrun mcp-server enable`. If it is off, open Xcode first.

Only one program can use a simulator this way at a time. If a run is cut halfway, the next one takes the simulator back.

## When something goes wrong

| It says                                                      | What to do                                                                                            |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| "iPhone 18 Pro" is off, there is no "emulator-5554" on       | Turn it on. The tool never does                                                                       |
| 2 simulators named "iPhone 18 Pro" are on                    | Write the id of one in `device`. The error gives them                                                 |
| the id "messages" never showed up. On it now: …              | What it lists is what is on the screen. If it is the home screen, the app closed or the link is wrong |
| is on the screen 3 times                                     | Write something only one has, or `first: true`                                                        |
| the keyboard is up                                           | End the steps touching something that closes it                                                       |
| the screen doesn't stop moving, something on it keeps moving | An animation that never ends, like a spinner. Wait for what comes after it                            |
| "x" was typed in the id "field", and it says "y"             | The field changes what is typed, or there was something in it that can't be erased                    |
| Touching a simulator needs Xcode 27 or newer                 | Update Xcode, or write `driver: 'maestro'`                                                            |
| Xcode has not given permission                               | Run it again and say yes on the screen                                                                |
| something else is using this simulator through Xcode         | Another program or another run has it. Wait for it, or use another simulator                          |
