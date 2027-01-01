// Talks to agent-desktop (Apache-2.0), which sees and uses windows through the accessibility of Windows. Only its silent ways
// are used: never with --headed, so it has no mouse, no keys and no focus. One call is one short process with one answer.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { Failed, type Screen, type Win } from '../../engine/desktop';
import type { Item } from '../../engine/desktop-rules';
import { DESKTOP_TOOL } from '../../shared/desktop-tool';

/** What such a program, and one that it starts, needs of our environment. Nothing of agents, and no secret of anybody. */
const PASSED = /^(?:SystemRoot|windir|SystemDrive|ComSpec|PATH|PATHEXT|TEMP|TMP|USERPROFILE|HOMEDRIVE|HOMEPATH|USERNAME|USERDOMAIN|COMPUTERNAME|APPDATA|LOCALAPPDATA|ProgramData|ALLUSERSPROFILE|PUBLIC|ProgramFiles(?:\(x86\))?|ProgramW6432|CommonProgramFiles(?:\(x86\))?|CommonProgramW6432|OS|NUMBER_OF_PROCESSORS|PROCESSOR_ARCHITECTURE|SESSIONNAME|DriverData)$/i;
export const smallEnv = (from: NodeJS.ProcessEnv, home: string): Record<string, string> => ({ ...Object.fromEntries(Object.entries(from).filter((one): one is [string, string] => PASSED.test(one[0]) && one[1] !== undefined)), AGENT_DESKTOP_HOME: home });

type Bag = Record<string, unknown>;
const bag = (value: unknown): Bag => (value && typeof value === 'object' && !Array.isArray(value) ? value as Bag : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string => (typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '');
const amount = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);
const box = (value: unknown): Win['box'] => { const it = bag(value); return { x: amount(it['x']), y: amount(it['y']), width: amount(it['width']), height: amount(it['height']) }; };

const WORDS: Record<string, string> = {
  POLICY_DENIED: 'This cannot be done without taking the mouse or the focus of the CEO, and the office never does that. Tell the CEO in plain words where to press; take the picture of the window as your source.',
  STALE_REF: 'This element is not there any more. Look at the window again.', SNAPSHOT_NOT_FOUND: 'This element is not there any more. Look at the window again.', ELEMENT_NOT_FOUND: 'This element is not there any more. Look at the window again.',
  AMBIGUOUS_TARGET: 'Several elements look the same here, so nobody can tell which one is meant.', WINDOW_NOT_FOUND: 'There is no such window any more. desktop_list shows what is open.', APP_NOT_FOUND: 'There is no such program on this computer.',
  PERM_DENIED: 'Windows does not let the office into this window; perhaps the program runs as administrator.', TIMEOUT: 'The window did not answer in time.', ACTION_NOT_SUPPORTED: 'This element cannot be used in this way.',
};
/** The one answer of a call. Everything that is not a plain yes is a `Failed`, and it is unsure unless the program itself says otherwise. */
export function answerOf(out: string): Bag {
  let said: Bag;
  try { said = bag(JSON.parse(out)); } catch { throw new Failed('The program for windows gave no answer that can be read.', true); }
  if (said['ok'] === true) return bag({ data: said['data'] });
  const error = bag(said['error']), code = text(error['code']);
  // its own words may hold what stands in the window, or advice the office does not follow, so they are not passed on
  throw new Failed(WORDS[code] ?? `This did not work (${/^[A-Z_]{2,40}$/.test(code) ? code : 'no reason given'}).`, bag(error['disposition'])['retry'] !== 'safe');
}

export const windowsOf = (answer: Bag, ours: (program: string, pid: number) => boolean): Win[] => list(answer['data']).map(bag).filter((one) => /^w-\d+$/.test(text(one['id'])) && one['visible'] !== false).map((one) => {
  const program = text(one['app_name']), pid = amount(one['pid']);
  return { id: text(one['id']), title: text(one['title']), program, process: `${pid} ${text(one['process_instance'])}`, low: one['minimized'] === true, front: one['is_focused'] === true, ours: ours(program, pid), box: box(one['bounds']) };
});
export const screensOf = (answer: Bag): (Screen & { box: Win['box'] })[] => list(answer['data']).map(bag).map((one, number) => { const it = box(one['bounds']); return { number, width: it.width, height: it.height, main: one['is_primary'] === true, box: it }; });

/** The frame with its buttons and the bars for scrolling are left out. */
const FRAME = /^(?:TitleBar|NonClientVerticalScrollBar|NonClientHorizontalScrollBar|SystemMenuBar)$/;
function itemOf(value: unknown, deep: number): Item[] {
  const one = bag(value), id = text(bag(one['native_id'])['value']), role = text(one['role']) || 'unknown';
  if (deep > 100 || FRAME.test(id) || role === 'scrollbar') return [];
  const states = list(one['states']).map(text).filter(Boolean), secret = states.includes('secure');
  return [{
    ref: text(one['ref_id']), role, name: text(one['name']), value: secret ? '' : text(one['value']), states, actions: list(one['available_actions']).map(text), id,
    box: one['bounds'] ? box(one['bounds']) : null, kids: list(one['children']).flatMap((kid) => itemOf(kid, deep + 1)),
  }];
}
export function itemsOf(answer: Bag): { items: Item[]; whole: boolean } {
  const data = bag(answer['data']);
  return { items: itemOf(data['tree'], 0).flatMap((root) => root.kids), whole: data['complete'] !== false };
}

const system = (file: string): string => join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', file);
const run = (exe: string, args: string[], options: { env?: NodeJS.ProcessEnv; signal?: AbortSignal; timeout: number; input?: string }): Promise<{ out: string; began: boolean }> => new Promise((done) => {
  const { input, ...rest } = options;
  const child = execFile(exe, args, { ...rest, windowsHide: true, shell: false, maxBuffer: 80_000_000, encoding: 'utf8' }, (error, out) => done({ out, began: !(error && typeof error.code === 'string' && /^E[A-Z]+$/.test(error.code) && child.pid === undefined) }));
  child.stdin?.on('error', () => {});
  child.stdin?.end(input ?? '');
});

export class WindowTool {
  private ready: Promise<void> | null = null;
  /** One after the other: it is quick, and two of them would wait for each other anyway. */
  private line: Promise<unknown> = Promise.resolve();

  /** `home`: a folder only for this program. */
  constructor(private readonly exe: string, private readonly home: string, private readonly sha256 = DESKTOP_TOOL.sha256) {}

  call(args: string[], stop: AbortSignal, { ms = 15_000, input }: { ms?: number; input?: string } = {}): Promise<Bag> {
    const next = this.line.then(async () => {
      await (this.ready ??= this.prepare());
      if (stop.aborted) throw new Failed('Your task is over.');
      const { out, began } = await run(this.exe, args, { env: smallEnv(process.env, this.home), signal: stop, timeout: ms, ...(input !== undefined && { input }) });
      if (!began) throw new Failed('The program for windows does not start on this computer.');
      return answerOf(out);
    });
    this.line = next.catch(() => {});
    return next;
  }

  private async prepare(): Promise<void> {
    try {
      const found = existsSync(this.exe) ? createHash('sha256').update(readFileSync(this.exe)).digest('hex') : '';
      if (found !== this.sha256) throw new Failed(found ? 'The program for windows is not the one that came with the office, so it is not started.' : 'The program for windows is missing. The CEO can install the office again.');
      this.empty();
      mkdirSync(this.home, { recursive: true });
      // it insists on a folder that nobody else can open, and where the data lies others may be let in
      const me = /S-1-[\d-]+/.exec((await run(system('whoami.exe'), ['/user', '/fo', 'csv', '/nh'], { timeout: 10_000 })).out)?.[0];
      if (me) await run(system('icacls.exe'), [this.home, '/inheritance:r', '/grant:r', ...[me, 'S-1-5-18', 'S-1-5-32-544'].map((who) => `*${who}:(OI)(CI)F`)], { timeout: 10_000 });
    } catch (error) { this.ready = null; throw error; }
  }

  /** What it wrote down about windows goes; the folder with its rights stays. */
  empty(): void {
    try { for (const one of readdirSync(this.home)) rmSync(join(this.home, one), { recursive: true, force: true }); } catch { /* there is none yet, or it is in use and goes the next time */ }
  }
  rest(): void { this.line = this.line.then(() => this.empty()); }
}
