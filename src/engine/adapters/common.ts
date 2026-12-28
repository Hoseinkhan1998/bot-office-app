import { existsSync, globSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { Problem } from '../../shared/problem';
import { runOnce } from '../process';
import type { Probe } from '../../shared/engine-types';
import { cleaned, faultIn } from '../words';
import { WINGET, type Kind, type Tool } from './find';
import { UNCHANGED, type Program, type Status } from './program';
import { AgentError, type AgentEvent, type EndReason, type Fork } from './types';

/** The first existing file among the patterns, then the same file name on PATH. Never a shell shim. */
export function findExe(name: string, patterns: (string | undefined)[]): string | null {
  for (const pattern of patterns) {
    if (!pattern) continue;
    const found = pattern.includes('*') ? globSync(pattern).sort().at(-1) : existsSync(pattern) ? pattern : undefined;
    if (found) return found;
  }
  for (const folder of (process.env['PATH'] ?? '').split(delimiter)) {
    const file = folder && join(folder, `${name}.exe`);
    if (file && existsSync(file)) return file;
  }
  return null;
}

/** A service that refuses the version of the tool, not the account. */
const OLD = /(?:requires?|needs?) (?:a |an )?(?:newer|later|more recent) version of (?!node)|\bversion of [^\n]{0,40}needs an update|(?:\bclient|\bcli\b|\bversion of)[^\n]{0,60}(?:too old|no longer supported|outdated|out of date|not supported any ?more)|(?:please|must) (?:update|upgrade)[^.\n]{0,40}\b(?:version|cli|app)\b|(?:update|upgrade) to the latest (?:app|cli|version)\b/i;
/** Sorts a tool's error text into a reason the engine understands. */
export function reasonOf(message: string): EndReason {
  if (/quota|usage limit|rate.?limit|resource.?exhausted|\b429\b|limit reached|out of credits/i.test(message)) return 'limit';
  if (OLD.test(message)) return 'too-old';
  if (/authenticat|unauthori[sz]ed|sign(ed)?.?in|log(ged)?.?in|\b401\b|oauth|credential/i.test(message)) return 'signed-out';
  if (/network|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|dns|connection|unreachable|stream disconnected|offline|no such host/i.test(message)) return 'network';
  if (/sandbox/i.test(message)) return 'sandbox';
  return 'failed';
}

export const text = (value: unknown): string => (typeof value === 'string' ? value : '');
export const record = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' ? (value as Record<string, unknown>) : {});
export const list = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.map(record) : []);
/** The office tool with which somebody shows their steps. It is no work, so what was said before it may still be the answer. */
export const LIST = 'set_steps';

/**
 * Tells the answer from what is said on the way. No tool says it in time: words are a remark once work follows them,
 * and the answer when nothing does.
 */
export class Speech {
  private kept = '';
  /** The tool itself says that this is not the answer. */
  private aside = false;
  constructor(private readonly emit: (event: AgentEvent) => void) {}

  said(words: string, aside = false): void {
    if (!words.trim()) return;
    if (this.aside) this.works();
    this.kept = this.kept ? `${this.kept}\n\n${words}` : words;
    this.aside = aside;
  }

  works(name = ''): void {
    if (!this.kept) return;
    // more may follow, and it is written right behind this
    if (name === LIST) return this.emit({ type: 'delta', text: '\n\n' });
    this.emit({ type: 'remark', text: this.kept });
    this.clear();
  }

  /** At the end. A remark is only the answer when the work was finished and nothing else was said. */
  answer(finished: boolean): string {
    if (this.aside && !finished) this.works();
    const { kept } = this;
    this.clear();
    return kept;
  }

  private clear(): void { this.kept = ''; this.aside = false; }
}
/** The one way of forking that tool and wish have in common. */
export function forkBy({ point, whole }: Fork, can: { point: boolean; whole: boolean }): 'point' | 'whole' {
  if (point && can.point) return 'point';
  if (whole && can.whole) return 'whole';
  throw new AgentError('failed', can.whole ? 'This version cannot fork a conversation in the middle.' : 'This version cannot fork a conversation.');
}
export const version = (out: string): string | null => /\d+\.\d+\.\d+/.exec(out)?.[0] ?? null;

/** Keeps a slow answer for a while, but never a failure. `forget` asks anew, for example after an update. */
export function remember<T>(ms: number, load: () => Promise<T>): (() => Promise<T>) & { forget(): void } {
  let kept: { at: number; value: Promise<T> } | null = null;
  return Object.assign(() => {
    if (!kept || Date.now() - kept.at > ms) {
      const value = load();
      kept = { at: Date.now(), value };
      value.catch(() => { kept = null; });
    }
    return kept.value;
  }, { forget: () => { kept = null; } });
}

/** Asks an official source for the newest version. Whatever goes wrong there is no news. */
export async function askVersion(url: string, read: (answer: Record<string, unknown>) => unknown): Promise<string | null> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000), redirect: 'error', credentials: 'omit' });
    return response.ok ? version(text(read(record(await response.json())))) : null;
  } catch {
    return null;
  }
}

/** Runs a tool's own updater to its end. What it says is only for the window, and an address in it is taken out. */
export async function runUpdater({ exe, args, env }: { exe: string; args: string[]; env: Record<string, string> }): Promise<void> {
  const { code, out } = await runOnce(exe, args, 900_000, Object.fromEntries(Object.entries(env).filter(([key]) => !(key in UNCHANGED))));
  if (code !== 0) throw new Problem('update-failed', out.replace(/[^\s"'<>]+@[^\s"'<>]+/g, '…').slice(-2000) || `code ${code}`);
}

/** Which program is used and how it reaches the internet. False when there is none, and then the probe says why. */
export async function describe(program: Program, probe: Probe): Promise<boolean> {
  const found = await program.find();
  if (program.search?.app) probe.app = true;
  if (program.chosen) probe.chosen = found?.kind === 'chosen' ? 'used' : 'broken';
  if (!found) {
    probe.missing = program.missing;
    const { nearest } = program;
    if (probe.missing === 'unfit' && nearest?.version) probe.unfit = nearest.version;
    const path = probe.missing === 'empty' ? program.search?.old : nearest?.path;
    if (path && probe.missing !== 'unfit') probe.stuck = { path, words: nearest?.words ?? '' };
    return false;
  }
  Object.assign(probe, { installed: true, version: found.version, from: program.owner });
  probe.through = (await program.way()).through;
  return true;
}
/** Neither yes nor no: what stood in the way, in the tool's own words. */
export function unknown(out: string, late: boolean): Status { return { state: 'unknown', fault: late ? 'time' : faultIn(out) ?? 'other', words: cleaned(out) }; }
export function told(probe: Probe, status: Status): void {
  probe.signedIn = status.state === 'in';
  if (status.state === 'unknown') probe.unchecked = { fault: status.fault ?? 'other', words: status.words };
}
/** The account is known, and only what is left of it could not be asked. */
export function limits(probe: Probe, error: Error): void {
  const fault = faultIn(error.message);
  if (probe.signedIn && fault) probe.offline = { fault, words: cleaned(error.message) }; else probe.problem = cleaned(error.message);
}

/** How a tool is renewed depends on who brought it here. What another app brought is that app's business. */
export function updaterOf(owner: Kind | null, tool: Tool, itself: { command: string; byHand: boolean }): { command: string; byHand: boolean } | null {
  const name = tool === 'codex' ? '@openai/codex' : '@anthropic-ai/claude-code';
  switch (owner) {
    case 'copy': return { command: '', byHand: false };
    case null: case 'editor': case 'desktop': return null;
    case 'winget': return { command: `winget upgrade --id ${WINGET[tool]} --exact`, byHand: true };
    case 'scoop': return { command: `scoop update ${tool === 'claude' ? 'claude-code' : tool === 'codex' ? 'codex' : 'agy'}`, byHand: true };
    case 'pnpm': return { command: `pnpm add -g ${name}@latest`, byHand: true };
    case 'volta': return { command: `volta install ${name}@latest`, byHand: true };
    case 'bun': return { command: `bun add -g ${name}@latest`, byHand: true };
    default: return itself;
  }
}
