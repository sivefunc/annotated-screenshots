/**
 * Talks to `maestro mcp`, the only thing here that can touch an iPhone and say
 * where everything is on it. It is one program that stays open: starting
 * Maestro for each question takes about 15 seconds.
 */
import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const TIMEOUT = 120_000;
const TOOLS = ['run', 'inspect_screen'];

type Answer = { id?: number; result?: unknown; error?: { message?: string } };
type Waiting = { resolve: (value: unknown) => void; reject: (error: Error) => void };

function maestroCommand(): string {
  const written = process.env['MAESTRO_BIN'];
  if (written !== undefined) return written;
  const usual = join(homedir(), '.maestro', 'bin', 'maestro');
  return existsSync(usual) ? usual : 'maestro';
}

export class Maestro {
  private readonly waiting = new Map<number, Waiting>();
  private count = 0;

  private constructor(
    private readonly process: ChildProcessWithoutNullStreams,
    private readonly device: string,
  ) {
    const fail = (error: Error): void => {
      for (const { reject } of this.waiting.values()) reject(error);
      this.waiting.clear();
    };
    process.on('error', () => {
      fail(
        new Error('an iPhone needs Maestro, and Java: https://docs.maestro.dev/getting-started'),
      );
    });
    process.on('close', () => fail(new Error('Maestro stopped')));
    process.stdin.on('error', () => undefined);
    // One answer per line. What isn't JSON is a notice for people.
    createInterface(process.stdout).on('line', (line) => {
      if (!line.startsWith('{')) return;
      const answer = JSON.parse(line) as Answer;
      const waiting = answer.id === undefined ? undefined : this.waiting.get(answer.id);
      if (answer.id === undefined || waiting === undefined) return;
      this.waiting.delete(answer.id);
      if (answer.error === undefined) waiting.resolve(answer.result);
      else waiting.reject(new Error(answer.error.message ?? 'Maestro failed'));
    });
  }

  static async start(
    device: string,
    [command = maestroCommand(), ...args]: string[] = [maestroCommand(), 'mcp', '--no-viewer'],
  ): Promise<Maestro> {
    const env = {
      ...process.env,
      MAESTRO_CLI_NO_ANALYTICS: '1',
      MAESTRO_DISABLE_UPDATE_CHECK: 'true',
    };
    const maestro = new Maestro(spawn(command, args, { env }), device);
    try {
      await maestro.ask('initialize', {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'annotated-screenshots', version: '0' },
      });
      maestro.send({ method: 'notifications/initialized' });
      const { tools = [] } = (await maestro.ask('tools/list', {})) as {
        tools?: { name: string }[];
      };
      const missing = TOOLS.filter((tool) => !tools.some(({ name }) => name === tool));
      if (missing.length > 0) {
        throw new Error(
          `this Maestro doesn't have ${missing.join(' and ')}: it takes 2.13 or a later 2.x`,
        );
      }
      return maestro;
    } catch (error) {
      await maestro.close();
      throw error;
    }
  }

  private send(message: Record<string, unknown>): void {
    this.process.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  }

  private async ask(method: string, params: unknown): Promise<unknown> {
    const id = ++this.count;
    let timer: NodeJS.Timeout | undefined;
    try {
      return await new Promise((resolve, reject) => {
        this.waiting.set(id, { resolve, reject });
        timer = setTimeout(() => reject(new Error(`Maestro didn't answer ${method}`)), TIMEOUT);
        this.send({ id, method, params });
      });
    } finally {
      clearTimeout(timer);
      this.waiting.delete(id);
    }
  }

  private async call(name: string, args: Record<string, unknown> = {}): Promise<string> {
    const { content = [], isError } = (await this.ask('tools/call', {
      name,
      arguments: { device_id: this.device, ...args },
    })) as { content?: { type: string; text?: string }[]; isError?: boolean };
    const text = content.map((part) => part.text ?? '').join('\n');
    // A flow that failed can come back as an answer like any other.
    const failure = /^\s*\{/.test(text)
      ? (JSON.parse(text) as { success?: boolean; error?: string; message?: string })
      : {};
    if (isError === true || failure.success === false) {
      throw new Error(failure.error ?? failure.message ?? text);
    }
    return text;
  }

  /** Runs some Maestro commands. */
  async run(app: string, commands: object[]): Promise<void> {
    // JSON is YAML too, and it needs no care with quotes.
    const flow = commands.map((command) => `- ${JSON.stringify(command)}`).join('\n');
    await this.call('run', { yaml: `appId: ${app}\n---\n${flow}\n` });
  }

  async inspect(): Promise<string> {
    return this.call('inspect_screen');
  }

  async close(): Promise<void> {
    this.process.stdin.end();
    this.process.kill();
    return Promise.resolve();
  }
}
