// What stands on the sign of an office: the name of its project, in at most two lines. The name is data and never markup.

/** The width of a text in the bold of the sign at a size, in its pixels. */
export type Measure = (text: string, size: number) => number;
export interface Written { lines: string[]; size: number; cut: boolean }

const parts = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const signs = (text: string): string[] => [...parts.segment(text)].map((one) => one.segment);

/** One line of plain signs: nothing that breaks lines, is invisible or turns the direction of what follows. */
export const plain = (name: string): string => name.replace(/[\p{Cc}\u061c\u200b\u200e\u200f\u2028-\u202e\u2060\u2066-\u2069\ufeff]+/gu, ' ').replace(/\s+/g, ' ').trim();

/** Every way to make two lines of it: at a space, or after a sign that joins the words of a folder's name. */
function halves(text: string): [string, string][] {
  const found: [string, string][] = [];
  for (const { index, 0: at } of text.matchAll(/ |[-_./]+(?=[^-_./ ])/g)) if (index > 0) found.push([text.slice(0, at === ' ' ? index : index + at.length), text.slice(at === ' ' ? index + 1 : index + at.length)]);
  return found;
}
/** As much of it as fits, with a "…" when that is not all. */
function fitting(text: string, room: (text: string) => boolean): string {
  if (room(text)) return text;
  const all = signs(text);
  let low = 0, high = all.length - 1;
  while (low < high) { const middle = Math.ceil((low + high) / 2); if (room(`${all.slice(0, middle).join('').trimEnd()}…`)) low = middle; else high = middle - 1; }
  return `${all.slice(0, low).join('').trimEnd()}…`;
}

/** As large as it can be: `one` is the largest size of a single line, `two` of a pair, `least` the smallest that can still be read. */
export function write(name: string, measure: Measure, width: number, { one, two, least }: { one: number; two: number; least: number }): Written {
  const text = plain(name) || '…';
  const single = Math.min(one, Math.floor((one * width) / Math.max(1, measure(text, one))));
  let best: Written = { lines: [text], size: single, cut: false };
  for (const pair of halves(text)) {
    const size = Math.min(two, Math.floor((two * width) / Math.max(1, ...pair.map((half) => measure(half, two)))));
    if (size > best.size) best = { lines: pair, size, cut: false };
  }
  if (best.size >= least) return best;
  // too long in every way: the first line takes what it can, and the second one is cut
  const room = (words: string): boolean => measure(words, least) <= width;
  let first = halves(text).map(([half]) => half).filter(room).at(-1) ?? '';
  if (measure(first, least) < width * 0.45) { first = ''; for (const sign of signs(text)) { if (!room(first + sign)) break; first += sign; } }
  const second = fitting(text.slice(first.length).trimStart(), room);
  return { lines: [first.trimEnd(), second], size: least, cut: second.endsWith('…') && !text.endsWith(second) };
}
