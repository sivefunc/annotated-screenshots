# iPhone and Android

The same shot runs on phones too. Add where they are, and each one gets its own picture, with both versions:

![The same three drags on an iPhone, before and after](iphone.png)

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
