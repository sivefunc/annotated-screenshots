/** Runs `adb` and `xcrun`. The tests give the phones another one. */
import { execFile } from 'node:child_process';

export type Shell = (command: string, args: string[], timeout?: number) => Promise<Buffer>;

export const shell: Shell = (command, args, timeout = 60_000) =>
  new Promise((resolve, reject) => {
    const options = { timeout, maxBuffer: 256 * 1024 * 1024, encoding: 'buffer' } as const;
    execFile(command, args, options, (error, stdout, stderr) => {
      if (error === null) resolve(stdout);
      else if (error.code === 'ENOENT') reject(new Error(`\`${command}\` is not installed`));
      else reject(new Error(stderr.toString().trim() || error.message));
    });
  });
