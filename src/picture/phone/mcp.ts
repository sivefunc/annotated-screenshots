/**
 * A program that takes orders as MCP: one JSON per line, in and out. Maestro and
 * Xcode both do. It stays open: starting one for each question takes seconds.
 */
import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

const TIMEOUT = 120_000;

type Answer = { id?: number; result?: unknown; error?: { message?: string } };
type Waiting = { resolve: (value: unknown) => void; reject: (error: Error) => void };

export type ToolAnswer = { text: string; isError: boolean };

export type McpOptions = {
  /** What the program is called in the errors. */
  name: string;
  /** The program, and what it takes. */
  command: string[];
  env?: Record<string, string>;
  /** What to say when the program is not there. */
  missing: string;
};

export class Mcp {
  private readonly waiting = new Map<number, Waiting>();
  private count = 0;

  private constructor(
    private readonly process: ChildProcessWithoutNullStreams,
    private readonly name: string,
    missing: string,
  ) {
    let complaint = '';
    const fail = (error: Error): void => {
      for (const { reject } of this.waiting.values()) reject(error);
      this.waiting.clear();
    };
    process.on('error', () => fail(new Error(missing)));
    process.stderr.on('data', (data: Buffer) => (complaint = data.toString().trim()));
    process.on('close', () => {
      fail(new Error(`${name} stopped${complaint === '' ? '' : `: ${complaint}`}`));
    });
    process.stdin.on('error', () => undefined);
    // What isn't JSON is a notice for people.
    createInterface(process.stdout).on('line', (line) => {
      if (!line.startsWith('{')) return;
      const answer = JSON.parse(line) as Answer;
      const waiting = answer.id === undefined ? undefined : this.waiting.get(answer.id);
      if (answer.id === undefined || waiting === undefined) return;
      this.waiting.delete(answer.id);
      if (answer.error === undefined) waiting.resolve(answer.result);
      else waiting.reject(new Error(answer.error.message ?? `${name} failed`));
    });
  }

  static async start({ name, command, env, missing }: McpOptions): Promise<Mcp> {
    const [program = '', ...args] = command;
    const mcp = new Mcp(spawn(program, args, { env: { ...process.env, ...env } }), name, missing);
    try {
      await mcp.ask('initialize', {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'annotated-screenshots', version: '0' },
      });
      mcp.send({ method: 'notifications/initialized' });
      return mcp;
    } catch (error) {
      mcp.close();
      throw error;
    }
  }

  private send(message: Record<string, unknown>): void {
    this.process.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  }

  private async ask(method: string, params: unknown, timeout = TIMEOUT): Promise<unknown> {
    const id = ++this.count;
    let timer: NodeJS.Timeout | undefined;
    try {
      return await new Promise((resolve, reject) => {
        this.waiting.set(id, { resolve, reject });
        timer = setTimeout(() => {
          reject(new Error(`${this.name} didn't answer in ${timeout / 1000} seconds`));
        }, timeout);
        this.send({ id, method, params });
      });
    } finally {
      clearTimeout(timer);
      this.waiting.delete(id);
    }
  }

  /** The ones of these tools that the program doesn't have. */
  async lacks(needed: string[]): Promise<string[]> {
    const { tools = [] } = (await this.ask('tools/list', {})) as { tools?: { name: string }[] };
    return needed.filter((tool) => !tools.some(({ name }) => name === tool));
  }

  async call(name: string, args: Record<string, unknown>, timeout?: number): Promise<ToolAnswer> {
    const { content = [], isError = false } = (await this.ask(
      'tools/call',
      { name, arguments: args },
      timeout,
    )) as { content?: { text?: string }[]; isError?: boolean };
    return { text: content.map((part) => part.text ?? '').join('\n'), isError };
  }

  close(): void {
    this.process.stdin.end();
    this.process.kill();
  }
}
