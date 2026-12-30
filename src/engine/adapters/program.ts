// The one program of a tool that is used: found once, tried before it counts, and looked for again when it is gone.
import { execFile } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { cleaned, type FaultKind } from '../words';
import { wayFor, type Way } from '../network';
import { runOnce } from '../process';
import { foldersOf, kindOf, nodeFor, search, type Kind, type Search, type Tool, type World } from './find';
import { AgentError } from './types';

/** `able` is what this very program can do, as it says itself. A script has its Node as `node`. */
export interface Found<A = unknown> { path: string; kind: Kind; version: string; node: string | null; able: A }
/** How a candidate did. `unfit`: it answers, but cannot do what the office needs, or lacks something that protects the user. `late`: no answer
 *  even after a patient try. `blocked`: Windows did not let it start. `failed`: it ended with a fault. `broken`: it answers like something else. */
export interface Trial<A = unknown> {
  path: string; kind: Kind; version: string | null; how: 'fine' | 'broken' | 'unfit' | 'no-node' | 'late' | 'blocked' | 'failed'; node: string | null; able: A | null;
  /** For whoever looks for the reason. */
  code?: number; ms?: number; words?: string;
}
export type Run = (args: string[], ms?: number) => ReturnType<typeof runOnce>;
/** `empty`: a package without its program. */
export type Missing = 'none' | 'unfit' | 'app' | 'no-node' | 'empty' | 'late' | 'blocked' | 'failed';
/** Whether somebody is signed in; `unknown` is neither yes nor no. */
export interface Status { state: 'in' | 'out' | 'unknown'; fault: FaultKind | null; words: string }

/** The program of the user stays the version it is, unless they ask for a newer one. Older `agy` listens to nothing but "true". */
export const UNCHANGED = { DISABLE_AUTOUPDATER: '1', AGY_CLI_DISABLE_AUTO_UPDATE: 'true' };
/** What Windows, or somebody who looks after this computer, says when a program may not start. */
const BLOCKED = /group policy|blocked by (?:your|the|an?) |access is denied|application control|contains a virus|gruppenrichtlinie/i;
const TITLES: Record<Tool, string> = { codex: 'Codex', antigravity: 'Antigravity', claude: 'Claude Code' };
/** What an installer may have written into Windows after this app was started. */
const WRITTEN = ['Path', 'NVM_HOME', 'FNM_DIR', 'PNPM_HOME', 'VOLTA_HOME', 'BUN_INSTALL', 'SCOOP', 'NPM_CONFIG_PREFIX'];

/** Reads them for the user and for the computer. Windows itself puts in the variables inside them. */
async function written(): Promise<Record<string, [string, string]>> {
  const script = `[Console]::OutputEncoding=[Text.Encoding]::UTF8;$o=@{};foreach($n in '${WRITTEN.join("','")}'){$o[$n]=@([string][Environment]::GetEnvironmentVariable($n,'User'),[string][Environment]::GetEnvironmentVariable($n,'Machine'))};ConvertTo-Json $o -Compress`;
  const out = await new Promise<string>((done) => execFile(join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32\\WindowsPowerShell\\v1.0\\powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 15_000 }, (_error, text) => done(text ?? '')));
  try { return JSON.parse(out) as Record<string, [string, string]>; } catch { return {}; }
}

let looked: { at: number; world: Promise<World> } | null = null;
let registry = true;
/** For checks in a made-up home, which must not find the programs of this computer. */
export function withoutRegistry(): void { registry = false; }
/** This computer as it is now. Three tools that look at the same time ask once. */
export function thisWorld(): Promise<World> {
  if (looked && Date.now() - looked.at < 3000) return looked.world;
  const world = (registry && process.platform === 'win32' ? written() : Promise.resolve({} as Record<string, [string, string]>)).then((more): World => {
    const env: Record<string, string | undefined> = { ...process.env };
    const have = new Set(Object.keys(env).map((key) => key.toUpperCase()));
    for (const [key, [user, machine]] of Object.entries(more)) if (key !== 'Path' && !have.has(key.toUpperCase()) && (user || machine)) env[key] = user || machine;
    return { env, home: homedir(), path: foldersOf(process.env['PATH'], ...(more['Path'] ?? [])), arm: process.arch === 'arm64' || /ARMv\d|ARM64/i.test(`${process.env['PROCESSOR_IDENTIFIER'] ?? ''} ${process.env['PROCESSOR_ARCHITEW6432'] ?? ''}`) };
  });
  looked = { at: Date.now(), world };
  return world;
}

/** An app with a window, such as the maker's desktop app: asked for its version it would open. */
const isWindowApp = (path: string): boolean => existsSync(join(dirname(path), 'resources.pak')) || existsSync(join(dirname(path), 'resources', 'app.asar'));

export class Program<A = unknown> {
  /** The user pointed at it. */
  chosen: string | null = null;
  /** The office's own copy, when the user asked for one. */
  copy: string | null = null;
  /** What a look through the drives brought. */
  searched: string[] = [];
  /** For the report. */
  search: Search | null = null;
  trials: Trial<A>[] = [];
  /** Only for checks: folders of settings of their own, and a server of our own. */
  extra: Record<string, string> = {};
  /** How its commands ended last. */
  readonly codes: Record<string, number> = {};
  private kept: Promise<Found<A> | null> | null = null;
  private found: Found<A> | null = null;
  /** The file of it when it was tried: a tool may renew itself, or be renewed in a terminal. */
  private mark = '';
  /** What a program can do does not change while the file stays the same. */
  private readonly known = new Map<string, Trial<A>>();
  /** What did not answer is not waited for again at every question; the user can ask anew. */
  private readonly stuck = new Map<string, { at: number; trial: Trial<A> }>();
  /** An ordinary wait, and the one for a first start, when an antivirus reads all of a large file. */
  waits: [number, number] = [20_000, 90_000];

  constructor(
    readonly tool: Tool,
    /** The version in the answer to `--version`, or null when this is another program. */
    private readonly version: (out: string) => string | null,
    /** Asks it what it can do. Null when something is missing that the office needs, or that protects the user. */
    private readonly ask: (run: Run) => Promise<A | null>,
    private readonly world: () => Promise<World> = thisWorld,
  ) {}

  /** The next question looks for it anew. */
  forget(): void { this.stuck.clear(); this.kept = null; this.found = null; looked = null; }

  private markOf(path: string): string { try { const { size, mtimeMs } = statSync(path); return `${path}|${size}|${mtimeMs}`; } catch { return ''; } }

  /** `patient`: when it does not answer in time, it gets one longer try. */
  async try(path: string, kind: Kind, patient = false): Promise<Trial<A>> {
    // without one it will not start either
    const mark = this.markOf(path);
    const known = this.known.get(mark);
    if (known) return { ...known, kind };
    const trial: Trial<A> = { path, kind, version: null, how: 'broken', node: null, able: null };
    if (isWindowApp(path)) return trial;
    if (/\.[cm]?js$/i.test(path) && !(trial.node = nodeFor(path, await this.world()))) return { ...trial, how: 'no-node' };
    const [short, long] = this.waits;
    const stuck = this.stuck.get(mark);
    if (stuck && Date.now() - stuck.at < 60_000 && (!patient || (stuck.trial.ms ?? 0) >= long)) return { ...stuck.trial, kind };
    // who already let the short time pass gets the long one at once
    let wait = stuck ? long : short, late = false;
    const run: Run = async (args, ms) => {
      const answer = await runOnce(trial.node ?? path, trial.node ? [path, ...args] : args, ms ?? wait, { ...UNCHANGED, ...this.extra });
      late ||= answer.late;
      return answer;
    };
    const began = Date.now();
    let answer = await run(['--version']);
    if (answer.late && patient && !stuck) { wait = long; late = false; answer = await run(['--version']); }
    trial.ms = Date.now() - began + (stuck?.trial.ms ?? 0);
    trial.version = answer.code === 0 ? this.version(answer.out) : null;
    if (trial.version) {
      trial.able = await this.ask(run).catch(() => null);
      // whoever did not answer in time did not say that it cannot
      trial.how = trial.able ? 'fine' : late ? 'late' : 'unfit';
    } else if (answer.code !== 0 || answer.late) {
      trial.code = answer.code;
      trial.words = cleaned(answer.refused ? `${answer.refused} ${answer.out}` : answer.out);
      trial.how = answer.late ? 'late' : answer.refused || BLOCKED.test(answer.out) ? 'blocked' : 'failed';
    }
    if (mark && trial.how === 'late') this.stuck.set(mark, { at: Date.now(), trial });
    if (mark && trial.able) this.known.set(mark, trial);
    return trial;
  }

  private async look(): Promise<Found<A> | null> {
    const found = search(this.tool, await this.world(), this.chosen, this.copy, this.searched);
    const trials: Trial<A>[] = [];
    this.search = found;
    this.trials = trials;
    for (const { path, kind } of found.candidates) {
      // what the user asked for is waited for before anything else is used
      const trial = await this.try(path, kind, kind === 'chosen' || kind === 'copy');
      trials.push(trial);
      if (trial.how === 'fine') return this.use(trial);
    }
    const slow = trials.findIndex((one) => one.how === 'late' && one.kind !== 'chosen' && one.kind !== 'copy');
    if (slow < 0) return null;
    const { path, kind } = trials[slow]!;
    const trial = trials[slow] = await this.try(path, kind, true);
    return trial.how === 'fine' ? this.use(trial) : null;
  }

  private use({ path, kind, version, node, able }: Trial<A>): Found<A> { this.mark = this.markOf(path); return (this.found = { path, kind, version: version!, node, able: able! }); }

  async find(): Promise<Found<A> | null> {
    if (this.found && this.markOf(this.found.path) !== this.mark) this.forget();
    // a computer without the tool is asked again each time
    const mine = this.kept ??= this.look().then((found) => { if (!found && this.kept === mine) this.kept = null; return found; });
    return mine;
  }
  private async used(): Promise<Found<A>> {
    const found = await this.find();
    if (!found) throw new AgentError('not-installed', `${TITLES[this.tool]} is not installed.`);
    return found;
  }
  async able(): Promise<A> { return (await this.used()).able; }
  /** What to start, with which arguments and variables. `old`: also one that is too old for the office, to renew it. */
  async line(args: string[], old = false): Promise<{ exe: string; args: string[]; env: Record<string, string> }> {
    const { path, node } = (old && !(await this.find()) && this.old) || await this.used();
    return { exe: node ?? path, args: node ? [path, ...args] : args, env: { ...UNCHANGED, ...(await this.way()).env, ...this.extra } };
  }
  get missing(): Missing {
    const how = this.nearest?.how;
    if (how && how !== 'fine' && how !== 'broken') return how;
    return this.search?.old ? 'empty' : this.search?.app ? 'app' : 'none';
  }
  /** The best program that is here and still cannot be used. */
  get nearest(): Trial<A> | null { return this.trials.find((one) => one.how !== 'fine' && one.how !== 'broken') ?? null; }
  /** The one that is only too old. */
  private get old(): Trial<A> | null { const { nearest } = this; return nearest?.how === 'unfit' ? nearest : null; }
  /** The one that is used, or one that is too old for the office. */
  get current(): { path: string; version: string | null; fits: boolean } | null { const one = this.found ?? this.old; return one && { path: one.path, version: one.version, fits: one === this.found }; }
  /** Whose it is, also when the user pointed at it. Of the one that is used, or of one that is too old. */
  get owner(): Kind | null { const one = this.found ?? this.old; return one && (one.kind === 'copy' ? 'copy' : kindOf(one.path, one.kind)); }

  way(): Promise<Way> { return wayFor(this.tool); }
  async run(args: string[], ms?: number, env: Record<string, string> = {}): ReturnType<typeof runOnce> {
    const line = await this.line(args);
    const answer = await runOnce(line.exe, line.args, ms, { ...line.env, ...env });
    const rest = args.findIndex((one) => one === '-c' || one === '--disable');
    this.codes[(rest < 0 ? args : args.slice(0, rest)).filter((one) => /^[a-z-]+$/.test(one)).join(' ')] = answer.code;
    return answer;
  }
}
