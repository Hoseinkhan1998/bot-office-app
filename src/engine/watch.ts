import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Evidence, FileDiff, Report, SeenCommand } from '../shared/engine-types';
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

const LARGEST = 256 * 1024;
const ALL = 30 * 1024 * 1024;
export type Texts = Map<string, { mark: string; text: string | null }>;

/** The text of every small text file, so that a change can be shown later. Unchanged files come from the last reading. */
export function readTexts(folder: string, files: Snapshot, last: Texts = new Map()): Texts {
  const texts: Texts = new Map();
  let total = 0;
  for (const [path, mark] of files) {
    const size = Number(mark.split(':')[0]);
    if (size > LARGEST || total + size > ALL) continue;
    total += size;
    const old = last.get(path);
    if (old?.mark === mark) { texts.set(path, old); continue; }
    try {
      const data = readFileSync(join(folder, path));
      texts.set(path, { mark, text: data.includes(0) ? null : data.toString('utf8') });
    } catch { /* gone in the meantime */ }
  }
  return texts;
}

/** One changed file before and after a round. */
export function diffOf(file: Evidence['files'][number], before: Texts, after: Texts): FileDiff {
  const was = file.change === 'added' ? null : before.get(file.path)?.text;
  const is = file.change === 'deleted' ? null : after.get(file.path)?.text;
  const hidden = (file.change !== 'added' && typeof was !== 'string') || (file.change !== 'deleted' && typeof is !== 'string');
  return { path: file.path, before: was ?? null, after: is ?? null, hidden };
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

function sameAs(claim: string, commands: SeenCommand[]): SeenCommand | undefined {
  const wanted = bare(claim);
  if (!wanted) return undefined;
  return commands.findLast((seen) => {
    const ran = bare(seen.command);
    return partOf(ran, wanted) || partOf(wanted, ran);
  });
}

/** The run that proves a claimed check: the same command, alone or as a part of a longer one. */
export const proofOf = (claim: string, commands: SeenCommand[]): SeenCommand | undefined =>
  sameAs(claim, commands.filter((seen) => seen.approved !== 'refused' && seen.exitCode !== null));

/** Why a claimed check has no proof. */
function missing(claim: string, commands: SeenCommand[], nameOf: (id: string) => string): string {
  const refused = sameAs(claim, commands.filter((seen) => seen.approved === 'refused'));
  if (!refused?.by) return `Reported check was never seen running: ${claim}`;
  if (refused.by === 'ceo') return `Reported check did not run, the CEO did not allow it: ${claim}`;
  if (refused.by === 'level') return `Reported check did not run, this person's level does not allow it: ${claim}`;
  if (refused.by === 'nobody') return `Reported check did not run, nobody allowed it in time: ${claim}`;
  return `Reported check did not run, a colleague did not allow it: ${nameOf(refused.by)}: ${claim}`;
}

/** Claims in a report that nothing the engine saw supports. */
export function unproven(report: Report, evidence: Pick<Evidence, 'files' | 'commands'>, writes: boolean, nameOf: (id: string) => string = (id) => id, looked: ReadonlySet<string> = new Set()): string[] {
  const found: string[] = [];
  const served = evidence.commands.flatMap((one) => (one.serves ? [one.serves] : []));
  for (const check of report.checks) {
    // looking at a page is no command, but the office did it; people write the call in many ways
    const tool = /^\W*(?:const \w+ = )?(?:await )?(?:tools\.)?(?:mcp__)?(?:office\W*?_*)?(page_(?:open|look|act))\b/i.exec(check.command)?.[1];
    if (tool && looked.has(tool.toLowerCase())) continue;
    const started = /^(?:npm|pnpm|yarn|bun)(?: run)? (\S+)$/.exec(bare(check.command))?.[1];
    if (started && served.some((one) => one.toLowerCase() === started)) continue;
    const proof = proofOf(check.command, evidence.commands);
    if (!proof) found.push(missing(check.command, evidence.commands, nameOf));
    else if (proof.exitCode !== 0 && /\b(pass(ed|es)?|succe\w+|ok|exit(ed)?( with)?( code)? 0)\b|موفق|پاس/i.test(check.result) && !/fail|error|ناموفق|شکست|خطا/i.test(check.result)) {
      found.push(`Reported as successful, but it ended with code ${proof.exitCode}: ${check.command}`);
    }
  }
  if (writes && report.status === 'done' && report.changes.length > 0 && evidence.files.length === 0) found.push('Reported changes, but no file in the project changed');
  return found;
}
