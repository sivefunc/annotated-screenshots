# Config

What every shot shares. What each one takes is in [pictures](pictures.md) and [sheets](sheets.md).

| Option                 | Default               | What it does                                                                                     |
| ---------------------- | --------------------- | ------------------------------------------------------------------------------------------------ |
| `baseUrl`              |                       | What relative `url`s are resolved against.                                                       |
| `outDir`               |                       | Where everything is written, relative to the config file.                                        |
| `viewport`             | `1440×900`            | The screen size of every shot.                                                                   |
| `deviceScaleFactor`    | `2`                   | Keeps text sharp when a sheet is printed or zoomed.                                              |
| `locale`, `timezoneId` | the system's          | Dates and times as your users see them.                                                          |
| `displayDomain`        | `baseUrl`'s host      | What the window's address bar reads.                                                             |
| `hide`                 |                       | Selectors hidden before capturing, like a dev-mode badge or a cookie banner.                     |
| `beforeShot`           |                       | `(page, shot) => Promise<void>`, run on every page before the steps.                             |
| `sessions`             |                       | Named ways to log in. See [Sessions](#sessions).                                                 |
| `targets`              |                       | Where the app runs, for [pictures](pictures.md).                                                 |
| `clock`                |                       | The time the page believes it is, so that both sides show the same one: `'2026-01-15T09:41:00'`. |
| `timeout`              | `15000`               | How long a picture waits for something to show up, in ms.                                        |
| `browser`              | Playwright's Chromium | `executablePath`, `channel` or `headless`.                                                       |
| `labels`               | in English            | The texts of the drawing: `closeUp`, `before`, `after` and `end`.                                |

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
