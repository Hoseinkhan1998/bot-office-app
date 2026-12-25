// Notices when letters outside ASCII were destroyed. Windows PowerShell reads UTF-8 in the code page of Windows and the console
// prints it in another one; whoever writes back what it showed destroys the file. This is worked out from the text that was
// lost: its broken forms are computed and looked for, so a translation or a file that was broken before raises nothing.
import { isUtf8 } from 'node:buffer';
import type { Damage } from '../shared/engine-types';
import { CONSOLE, PRINTED, WINDOWS } from './codepages';

/** How much searching one file may cost, in letters looked at: about a second. Words are left out evenly beyond that. */
const WORK = 1_000_000_000;
const MOST = 40;

const upper = (table: (byte: number) => string): string[] => Array.from({ length: 128 }, (_, i) => table(i + 128));
const TABLES: string[][] = [
  ...WINDOWS.map((page) => { const read = new TextDecoder(`windows-${page}`); return upper((byte) => read.decode(Uint8Array.of(byte))); }),
  ...[...Object.values(CONSOLE), ...Object.values(PRINTED)].map((all) => upper((byte) => all[byte - 128]!)),
];
// eslint-disable-next-line no-control-regex
const HIDDEN = /[\x00-\x1f\x7f-\x9f\xad]/g;

/** Every form in which a word without ASCII letters comes back from a wrong reading, without the question marks. */
export function brokenForms(word: string): string[] {
  const bytes = Buffer.from(word, 'utf8');
  const found = new Set<string>();
  for (const table of TABLES) {
    let form = '';
    for (const byte of bytes) form += table[byte - 128];
    // people and models leave out what cannot be seen
    for (const one of [form, form.replace(HIDDEN, ''), form.replaceAll('\xa0', ' ')]) if (one !== word && !/^[?\s]*$/.test(one)) found.add(one);
  }
  return [...found];
}

const linesOf = (text: string): string[] => text.replace(/^\ufeff/, '').split(/\r\n|\r|\n/);
const count = (text: string, part: string): number => { let n = 0; for (let at = text.indexOf(part); at >= 0; at = text.indexOf(part, at + part.length)) n++; return n; };
/** The lines of `all` that are not in `other`, with their numbers. */
function without(all: string[], other: string[]): { line: string; at: number }[] {
  const left = new Map<string, number>();
  for (const line of other) left.set(line, (left.get(line) ?? 0) + 1);
  return all.flatMap((line, i) => { const n = left.get(line) ?? 0; if (n) left.set(line, n - 1); return n ? [] : [{ line, at: i + 1 }]; });
}
interface Word { word: string; before: string; after: string }
/** The words outside ASCII of a text, with the letters beside them. Signs alone, such as a Persian question mark, may be changed on purpose. */
const wordsOf = (line: string): Word[] => [...line.matchAll(/[^\x00-\x7f]+/g)]
  .filter(([word]) => /[\p{L}\p{N}\p{So}\p{Sm}]/u.test(word))
  .map((found) => ({ word: found[0], before: line[found.index - 1] ?? '', after: line[found.index + found[0].length] ?? '' }));

/** The lines that a change took out of a file. */
export const goneFrom = (before: string, after: string): string[] => without(linesOf(before), linesOf(after)).map((one) => one.line);

/** Places where lost text stands in a broken form. `gone` are the lines that were lost; without it those of this very file. */
export function damageIn(path: string, before: string, after: string, gone: string[] = goneFrom(before, after)): Damage[] {
  const added = without(linesOf(after), linesOf(before));
  if (!added.length) return [];
  const now = added.map((one) => one.line).join('\n');
  const was = gone.join('\n');
  const words = new Map<string, Word>();
  for (const line of gone) for (const one of wordsOf(line)) words.set(`${one.before}|${one.word}|${one.after}`, one);
  let all = [...words.values()];
  const step = Math.ceil((all.length * TABLES.length * 2 * now.length) / WORK);
  if (step > 1) all = all.filter((_, i) => i % step === 0);
  all = all.filter(({ word }) => count(now, word) < count(was, word));
  if (!all.length) return [];

  const starts: number[] = [];
  let sum = 0;
  for (const { line } of added) { starts.push(sum); sum += line.length + 1; }
  const hits: { from: number; to: number; right: string }[] = [];
  const look = (form: string, { word, before: left, after: right }: Word, sure: boolean): void => {
    let more: boolean | null = null;
    for (let at = now.indexOf(form); at >= 0; at = now.indexOf(form, at + form.length)) {
      if (hits.length > 2000) return;
      const end = at + form.length;
      const beside = (index: number): string => { const one = now[index] ?? ''; return one === '\n' ? '' : one; };
      // short forms can stand there by chance, so what is beside them must be the same
      if (!sure && (beside(at - 1) !== left || beside(end) !== right || (form.length < 3 && /^\s?$/.test(left) && /^\s?$/.test(right)))) continue;
      if (!(more ??= count(now, form) > count(was, form))) return;
      hits.push({ from: at, to: end, right: word });
    }
  };
  for (const one of all) {
    for (const form of brokenForms(one.word)) look(form, one, form.length >= 4 && !form.includes('??'));
    // printed letter by letter, or byte by byte
    for (const length of new Set([one.word.length, Buffer.byteLength(one.word)])) look('?'.repeat(length), one, false);
  }
  if (now.includes('\ufffd')) {
    for (const found of now.matchAll(/\ufffd[\ufffd?]*/g)) {
      const from = found.index, to = from + found[0].length;
      const one = all.find((word) => (now[from - 1] ?? '\n') === (word.before || '\n') && (now[to] ?? '\n') === (word.after || '\n')) ?? all[0]!;
      if (count(was, found[0]) < count(now, found[0])) hits.push({ from, to, right: one.word });
    }
  }

  hits.sort((a, b) => a.from - b.from || b.to - a.to);
  const damage: Damage[] = [];
  let last = -1, line = 0, open: Damage | null = null, openLine = -1;
  for (const hit of hits) {
    if (hit.from < last) continue;
    while (line + 1 < starts.length && starts[line + 1]! <= hit.from) line++;
    // words that belong together are told together
    if (open && openLine === line && /^[ \t]{1,2}$/.test(now.slice(last, hit.from))) {
      open.broken += now.slice(last, hit.to);
      open.right += ` ${hit.right}`;
    } else {
      if (damage.length >= MOST) break;
      open = { path, line: added[line]!.at, right: hit.right, broken: now.slice(hit.from, hit.to) };
      openLine = line;
      damage.push(open);
    }
    last = hit.to;
  }
  return damage;
}

/** What a file is made of. Only text that is UTF-8 can be compared. */
export function readLetters(data: Buffer): { text: string | null; utf8: boolean } {
  // PowerShell's own ">" writes UTF-16
  const wide = data.length > 1 && ((data[0] === 0xff && data[1] === 0xfe) || (data[0] === 0xfe && data[1] === 0xff));
  if (wide || !data.includes(0)) return { text: wide ? null : data.toString('utf8'), utf8: !wide && isUtf8(data) };
  return { text: null, utf8: true };
}

/** Whether a text that nobody touched already shows signs of an earlier wrong reading. */
export function looksBroken(text: string): boolean {
  if (text.includes('\ufffd')) return true;
  // letters of Western code pages that together are the bytes of another letter
  return /(?:[\xc3\xc4\xc5\xd0\xd1\xd8-\xdb][\x80-\xbf\u0152-\u0192\u02c6\u02dc\u2013-\u203a\u20ac\u2122]){2}/.test(text);
}
