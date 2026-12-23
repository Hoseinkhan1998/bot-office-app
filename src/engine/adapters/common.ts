import { existsSync, globSync } from 'node:fs';
import { delimiter, join } from 'node:path';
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

/** Keeps a slow answer for a while, but never a failure. */
export function remember<T>(ms: number, load: () => Promise<T>): () => Promise<T> {
  let kept: { at: number; value: Promise<T> } | null = null;
  return () => {
    if (!kept || Date.now() - kept.at > ms) {
      const value = load();
      kept = { at: Date.now(), value };
      value.catch(() => { kept = null; });
    }
    return kept.value;
  };
}
