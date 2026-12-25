import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { launchBrowser } from '../src/capture.js';

/** What Chromium wrote when Codex ran the tool in its sandbox, on a Mac. */
const IN_A_SANDBOX =
  '[1225/181940.757403:FATAL:base/apple/mach_port_rendezvous_mac.cc:159] Check failed: kr == KERN_SUCCESS. bootstrap_check_in org.chromium.Chromium.MachPortRendezvousServer.54221: Permission denied (1100)';

describe('a browser that does not start', () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'annotated-browser-'));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  /** A browser that only says this and closes. */
  async function errorOf(says: string): Promise<string> {
    const executablePath = join(dir, 'browser.sh');
    writeFileSync(executablePath, `#!/bin/sh\necho '${says}' >&2\nexit 1\n`);
    chmodSync(executablePath, 0o755);
    const config = { outDir: '', shots: [], browser: { executablePath } };
    return launchBrowser(config).then(
      () => 'it started',
      (error: unknown) => String(error),
    );
  }

  it('says that it is the sandbox, and what to do', async () => {
    const error = await errorOf(IN_A_SANDBOX);
    expect(error).toContain('outside of the sandbox');
    expect(error).toContain('Permission denied (1100)');
    expect(error.split('\n').length).toBeLessThan(5);
  });

  it('leaves any other error as it is', async () => {
    const error = await errorOf('error while loading shared libraries: libnss3.so');
    expect(error).toContain('libnss3.so');
    expect(error).not.toContain('sandbox of');
  });
});
