import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Evidence, Report, SeenCommand } from '../shared/engine-types';
import { unwrapShell } from './rules';

export type Snapshot = Map<string, string>;
const SKIP = new Set(['.git', 'node_modules', '.venv', '__pycache__']);
const MOST = 50_000;

/** Size and time of every file, to see what really changed. Very large projects are cut off at a limit. */
export function snapshot(folder: string): Snapshot {
  const files: Snapshot = new Map();
  const folders = [folder];
  while (folders.length && files.size < MOST) {
    const current = folders.pop()!;
    let entries;
    try { entries = readdirSync(current, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) { if (!SKIP.has(entry.name)) folders.push(path); continue; }
      if (!entry.isFile()) continue;
      try {
        const { size, mtimeMs } = statSync(path);
        files.set(relative(folder, path).replaceAll('\\', '/'), `${size}:${mtimeMs}`);
      } catch { /* gone in the meantime */ }
    }
  }
  return files;
}

export function difference(before: Snapshot, after: Snapshot): Evidence['files'] {
  const files: Evidence['files'] = [];
  for (const [path, mark] of after) if (before.get(path) !== mark) files.push({ path, change: before.has(path) ? 'changed' : 'added' });
  for (const path of before.keys()) if (!after.has(path)) files.push({ path, change: 'deleted' });
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

/** What all rounds of one task did together. */
export function joinRounds(earlier: Evidence['files'], round: Evidence['files']): Evidence['files'] {
  const files = new Map(earlier.map((file) => [file.path, file]));
  for (const file of round) {
    const old = files.get(file.path)?.change;
    if (old === 'added' && file.change === 'deleted') files.delete(file.path);
    else files.set(file.path, { path: file.path, change: old === 'added' ? 'added' : old === 'deleted' && file.change === 'added' ? 'changed' : file.change });
  }
  return [...files.values()].sort((a, b) => a.path.localeCompare(b.path));
}

const bare = (command: string): string => unwrapShell(command).toLowerCase().replace(/\\?["'`]/g, '').replace(/\s+/g, ' ').trim();

/** `part` stands in `whole` as whole words, so `node a` is not proven by `node a.mjs`. */
function partOf(whole: string, part: string): boolean {
  const at = part.length > 3 ? whole.indexOf(part) : -1;
  return at >= 0 && !/[\w.-]/.test(whole[at - 1] ?? ' ') && !/[\w.-]/.test(whole[at + part.length] ?? ' ');
}

/** The run that proves a claimed check: the same command, alone or as a part of a longer one. */
export function proofOf(claim: string, commands: SeenCommand[]): SeenCommand | undefined {
  const wanted = bare(claim);
  if (!wanted) return undefined;
  return commands.findLast((seen) => {
    if (seen.approved === 'refused' || seen.exitCode === null) return false;
    const ran = bare(seen.command);
    return partOf(ran, wanted) || partOf(wanted, ran);
  });
}

/** Claims in a report that nothing the engine saw supports. */
export function unproven(report: Report, evidence: Pick<Evidence, 'files' | 'commands'>, writes: boolean): string[] {
  const found: string[] = [];
  for (const check of report.checks) {
    const proof = proofOf(check.command, evidence.commands);
    if (!proof) found.push(`Reported check was never seen running: ${check.command}`);
    else if (proof.exitCode !== 0 && /\b(pass(ed|es)?|succe\w+|ok|exit(ed)?( with)?( code)? 0)\b|موفق|پاس/i.test(check.result) && !/fail|error|ناموفق|شکست|خطا/i.test(check.result)) {
      found.push(`Reported as successful, but it ended with code ${proof.exitCode}: ${check.command}`);
    }
  }
  if (writes && report.status === 'done' && report.changes.length > 0 && evidence.files.length === 0) found.push('Reported changes, but no file in the project changed');
  return found;
}
