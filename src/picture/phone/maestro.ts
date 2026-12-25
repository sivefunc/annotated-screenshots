/** Drives an iPhone with `maestro mcp`. It needs Maestro, and Java. */
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import type { Element } from '../elements.js';
import { type Driver, type DriverOptions, NOISE, type Point } from './driver.js';
import { Mcp } from './mcp.js';

const TOOLS = ['run', 'inspect_screen'];

type Node = Record<string, unknown>;

/**
 * What Maestro's `inspect_screen` answers, as elements. It shortens its names,
 * and says how in the same answer.
 */
export function parseInspection(json: string): Element {
  const { ui_schema: schema, elements } = JSON.parse(json) as {
    ui_schema?: { abbreviations?: Record<string, string> };
    elements?: Node | Node[];
  };
  const short = new Map(
    Object.entries(schema?.abbreviations ?? {}).map(([abbreviation, name]) => [name, abbreviation]),
  );
  const read = (node: Node, name: string): string | undefined => {
    const value = node[short.get(name) ?? name];
    return typeof value === 'string' && value.trim() !== '' ? value : undefined;
  };
  const elementOf = (node: Node): Element => {
    const children = node[short.get('children') ?? 'children'];
    const element: Element = {
      children: Array.isArray(children) ? (children as Node[]).map(elementOf) : [],
    };
    const label = read(node, 'accessibilityText');
    const text = read(node, 'text');
    // The `text` of a switch is how it is ("off"), and it says so twice. Its name is the label.
    const isState = text !== undefined && text === read(node, 'value');
    const says =
      (isState ? label : undefined) ??
      text ??
      label ??
      read(node, 'value') ??
      // What an empty field asks for.
      read(node, 'hintText');
    const id = read(node, 'resource-id');
    const bounds = /^\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]$/.exec(read(node, 'bounds') ?? '');
    if (id !== undefined) element.id = id;
    if (id === 'inputView' || id?.startsWith('UIKeyboardLayout') === true) {
      element.kind = 'keyboard';
    }
    if (says !== undefined && !NOISE.test(says)) element.text = says;
    if (bounds !== null) {
      const [x = 0, y = 0, right = 0, bottom = 0] = bounds.slice(1).map(Number);
      element.box = { x, y, width: right - x, height: bottom - y };
    }
    return element;
  };
  const tops = Array.isArray(elements) ? elements : elements === undefined ? [] : [elements];
  return { children: tops.map(elementOf) };
}

function maestroCommand(): string {
  const written = process.env['MAESTRO_BIN'];
  if (written !== undefined) return written;
  const usual = join(homedir(), '.maestro', 'bin', 'maestro');
  return existsSync(usual) ? usual : 'maestro';
}

export class MaestroDriver implements Driver {
  private constructor(
    private readonly mcp: Mcp,
    private readonly options: DriverOptions,
  ) {}

  static async start(
    options: DriverOptions,
    command: string[] = [maestroCommand(), 'mcp', '--no-viewer'],
  ): Promise<MaestroDriver> {
    const mcp = await Mcp.start({
      name: 'Maestro',
      command,
      env: { MAESTRO_CLI_NO_ANALYTICS: '1', MAESTRO_DISABLE_UPDATE_CHECK: 'true' },
      missing:
        "`driver: 'maestro'` needs Maestro, and Java: https://docs.maestro.dev/getting-started",
    });
    const missing = await mcp.lacks(TOOLS);
    if (missing.length === 0) return new MaestroDriver(mcp, options);
    mcp.close();
    throw new Error(
      `this Maestro doesn't have ${missing.join(' and ')}: it takes 2.13 or a later 2.x`,
    );
  }

  private async call(name: string, args: Record<string, unknown> = {}): Promise<string> {
    const { text, isError } = await this.mcp.call(name, { device_id: this.options.udid, ...args });
    // A flow that failed can come back as an answer like any other.
    const failure = /^\s*\{/.test(text)
      ? (JSON.parse(text) as { success?: boolean; error?: string; message?: string })
      : {};
    if (isError || failure.success === false) {
      throw new Error(failure.error ?? failure.message ?? text);
    }
    return text;
  }

  private async run(commands: object[]): Promise<void> {
    // JSON is YAML too, and it needs no care with quotes.
    const flow = commands.map((command) => `- ${JSON.stringify(command)}`).join('\n');
    await this.call('run', { yaml: `appId: ${this.options.app}\n---\n${flow}\n` });
  }

  async list(): Promise<Element> {
    return parseInspection(await this.call('inspect_screen'));
  }

  async tap({ x, y }: Point): Promise<void> {
    await this.run([{ tapOn: { point: `${x},${y}` } }]);
  }

  async swipe(from: Point, to: Point, ms: number): Promise<void> {
    const swipe = { start: `${from.x},${from.y}`, end: `${to.x},${to.y}`, duration: ms };
    await this.run([{ swipe }]);
  }

  async type(text: string, current: string): Promise<void> {
    const erase = current === '' ? [] : [{ eraseText: current.length }];
    const write = text === '' ? [] : [{ inputText: text }];
    if (erase.length + write.length > 0) await this.run([...erase, ...write]);
  }

  async close(): Promise<void> {
    this.mcp.close();
    return Promise.resolve();
  }
}
