import { existsSync, globSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { Problem } from '../../shared/problem';
import { runOnce } from '../process';
import type { EndReason } from './types';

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

/** Sorts a tool's error text into a reason the engine understands. */
export function reasonOf(message: string): EndReason {
  if (/quota|usage limit|rate.?limit|resource.?exhausted|\b429\b|limit reached|out of credits/i.test(message)) return 'limit';
  if (/authenticat|unauthori[sz]ed|sign(ed)?.?in|log(ged)?.?in|\b401\b|oauth|credential/i.test(message)) return 'signed-out';
  if (/network|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|dns|connection|unreachable|stream disconnected|offline|no such host/i.test(message)) return 'network';
  if (/sandbox/i.test(message)) return 'sandbox';
  return 'failed';
}

export const text = (value: unknown): string => (typeof value === 'string' ? value : '');
export const record = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' ? (value as Record<string, unknown>) : {});
export const list = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.map(record) : []);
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
export async function runUpdater(exe: string, args: string[]): Promise<void> {
  const { code, out } = await runOnce(exe, args, 900_000);
  if (code !== 0) throw new Problem('update-failed', out.replace(/[^\s"'<>]+@[^\s"'<>]+/g, '…').slice(-2000) || `code ${code}`);
}
