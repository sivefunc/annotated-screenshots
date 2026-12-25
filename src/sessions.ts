/** Logging in, and what every browser page of a run is created with. */
import { resolve } from 'node:path';

import type { Browser, BrowserContext, Page } from 'playwright';

import type { Config, Session } from './types.js';

type StorageState = Awaited<ReturnType<BrowserContext['storageState']>>;

export const DEFAULT_VIEWPORT = { width: 1440, height: 900 };

/** Sessions resolve once per run: a login form filled 30 times would hit most apps' rate limits. */
export class Sessions {
  private readonly saved = new Map<string, Promise<StorageState>>();

  constructor(
    private readonly browser: Browser,
    private readonly config: Config,
    private readonly baseDir: string,
  ) {}

  private definition(name: string): Session {
    const session = this.config.sessions?.[name];
    if (session === undefined) throw new Error(`there is no session named "${name}" in the config`);
    return session;
  }

  /** What the browser context is created with. A login is for one address: the other version of the app needs its own. */
  async contextState(
    name: string | undefined,
    url = this.config.baseUrl,
  ): Promise<string | StorageState | undefined> {
    if (name === undefined) return undefined;
    const session = this.definition(name);
    if ('storageState' in session) return resolve(this.baseDir, session.storageState);
    if ('login' in session) {
      const key = `${name} ${url ?? ''}`;
      let state = this.saved.get(key);
      if (state === undefined) {
        state = this.logIn((page) => session.login(page, url === undefined ? {} : { url }));
        this.saved.set(key, state);
        // A failed login is not kept: the next shot tries again.
        state.catch(() => this.saved.delete(key));
      }
      return state;
    }
    return undefined;
  }

  /** What runs on every new context. */
  async prepare(name: string | undefined, context: BrowserContext): Promise<void> {
    if (name === undefined) return;
    const session = this.definition(name);
    if ('prepare' in session) await session.prepare(context);
  }

  private async logIn(login: (page: Page) => Promise<void>): Promise<StorageState> {
    const context = await this.browser.newContext(contextOptions(this.config));
    try {
      await login(await context.newPage());
      return await context.storageState();
    } finally {
      await context.close();
    }
  }
}

export function contextOptions(config: Config): Parameters<Browser['newContext']>[0] {
  return {
    viewport: config.viewport ?? DEFAULT_VIEWPORT,
    deviceScaleFactor: config.deviceScaleFactor ?? 2,
    ...(config.locale === undefined ? {} : { locale: config.locale }),
    ...(config.timezoneId === undefined ? {} : { timezoneId: config.timezoneId }),
  };
}
