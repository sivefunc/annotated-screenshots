/**
 * Drives an iPhone with what Xcode brings since version 27, `xcrun mcpbridge`.
 * There is nothing to install. The first time, Xcode asks on the screen if this
 * can use its tools.
 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { allOf, type Element } from '../elements.js';
import { type Driver, type DriverOptions, NOISE, type Point } from './driver.js';
import { Mcp, type ToolAnswer } from './mcp.js';

const START = 'DeviceInteractionStartSession';
const ACT = 'DeviceInteractionSynthesize';
const END = 'DeviceInteractionEndSession';

const NAME = 'annotated-screenshots';
/** How long someone has to say yes on the screen. */
const PERMISSION = 180_000;
/** How many letters are erased at once, and how many times before giving up. */
const ERASE = 80;
const ERASE_TIMES = 40;
const LOOKS = 3;

/** What the line of an element can have after its size, in this order. */
const REST =
  /^(?:, identifier: '(?<id>.*?)')??(?:, title: '(?<title>.*?)')??(?:, label: '(?<label>[^]*?)')??(?:, placeholderValue: '(?<placeholder>[^]*?)')??(?:, value: (?<value>[^]*?))??(?:, (?:Keyboard Focused|Focused|Selected|Disabled|Main Window))*, hitPoint: \{[^}]*\}(?:, .*)?$/;

const FRAME =
  /^( *)([A-Z][A-Za-z]*), (?:0x[\da-f]+, )?(?:pid: \d+|\{\{(.+?), (.+?)\}, \{(.+?), (.+?)\}\})/;

/**
 * The file where Xcode writes what is on the screen, as elements: one line for
 * each, with one more space for each level.
 */
export function parseHierarchy(file: string): Element {
  const root: Element = { children: [] };
  const open: { depth: number; element: Element }[] = [{ depth: -1, element: root }];
  // A text with several lines takes several lines here too.
  const lines: string[] = [];
  for (const line of file.split('\n')) {
    const isHeader = /^(Device orientation:|Application [a-zA-Z ]+:|-{8,}$)/.test(line);
    if (isHeader) lines.push(line);
    else if (FRAME.test(line) || lines.length === 0) lines.push(line);
    else lines[lines.length - 1] += `\n${line}`;
  }
  let app: string | undefined;
  for (const line of lines) {
    app = /^Application bundle identifier: (\S+)/.exec(line)?.[1] ?? app;
    const frame = FRAME.exec(line);
    if (frame === null) continue;
    const [start, spaces = '', type = '', ...numbers] = frame;
    const depth = spaces.length;
    const element: Element = { children: [] };
    const { id, title, label, placeholder, value } =
      REST.exec(line.slice(start.length))?.groups ?? {};
    const isField = /^(TextField|SecureTextField|TextView|SearchField)$/.test(type);
    // The value of a switch is how it is ("1"). Its name is the label. A field is what it says.
    const says = [
      isField ? value : undefined,
      label,
      title,
      isField ? placeholder : undefined,
    ].find((text) => text !== undefined && text.trim() !== '');
    if (id !== undefined && id !== '') element.id = id;
    if (says !== undefined && !NOISE.test(says)) element.text = says;
    if (/Keyboard Focused/.test(line)) element.isFocused = true;
    if (isField && (value ?? '') === '') element.isEmpty = true;
    if (depth === 0 && app !== undefined) element.app = app;
    if (type === 'Keyboard') element.kind = 'keyboard';
    if (type === 'Alert') element.kind = 'alert';
    if (type === 'Button') element.kind = 'button';
    const [x, y, width, height] = numbers.map(Number);
    if (x !== undefined && y !== undefined && width !== undefined && height !== undefined) {
      if ([x, y, width, height].every(Number.isFinite)) element.box = { x, y, width, height };
    }
    if (/^(NavigationBar|TabBar)$/.test(type)) element.kind = 'bar';
    while ((open.at(-1)?.depth ?? -1) >= depth) open.pop();
    open.at(-1)?.element.children.push(element);
    open.push({ depth, element });
  }
  return root;
}

/** For the text of an order, where anything that isn't plain has to go by its number. */
const escape = (text: string): string =>
  text.replace(
    /[^\x20-\x5b\x5d-\x7e]/gu,
    (letter) => `\\u{${(letter.codePointAt(0) ?? 0).toString(16).padStart(4, '0')}}`,
  );

const DELETE = '\\u{0008}';

/** An error comes as JSON inside a text. */
function complaintOf({ text }: ToolAnswer): string {
  try {
    const { data } = JSON.parse(text) as { data?: string };
    return data ?? text;
  } catch {
    return text;
  }
}

const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** Has Xcode ask on the screen. It only does it when a project is opened, so it gets an empty one. */
async function askPermission(mcp: Mcp, log: DriverOptions['log']): Promise<void> {
  log?.('Xcode is asking on your screen if Node can use its tools. It is to touch the simulator.');
  const folder = await mkdtemp(join(tmpdir(), `${NAME}-`));
  try {
    const workspace = join(folder, 'Permission.xcworkspace');
    await mkdir(workspace);
    await writeFile(
      join(workspace, 'contents.xcworkspacedata'),
      '<?xml version="1.0" encoding="UTF-8"?>\n<Workspace version="1.0"></Workspace>\n',
    );
    const answer = await mcp.call('XcodeOpenWorkspace', { path: workspace }, PERMISSION);
    if (answer.isError) throw new Error(complaintOf(answer));
    const id = /"workspaceIdentifier"\s*:\s*"([^"]+)"/.exec(answer.text)?.[1];
    if (id !== undefined) await mcp.call('XcodeCloseWorkspace', { workspaceIdentifier: id });
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    throw new Error(
      `iphone: Xcode has not given permission to use its tools (${why}). Say yes when it asks, or write driver: 'maestro' in its target`,
      { cause: error },
    );
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

export class XcodeDriver implements Driver {
  private constructor(
    private readonly mcp: Mcp,
    private readonly session: string,
  ) {}

  static async start(
    options: DriverOptions,
    command: string[] = ['xcrun', 'mcpbridge'],
  ): Promise<XcodeDriver> {
    const instead =
      "Touching a simulator needs Xcode 27 or newer, or driver: 'maestro' in the target of the iPhone";
    const mcp = await Mcp.start({
      name: 'Xcode',
      command,
      missing: `iphone: Xcode is not here. ${instead}`,
    }).catch((error: unknown) => {
      const why = error instanceof Error ? error.message : String(error);
      throw new Error(why.startsWith('iphone:') ? why : `iphone: ${why}. ${instead}`, {
        cause: error,
      });
    });
    try {
      if ((await mcp.lacks([START, ACT, END])).length > 0) {
        throw new Error(`iphone: this Xcode can't touch a simulator. ${instead}`);
      }
      return new XcodeDriver(mcp, await openSession(mcp, options));
    } catch (error) {
      mcp.close();
      throw error;
    }
  }

  /** Does something, and gives back what is on the screen after it. */
  private async act(order?: string): Promise<Element> {
    for (let look = 0; look < LOOKS; look++) {
      const answer = await this.mcp.call(ACT, {
        interactSessionKey: this.session,
        // Only the first time: looking again must not touch again.
        ...(order === undefined || look > 0 ? {} : { interactionCommand: order }),
      });
      if (answer.isError) throw new Error(`iphone: ${complaintOf(answer)}`);
      const paths = JSON.parse(answer.text) as Record<string, string | undefined>;
      const file = paths['hierarchyPath'];
      const text = file === undefined ? '' : await readFile(file, 'utf8').catch(() => '');
      // Each look leaves its files behind.
      const made = ['hierarchyPath', 'screenshotPath', 'thumbnailScreenshotPath', 'logsPath'];
      await Promise.all(
        made.flatMap((name) => {
          const path = paths[name];
          return path === undefined || path === '' ? [] : [rm(path, { force: true })];
        }),
      );
      // It sometimes comes without the list, and Apple says to ask again.
      if (text.includes('{{')) return parseHierarchy(text);
    }
    throw new Error("iphone: Xcode can't say what is on the screen");
  }

  async list(): Promise<Element> {
    return this.act();
  }

  async tap({ x, y }: Point): Promise<void> {
    await this.act(`t ${x} ${y}`);
  }

  async swipe(from: Point, to: Point, ms: number): Promise<void> {
    await this.act(`t ${from.x} ${from.y} f ${to.x} ${to.y} ${ms / 1000}`);
  }

  /**
   * A long text comes cut, so there is no counting its letters: it erases until
   * the field says it is empty. A tap can leave the cursor in the middle, and one
   * at the end of the field takes it there.
   */
  private async empty(): Promise<void> {
    let list = await this.act();
    let looks = 0;
    for (let time = 0; time < ERASE_TIMES; time++) {
      const field = allOf(list).find((element) => element.isFocused);
      if (field?.box === undefined || field.isEmpty === true) {
        // For a moment the list can come without the field, or before the last letters are gone.
        if (field !== undefined && looks > 0) return;
        if (++looks > LOOKS) throw new Error('iphone: the keyboard is not typing in any field');
        list = await this.act('w 0.3');
        continue;
      }
      looks = 0;
      const { x, y, width, height } = field.box;
      const end = `t ${Math.round(x + width - 6)} ${Math.round(y + height / 2)}`;
      list = await this.act(`${end} sender keyboard kbd ${DELETE.repeat(ERASE)}`);
    }
    throw new Error("iphone: the field can't be emptied");
  }

  async type(text: string, current: string): Promise<void> {
    if (current !== '') await this.empty();
    if (text !== '') await this.act(`sender keyboard kbd ${escape(text)}`);
  }

  async close(): Promise<void> {
    await this.mcp.call(END, { interactionSessionKey: this.session }).catch(() => undefined);
    this.mcp.close();
  }
}

/** Only one can use a simulator at a time, and one of ours that died is still holding it. */
async function openSession(mcp: Mcp, { udid, log }: DriverOptions): Promise<string> {
  let wasAsked = false;
  for (let attempt = 0; attempt < 4; attempt++) {
    const session = `${NAME} ${process.pid} ${Date.now()}`;
    const answer = await mcp.call(START, { deviceIdentifier: udid, sessionIdentifier: session });
    if (!answer.isError) {
      const { interactionSessionKey: key = session } = JSON.parse(answer.text) as {
        interactionSessionKey?: string;
      };
      return key;
    }
    const complaint = complaintOf(answer);
    if (/isn't approved/.test(complaint) && !wasAsked) {
      wasAsked = true;
      await askPermission(mcp, log);
      continue;
    }
    const holder = /different session with key '([^']+)'/.exec(complaint)?.[1];
    const pid = Number(new RegExp(`^${NAME} (\\d+) `).exec(holder ?? '')?.[1]);
    if (holder === undefined) throw new Error(`iphone: ${complaint}`);
    if (Number.isNaN(pid) || (pid !== process.pid && isAlive(pid))) {
      throw new Error(`iphone: something else is using this simulator through Xcode: "${holder}"`);
    }
    await mcp.call(END, { interactionSessionKey: holder });
  }
  throw new Error('iphone: Xcode does not let this simulator be used');
}
