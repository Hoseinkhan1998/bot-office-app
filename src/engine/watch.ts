import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import type { Damage, Evidence, FileDiff, Report, SeenCommand } from '../shared/engine-types';
import { damageIn, goneFrom, looksBroken, readLetters } from './letters';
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

/** Git's files that can make it run a program, by their content: whoever writes them decides what the user's next command does. */
export function gitFiles(folder: string): Snapshot {
  const files: Snapshot = new Map();
  try {
    const at = join(folder, '.git');
    // in a second working folder `.git` is a file that says where the real one is
    const linked = statSync(at).isFile() ? resolve(folder, readFileSync(at, 'utf8').replace(/^gitdir:\s*/, '').trim()) : at;
    let common = linked;
    try { common = resolve(linked, readFileSync(join(linked, 'commondir'), 'utf8').trim()); } catch { /* the usual case */ }
    let hooks: string[] = [];
    try { hooks = readdirSync(join(common, 'hooks')).map((name) => `hooks/${name}`); } catch { /* has none */ }
    if (linked !== at) files.set('.git', readFileSync(at, 'utf8'));
    for (const [root, name] of [[linked, 'commondir'], [linked, 'config.worktree'], ...['config', 'info/attributes', ...hooks].map((one) => [common, one])] as [string, string][]) {
      try { files.set(`.git/${name}`, createHash('sha1').update(readFileSync(join(root, name))).digest('hex')); } catch { /* not there, or a folder */ }
    }
  } catch { /* no Git here */ }
  return files;
}

/** One file as `snapshot` would mark it, or null when it is not there. */
export function markOf(path: string): string | null {
  try { const one = statSync(path); return one.isFile() ? `${one.size}:${one.mtimeMs}` : null; } catch { return null; }
}

/** Larger files are compared, but their text is not kept with the task. */
const SHOWN = 256 * 1024;
const LARGEST = 4 * 1024 * 1024;
const ALL = 30 * 1024 * 1024;
export type Texts = Map<string, { mark: string; text: string | null; utf8: boolean; /** Something outside ASCII stands in it. */ letters: boolean }>;

/** The text of the text files, so that a change can be shown and checked later. Unchanged files come from the last reading. */
export function readTexts(folder: string, files: Snapshot, last: Texts = new Map()): Texts {
  const texts: Texts = new Map();
  let total = 0;
  const sizes = [...files].map(([path, mark]) => ({ path, mark, size: Number(mark.split(':')[0]) }));
  // when it is too much, the few large ones are left out first
  for (const { path, mark, size } of [...sizes.filter((one) => one.size <= SHOWN), ...sizes.filter((one) => one.size > SHOWN)]) {
    if (size > LARGEST || total + size > ALL) continue;
    total += size;
    const old = last.get(path);
    if (old?.mark === mark) { texts.set(path, old); continue; }
    try {
      const read = readLetters(readFileSync(join(folder, path)));
      // eslint-disable-next-line no-control-regex
      texts.set(path, { mark, ...read, letters: read.utf8 && /[^\x00-\x7f]/.test(read.text ?? '') });
    } catch { /* gone in the meantime */ }
  }
  return texts;
}

/** One changed file before and after a round. */
export function diffOf(file: Evidence['files'][number], before: Texts, after: Texts): FileDiff {
  const small = (text: string | null | undefined): string | null | undefined => (text && text.length > SHOWN ? null : text);
  const was = file.change === 'added' ? null : small(before.get(file.path)?.text);
  const is = file.change === 'deleted' ? null : small(after.get(file.path)?.text);
  const hidden = (file.change !== 'added' && typeof was !== 'string') || (file.change !== 'deleted' && typeof is !== 'string');
  return { path: file.path, before: was ?? null, after: is ?? null, hidden };
}

export function difference(before: Snapshot, after: Snapshot): Evidence['files'] {
  const files: Evidence['files'] = [];
  for (const [path, mark] of after) if (before.get(path) !== mark) files.push({ path, change: before.has(path) ? 'changed' : 'added' });
  for (const path of before.keys()) if (!after.has(path)) files.push({ path, change: 'deleted' });
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

/** Text that a round destroyed. `earlier` is what an earlier round left broken; `first` gives such a file as it was before the task. */
export function damageOf(round: Evidence['files'], before: Texts, after: Texts, earlier: Damage[] = [], first: (path: string) => string | null = () => null): Damage[] {
  const found: Damage[] = [];
  const known = new Set(earlier.map((one) => one.path));
  const gone: string[] = [];
  for (const { path, change } of round) {
    const was = before.get(path);
    if (change === 'added' || typeof was?.text !== 'string' || !was.utf8) continue;
    const is = after.get(path);
    if (change === 'deleted') { gone.push(...goneFrom(was.text, '')); continue; }
    if (typeof is?.text === 'string') gone.push(...goneFrom(was.text, is.text));
    if (known.has(path) || !is) continue;
    if (!is.utf8) found.push({ path, line: 0, right: '', broken: '' });
    else if (typeof is.text === 'string') found.push(...damageIn(path, was.text, is.text));
  }
  // text that moved into a new file can be broken on the way
  if (gone.length) for (const { path, change } of round) {
    const is = after.get(path);
    if (change === 'added' && !known.has(path) && typeof is?.text === 'string') found.push(...damageIn(path, '', is.text, gone));
  }
  for (const path of known) {
    const is = after.get(path);
    if (!is) continue;
    const was = first(path);
    if (!is.utf8) found.push({ path, line: 0, right: '', broken: '' });
    if (!is.utf8 || typeof is.text !== 'string') continue;
    const { text } = is;
    found.push(...(was !== null ? damageIn(path, was, text) : earlier.filter((one) => one.path === path && one.broken && text.includes(one.broken))));
  }
  return found;
}

/** How long one look during the work may take, in ms. It runs beside everything else the app does. */
const GLANCE = 40;
/**
 * Text that stands in a broken form right now, while the work goes on. Only files that had letters outside ASCII are looked at,
 * the named ones first, and only while there is time. `looked` remembers what was already read.
 */
export function brokenNow(folder: string, paths: Iterable<string>, before: Texts, looked: Map<string, string>): Damage[] {
  const found: Damage[] = [];
  const end = performance.now() + GLANCE;
  let n = 0;
  for (const path of paths) {
    const was = before.get(path);
    if (!was?.letters || was.text === null) continue;
    if (++n % 50 === 0 && performance.now() > end) break;
    try {
      const full = `${folder}/${path}`;
      const { size, mtimeMs } = statSync(full);
      const mark = `${size}:${mtimeMs}`;
      if (mark === (looked.get(path) ?? was.mark) || size > SHOWN) continue;
      looked.set(path, mark);
      const is = readLetters(readFileSync(full));
      if (is.utf8 && is.text !== null) found.push(...damageIn(path, was.text, is.text));
      if (performance.now() > end) break;
    } catch { /* gone in the meantime */ }
  }
  return found;
}

const times = (text: string, part: string): number => text.split(part).length - 1;
/** The same letters written as codes are the same text. */
const decoded = (text: string): string => text.replace(/\\u\{?([0-9a-f]{4,6})\}?|&#x([0-9a-f]{2,6});|&#(\d{2,7});/gi, (all, js?: string, hex?: string, plain?: string) => {
  const code = plain ? Number(plain) : parseInt((js ?? hex)!, 16);
  return code <= 0x10ffff ? String.fromCodePoint(code) : all;
});
/** What stands where a word of the old text was: the new line that is most like the old one. */
function instead(before: string, after: string, word: string): { line: number; text: string } {
  const old = before.split(/\r?\n/), now = after.split(/\r?\n/);
  const kept = new Set(now);
  const at = Math.max(0, old.findIndex((line) => line.includes(word) && !kept.has(line)));
  const from = old[at]!.indexOf(word), left = old[at]!.slice(0, Math.max(0, from)), right = old[at]!.slice(from + word.length);
  let best = { line: at + 1, text: '' }, most = 0;
  const known = new Set(old);
  for (const [i, line] of now.entries()) {
    if (known.has(line)) continue;
    let a = 0, b = 0;
    while (a < left.length && line[a] === left[a]) a++;
    while (b < right.length && b < line.length - a && line[line.length - 1 - b] === right[right.length - 1 - b]) b++;
    // the word ends where the text after it begins again
    const next = right.slice(0, 3), stop = next ? line.indexOf(next, a) : line.length;
    if (a + b > most && a === left.length && stop >= a) { most = a + b; best = { line: i + 1, text: line.slice(a, stop).slice(0, 100) }; }
  }
  return best;
}

/** Words that were seen broken during the work and did not come back, although nobody named them in the task. */
export function guessed(seen: Damage[], before: (path: string) => string | null, after: Texts, asked: string): Damage[] {
  const found = new Map<string, Damage>();
  for (const { path, right } of seen) {
    const was = before(path), is = after.get(path);
    if (was === null || typeof is?.text !== 'string') continue;
    const now = decoded(is.text), old = decoded(was);
    for (const word of right.split(' ')) {
      if (!word || asked.includes(word) || times(now, word) >= times(old, word)) continue;
      const { line, text } = instead(was, is.text, word);
      found.set(`${path}|${word}`, { path, line, right: word, broken: text, guess: true });
    }
  }
  return [...found.values()];
}

/** Says of a report that calls something old whether the office saw it before the round. */
const OLD = /\balready\b|pre-?existing|\bexisting\b|\bbefore\b|\bprevious|\bearlier\b|\bolder\b|(?:not|isn't) (?:caused|part)|(?:outside|beyond) (?:of )?(?:this|the|my) (?:task|change)|unrelated|از قبل|قبلا|پیش از این|موجود|قدیمی|خارج از|بیرون از/i;
const LETTERS = /unreadable|garbled|mojibake|encoding|broken (?:letters|text|characters)|corrupt|ناخوانا|خراب|به.?هم.?ریخته|کدگذاری|نویسه|حروف|کاراکتر/i;
export function knownBefore(report: Report, round: Evidence['files'], before: Texts, after: Texts): string[] {
  const found = new Set<string>();
  const said = [report.summary, ...report.problems, report.next].flatMap((one) => one.split(/\n|(?<=[.;؛!؟?])\s/)).filter((one) => OLD.test(one));
  const changed = new Set(round.filter((one) => one.change === 'changed').map((one) => one.path));
  const paths = [...changed, ...[...before.keys()].filter((path) => !changed.has(path) && after.has(path) && said.some((one) => one.includes(path)))];
  for (const one of said) {
    for (const [, quote] of one.matchAll(/[«"“'`]([^«»"“”'`]{3,80})[»"”'`]/g)) {
      for (const path of paths) {
        const was = before.get(path)?.text, is = after.get(path)?.text;
        if (quote === path || typeof was !== 'string' || typeof is !== 'string') continue;
        if (was.includes(quote!)) found.add(`"${quote}" was already in ${path} before this round`);
        else if (is.includes(quote!)) found.add(`"${quote}" was NOT in ${path} before this round, it came with this work`);
      }
    }
    if (LETTERS.test(one)) for (const path of paths) {
      const was = before.get(path);
      if (typeof was?.text !== 'string' || (was.utf8 && !/[^\x00-\x7f]/.test(was.text))) continue;
      const sample = /[^\x00-\x7f]{2,30}/.exec(was.text)?.[0];
      found.add(!was.utf8 || looksBroken(was.text) ? `the letters in ${path} were already broken before this round` : `the letters in ${path} were readable before this round${sample ? `, for example "${sample}"` : ''}`);
    }
  }
  return [...found].slice(0, 10);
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

/** What the office itself saw of pages: the tools that were used, sizes of windows and pages, and paths. */
export interface Looked { tools: ReadonlySet<string>; sizes: ReadonlySet<number>; paths: ReadonlySet<string> }
const PROGRAM = /^[\s"'&]*(?:[\w:./\\-]+\.(?:exe|cmd|ps1|bat|sh)\b|(?:npm|npx|pnpm|yarn|bun|node|deno|python3?|py|git|curl|powershell|pwsh|cmd|rg|grep|findstr|cat|type|tsc|vitest|jest|go|cargo|dotnet|start|get-\w+|select-\w+|invoke-\w+)(?=\s|$))/i;
/** Whether a check that is told in words, or as a call written in any way, is something the office saw. */
function sawPage(claim: string, { tools, sizes, paths }: Looked): boolean {
  if (!tools.size || PROGRAM.test(claim)) return false;
  const words = claim.replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0));
  // people write the call in many ways
  const tool = /^\W*(?:const \w+ = )?(?:await )?(?:tools\.)?(?:mcp__)?(?:office\W*?_*)?(page_(?:open|look|act))\b/i.exec(words)?.[1]?.toLowerCase();
  if (tool ? !tools.has(tool) : !/\b(?:page|browser|screenshot|picture|viewport|click\w*)\b|صفحه|مرورگر|عکس|تصویر|نمای|کلیک/i.test(words)) return false;
  if (!tool && /\b(?:click|type[ds]?\b|typing|press)|کلیک|تایپ|فشار|زدن دکمه/i.test(words) && !tools.has('page_act')) return false;
  const named = [...words.matchAll(/(?:\bwidth|\bwide|عرض|پهنا)\D{0,12}(\d{3,4})(?!\d)|(?<!\d)(\d{3,4})\s*(?:px|pixels?|wide|پیکسل|[x×*]\s*\d)/gi)].map((one) => Number(one[1] ?? one[2]));
  if (named.some((size) => !sizes.has(size))) return false;
  return [...words.matchAll(/[\w./-]+\.html?\b/gi)].every(([path]) => [...paths].some((seen) => { const [bare] = seen.split(/[?#]/); return `/${path.replace(/^.*?:\/\/[^/]+/, '').replace(/^[./]+/, '')}`.endsWith(bare === '/' ? '/index.html' : bare!); }));
}

/** Files that were read as they are now, by their path in the project, and the folders a claim may name them in. */
export interface Read { paths: ReadonlySet<string>; folders: string[] }
const READING = /\b(?:re-?)?(?:read|reading|view(?:ed|ing)?|inspect(?:ed|ing|ion)?|review(?:ed|ing)?)\b|خواند|بازخوانی|خوانش|مرور(?!گر)/i;
/** Something else than reading is claimed too, and reading does not prove that. */
const DOING = /\b(?:run|runs|ran|running|tests?|tested|npm|npx|node|builds?|built|lint\w*|compil\w*|execut\w*|open(?:ed)?|page|browser|click\w*|diff|search\w*|grep)\b|اجرا|تست|آزمون|آزمایش|کامپایل|کلیک|مرورگر|صفحه|جستجو|جست‌وجو/i;
/** Whether a claimed reading is one the office saw. Every file it names must have been read after its last change. */
function sawRead(claim: string, { paths, folders }: Read, files: Evidence['files']): boolean {
  if (!paths.size || PROGRAM.test(claim)) return false;
  const plain = (text: string): string => text.replaceAll('\\', '/').toLowerCase();
  let words = plain(claim);
  for (const folder of folders) words = words.replaceAll(`${plain(folder)}/`, '');
  const named = [...words.matchAll(/[\p{L}\p{N}_@.:/~+-]*[\p{L}\p{N}_-]\.[a-z][a-z0-9]{0,9}(?![\p{L}\p{N}_])/gu)].map(([one]) => one.replace(/^\.\//, ''));
  const rest = named.reduce((left, one) => left.replace(one, ' '), words);
  if (!named.length || !READING.test(rest) || DOING.test(rest)) return false;
  const known = [...new Set([...paths, ...files.filter((one) => one.change !== 'deleted').map((one) => one.path)])];
  const seen = new Set([...paths].map(plain));
  // a name that fits several files is only proven when all of them were read
  return named.every((name) => { const fits = known.map(plain).filter((path) => path === name || path.endsWith(`/${name}`)); return fits.length > 0 && fits.every((path) => seen.has(path)); });
}

/** Claims in a report that nothing the engine saw supports. */
export function unproven(report: Report, evidence: Pick<Evidence, 'files' | 'commands' | 'outside'>, writes: boolean, nameOf: (id: string) => string = (id) => id, looked: Looked | null = null, read: Read | null = null): string[] {
  const found: string[] = [];
  const served = evidence.commands.flatMap((one) => (one.serves ? [one.serves] : []));
  for (const check of report.checks) {
    // looking at a page is no command, but the office did it
    if (looked && sawPage(check.command, looked)) continue;
    if (read && sawRead(check.command, read, evidence.files)) continue;
    const started = /^(?:npm|pnpm|yarn|bun)(?: run)? (\S+)$/.exec(bare(check.command))?.[1];
    if (started && served.some((one) => one.toLowerCase() === started)) continue;
    const proof = proofOf(check.command, evidence.commands);
    if (!proof) found.push(missing(check.command, evidence.commands, nameOf));
    else if (proof.exitCode !== 0 && /\b(pass(ed|es)?|succe\w+|ok|exit(ed)?( with)?( code)? 0)\b|موفق|پاس/i.test(check.result) && !/fail|error|ناموفق|شکست|خطا/i.test(check.result)) {
      found.push(`Reported as successful, but it ended with code ${proof.exitCode}: ${check.command}`);
    }
  }
  if (writes && report.status === 'done' && report.changes.length > 0 && evidence.files.length === 0 && !evidence.outside?.length) found.push('Reported changes, but no file in the project changed');
  return found;
}
