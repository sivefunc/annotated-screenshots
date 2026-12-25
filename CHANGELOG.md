# Changelog

## 0.3.0

- An iPhone needs nothing but Xcode 27. It touches the screen with what Xcode brings, in about half the time.
- Maestro is still there, for an older Xcode: `driver: 'maestro'` in the target of the iPhone. It used to be the only way, so a config from 0.2 that has no Xcode 27 needs that line.
- The question iOS asks the first time a link opens an app is answered on a new simulator too, where it takes longer to come. No other question is.
- A field with a long text is really emptied before typing in it.
- The skill works with Codex, Gemini CLI, Cursor and the other agents that read `SKILL.md`, and the README says how to add it to each one.
- In the sandbox of a coding agent, where a browser can't start, the error says so and what to do.
- A website, [annotated.joan.engineer](https://annotated.joan.engineer), where you can watch a config run line by line and point at things yourself.

## 0.2.1

- A `{ text }` takes what can be seen before something hidden that says exactly the same. A button that said "+ New location" was not found while a closed dialog had the title "New location".
- The README starts with what the tool makes, and its reference is now in `docs/`, inside the package too.

## 0.2.0

- Pictures of the app before and after a change, with notes beside each side. A shot without `callouts` is one. See "Before and after a change" in the README.
- They run on the web, on Android with only `adb`, and on an iPhone simulator with Maestro.
- They can be made from images you already have, or from a finished Trazo run.
- `video` writes a video of the steps too, with both sides playing at once.
- `--side before` and `--side after`, for apps that can't run twice at once. `--on iphone`, for phones that can't be on at the same time.
- The lines and the frame of a sheet go around the text of the screenshot. A line used to be able to strike it through.
- What could not be avoided is printed, note by note. `--strict` makes it an error.
- An unknown option in the command is now an error. It used to be ignored.
- New options in the config: `targets`, `clock`, `timeout`, and the texts `before`, `after` and `end` in `labels`.
- A skill for coding agents, in `skills/`.

Configs from 0.1.0 work as they are.

## 0.1.0

- Sheets: the whole screen, a close-up with numbered callouts, and a legend.
