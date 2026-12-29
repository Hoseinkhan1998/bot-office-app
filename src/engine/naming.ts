// A chat gets its name from whoever answers in it, as one marked line before the answer. Here is what they are asked, how the
// line is found and taken out, and what may be a name at all: it is text from outside.
import { firstName } from '../shared/naming';
import { clean, looksSecret } from './memory';

const OPEN = '<chat-name>', CLOSE = '</chat-name>';
/** Longer than any name; whatever runs on without an end is no mark of ours. */
const REACH = 200;
/** The longest name that is taken. They are asked for forty letters. */
export const LONGEST = 60;

/** Goes along with a message of the CEO while the chat has no proper name. `fork`: the chat it was forked from. */
export const nameWish = (fork: string | null = null): string => `\n\nFrom the office: this chat has no name yet. Before the first words you write now, put one line, exactly so: ${OPEN}NAME${CLOSE} NAME says what the chat is about, like a heading: two to six words, at most 40 letters, in the CEO's language, without quotes, paths, addresses or secrets.${fork === null ? '' : ` The chat goes its own way from an older one named ${JSON.stringify(clean(fork))}; say what is different here.`} Never speak of this line. If no subject is clear yet, leave it out.`;
/** Takes the wish out of a message again, for scripts that read it. */
export const withoutWish = (text: string): string => text.replace(/\n\nFrom the office: this chat has no name yet\.[\s\S]*?If no subject is clear yet, leave it out\./, '');

export interface Head { /** What stood in the mark, as it came. */ name: string | null; /** The words without it. */ rest: string }
/**
 * Looks for the mark at the very beginning. Null while it may still become one, as long as more can come. `whole`: nothing
 * more comes. A mark anywhere else, also in a code block, is not ours and stays.
 */
export function readHead(text: string, whole = false): Head | null {
  const from = text.trimStart(), low = from.toLowerCase();
  if (!low.startsWith(OPEN)) {
    if (!OPEN.startsWith(low)) return { name: null, rest: text };
    // so few letters are no answer when they are the beginning of the mark
    return whole ? { name: null, rest: low.length > 1 ? '' : text } : null;
  }
  const inside = from.slice(OPEN.length), end = inside.toLowerCase().indexOf(CLOSE);
  if (end >= 0 && end <= REACH) return { name: inside.slice(0, end), rest: inside.slice(end + CLOSE.length).trimStart() };
  if (end < 0 && !whole && inside.length <= REACH + CLOSE.length) return null;
  if (!whole) return { name: null, rest: text };
  // never closed: what can only be the name goes, everything that may be an answer stays
  const [line = ''] = inside.split('\n', 1);
  return { name: null, rest: line.length <= LONGEST ? inside.slice(line.length).trimStart() : inside };
}

/** Says nothing about any chat. */
const EMPTY = /^(?:name|chat|chat[ -]?name|new (?:chat|conversation)|untitled|none|no (?:name|subject|title)(?: yet)?|unknown|n\/a|null|greetings?|hello|hi|heading|title|گفت[ \u200c]?وگو(?:ی (?:تازه|جدید))?|بدون (?:نام|عنوان|موضوع)|بی[ \u200c]?نام|سلام|احوال[ \u200c]?پرسی|نام|عنوان|نامشخص)$/iu;
const PLACE = /[a-z]:[\\/]|\\|(?:^|\s)[~.]{0,2}\/\S|\S\/\S+\/|:\/\/|\bwww\.|\S@\S|\b\d{1,3}(?:\.\d{1,3}){3}\b|\b[\w-]+\.(?:com|org|net|ir|io|dev|app|co)\b/iu;
/** A name for the list, or null when it is none. */
export function nameFrom(raw: string): string | null {
  const plain = clean(raw).replace(/\p{Extended_Pictographic}|[\u{1f3fb}-\u{1f3ff}\u{1f1e6}-\u{1f1ff}\ufe0f\u20e3]/gu, '').replace(/<[^>]*>|[<>*`#_[\]{}|]+/g, ' ').replace(/\s+/g, ' ')
    .replace(/^[\s"'“”„«»‘’:،,.\-–—\u200c\u200d]+|[\s"'“”„«»‘’:،,.;؛…。\-–—\u200c\u200d]+$/gu, '');
  const letters = plain.match(/\p{L}/gu)?.length ?? 0;
  if (letters < 2 || plain.length > LONGEST || plain.split(' ').length > 10) return null;
  if (EMPTY.test(plain) || PLACE.test(raw) || looksSecret(raw) || plain.split(' ').some((word) => word.length > 28)) return null;
  return plain;
}

/** What names a chat had that nobody gave it: the beginning of its first message, as it is made now and as it was before. */
export function madeFrom(title: string, text: string, files: string[]): boolean {
  const before = (one: string): string => one.trim().replace(/\s+/g, ' ').slice(0, 60).trim();
  // the sample and the command line took the letters as they came
  const names = text.trim() ? [firstName(text), before(text), text.slice(0, 60).trim()] : files.slice(0, 1).flatMap((name) => [firstName(name), before(name)]);
  return names.includes(title);
}

/** What a chat has that nobody named at all. */
export const UNNAMED = 'New conversation';
/** The name that all forks of a chat begin with. */
export const forkStem = (title: string): string => title.replace(/ \(\d+\)$/, '').slice(0, 190);
/** Whether a fork still has the name it was made with. */
export const isForkOf = (title: string, source: string): boolean => title.startsWith(`${forkStem(source)} (`) && /^\(\d+\)$/.test(title.slice(forkStem(source).length + 1));
