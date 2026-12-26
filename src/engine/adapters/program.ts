// The one program of a tool that is used: found once, tried before it counts, and looked for again when it is gone.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import type { FaultKind } from '../words';
import { wayFor, type Way } from '../network';
import { runOnce } from '../process';
import { foldersOf, kindOf, search, type Kind, type Search, type Tool, type World } from './find';
import { AgentError } from './types';

export interface Found { path: string; kind: Kind; version: string }
/** How a candidate did. `old`: it answers, but cannot do what the office needs. */
export interface Trial { path: string; kind: Kind; version: string | null; how: 'fine' | 'broken' | 'old' }
export type Missing = 'none' | 'old' | 'app';
/** Whether somebody is signed in; `unknown` is neither yes nor no. */
export interface Status { state: 'in' | 'out' | 'unknown'; fault: FaultKind | null; words: string }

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

export class Program {
  /** The user pointed at it. */
  chosen: string | null = null;
  /** For the report. */
  search: Search | null = null;
  trials: Trial[] = [];
  /** How its commands ended last. */
  readonly codes: Record<string, number> = {};
  private kept: Promise<Found | null> | null = null;
  private found: Found | null = null;

  constructor(
    readonly tool: Tool,
    /** The version in the answer to `--version`, or null when this is another program. */
    private readonly version: (out: string) => string | null,
    /** Whether it can do what the office needs. */
    private readonly fits: (run: (args: string[]) => ReturnType<typeof runOnce>) => Promise<boolean>,
    private readonly world: () => Promise<World> = thisWorld,
  ) {}

  /** The next question looks for it anew. */
  forget(): void { this.kept = null; this.found = null; looked = null; }

  async try(path: string, kind: Kind): Promise<Trial> {
    if (isWindowApp(path)) return { path, kind, version: null, how: 'broken' };
    const run = (args: string[]): ReturnType<typeof runOnce> => runOnce(path, args);
    const { code, out } = await run(['--version']);
    const version = code === 0 ? this.version(out) : null;
    return { path, kind, version, how: !version ? 'broken' : (await this.fits(run).catch(() => false)) ? 'fine' : 'old' };
  }

  private async look(): Promise<Found | null> {
    const found = search(this.tool, await this.world(), this.chosen);
    const trials: Trial[] = [];
    this.search = found;
    this.trials = trials;
    for (const { path, kind } of found.candidates) {
      const trial = await this.try(path, kind);
      trials.push(trial);
      if (trial.how === 'fine') return (this.found = { path, kind, version: trial.version! });
    }
    return null;
  }

  async find(): Promise<Found | null> {
    if (this.found && !existsSync(this.found.path)) this.forget();
    // a computer without the tool is asked again each time
    const mine = this.kept ??= this.look().then((found) => { if (!found && this.kept === mine) this.kept = null; return found; });
    return mine;
  }
  async exe(): Promise<string> {
    const found = await this.find();
    if (!found) throw new AgentError('not-installed', `${TITLES[this.tool]} is not installed.`);
    return found.path;
  }
  get missing(): Missing {
    if (this.search?.old || this.trials.some((one) => one.how === 'old')) return 'old';
    return this.search?.app ? 'app' : 'none';
  }
  /** Whose it is, also when the user pointed at it. */
  get owner(): Kind | null { return this.found && kindOf(this.found.path, this.found.kind); }

  way(): Promise<Way> { return wayFor(this.tool); }
  async run(args: string[], ms?: number): ReturnType<typeof runOnce> {
    const exe = await this.exe();
    const answer = await runOnce(exe, args, ms, (await this.way()).env);
    this.codes[args.filter((one) => /^[a-z-]+$/.test(one)).join(' ')] = answer.code;
    return answer;
  }
}
