import { existsSync, readdirSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { isInside } from './paths';

/** What may follow an option: nothing, a path, a whole number, a name pattern without folders, or one of these words. */
type Option = 'alone' | 'path' | 'number' | 'pattern' | string[];
/**
 * `program`: no command of the shell but a program of its own. It never learns what was quoted, so a dash begins an option there too.
 * `needs`: the option without which it does something else.
 */
interface Look { paths: 'none' | 'any' | 'some'; options: Record<string, Option>; short?: RegExp; program?: true; needs?: string }

const LIST: Look = {
  paths: 'any', short: /^-[1aAlhRrt]+$/,
  options: { path: 'path', literalpath: 'path', recurse: 'alone', force: 'alone', file: 'alone', directory: 'alone', name: 'alone', hidden: 'alone', depth: 'number', filter: 'pattern' },
};
const SHOW: Look = {
  paths: 'some', short: /^-n$/,
  options: { path: 'path', literalpath: 'path', raw: 'alone', totalcount: 'number', head: 'number', first: 'number', tail: 'number', encoding: ['utf8', 'ascii', 'unicode', 'default'] },
};
/**
 * The whole list. Whatever is not here asks as before. Git is left out on purpose: `git status` and `git diff` start whatever
 * the settings of the repository name (core.fsmonitor, a filter, textconv, an external diff), and `git status` writes the index.
 */
const LOOKS: Record<string, Look> = {
  'get-childitem': LIST, dir: LIST, ls: LIST,
  'get-content': SHOW, type: SHOW, cat: SHOW,
  'test-path': { paths: 'some', options: { path: 'path', literalpath: 'path', pathtype: ['leaf', 'container', 'any'] } },
  pwd: { paths: 'none', options: {} },
  // only the names of files; without --files it searches, and then an option can start another program
  rg: { paths: 'any', options: { '-files': 'alone', '-glob': 'pattern', g: 'pattern' }, program: true, needs: '-files' },
};
/** The one way in which Codex sees the real letters of a file on Windows (see `readingRule`). Any other search asks. */
const WHOLE = /^rg -n (?:'\^'|"\^") /;
const WHOLE_LOOK: Look = { paths: 'some', options: {}, program: true };

/** Windows' own PowerShell or an installed PowerShell 7, given one command and nothing that changes how it runs. */
const SHELL = /^(?:"[a-z]:\\+(?:windows\\+system32\\+windowspowershell\\+v1\.0\\+powershell|program files\\+powershell\\+7\\+pwsh)\.exe"|[a-z]:\\+windows\\+system32\\+windowspowershell\\+v1\.0\\+powershell\.exe)(?: -(?:nologo|noprofile|noninteractive))* -command (.+)$/i;
/** Letters, digits and what file names plainly need. No operator, quote, variable, bracket, comma or line break; a star only counts in a filter. */
const PLAIN = String.raw`[\p{L}\p{N}\p{M}_.\\/:*-]`;
const WORD = new RegExp(`(?:"(${PLAIN}(?:${PLAIN}| )*)"|'(${PLAIN}(?:${PLAIN}| )*)'|(${PLAIN}+))(?: +|$)`, 'uy');

/** The inside of a shell call. A quoted command may hold only the other kind of quote. */
function inner(command: string): string | null {
  const body = SHELL.exec(command)?.[1]?.trim();
  if (body === undefined) return command;
  const quote = body[0]!;
  if (quote !== '"' && quote !== "'") return body;
  const held = body.slice(1, -1);
  return body.length > 2 && body.endsWith(quote) && !held.includes(quote) ? held : null;
}

/** `ls` must be the shell's own `ls`: Windows also starts a file of that name in the folder. */
const EXTENSIONS = ['', '.com', '.exe', '.bat', '.cmd', '.ps1', '.vbs', '.js', '.lnk'];
const replaced = (name: string, folder: string): boolean => EXTENSIONS.some((end) => existsSync(join(folder, name + end)));

/** A path every shell reads as one inside the project. Bash drops a bare backslash, so the path is checked without them too. */
function within(places: string[], folder: string, path: string): boolean {
  if (/^[\\/]/.test(path) || path.includes('*') || path.includes('..') || path.replaceAll('\\', '').includes('..')) return false;
  // Windows drops a dot or a space at the end of a name, so two spellings would mean one file
  if (/[^.\\/]\.(?=[\\/]|$)| (?=[\\/]|$)/.test(path)) return false;
  const colon = path.indexOf(':');
  if (colon >= 0 && !/^[a-z]:[\\/][^:]*$/i.test(path)) return false;
  const full = isAbsolute(path) ? path : join(folder, path);
  return places.some((place) => isInside(place, full));
}

/** Windows PowerShell follows links while it lists everything below a folder, so no link there may lead out of the project. */
function staysInside(project: string, folder: string): boolean {
  const folders = [folder];
  for (let left = 20_000; folders.length;) {
    let entries;
    const current = folders.pop()!;
    try { entries = readdirSync(current, { withFileTypes: true }); } catch { continue; }
    if ((left -= entries.length) < 0) return false;
    for (const entry of entries) {
      const path = join(current, entry.name);
      if (entry.isSymbolicLink()) { if (!isInside(project, path)) return false; } else if (entry.isDirectory()) folders.push(path);
    }
  }
  return true;
}

/**
 * Commands that only look at places inside the project, so nobody has to be asked: one, or several with `;` between them.
 * Strictly an allow-list: anything not understood here is no plain looking.
 */
export function isLooking(command: string, folder: string, project: string, places: string[] = [project]): boolean {
  if (!isInside(project, folder)) return false;
  // Codex shows the sign ^ inside a quoted command as "'^'"
  const line = inner(command.trim().replaceAll(`"'^'"`, '^'));
  // a `;` inside quotes would leave half a quote behind, and that is not understood either
  return line !== null && line.split(';').every((one) => looks(one.trim(), folder, project, places));
}

function looks(command: string, folder: string, project: string, places: string[]): boolean {
  const whole = WHOLE.test(command);
  const line = whole ? command.replace(WHOLE, 'rg ') : command;
  const words: { text: string; quoted: boolean }[] = [];
  WORD.lastIndex = 0;
  while (WORD.lastIndex < line.length) {
    const found = WORD.exec(line);
    if (!found) return false;
    words.push({ text: (found[1] ?? found[2] ?? found[3])!, quoted: found[3] === undefined });
  }
  const [first, ...rest] = words;
  if (!first || first.quoted) return false;
  const name = first.text.toLowerCase();
  const look = whole ? WHOLE_LOOK : Object.hasOwn(LOOKS, name) ? LOOKS[name]! : undefined;
  if (!look || replaced(name, folder) || replaced(name, project)) return false;
  // Windows PowerShell hands `"a b\"` on so that the quote after the backslash no longer ends the word, and what follows is cut anew
  if (look.program && rest.some((one) => one.text.endsWith('\\'))) return false;
  const seen: string[] = [];
  // rg follows no link by itself, so nothing below a folder has to be searched for one, unless the user's own settings for rg may say otherwise
  const settings = name === 'rg' ? process.env['RIPGREP_CONFIG_PATH'] : undefined;
  // settings that stand in the project could be written by whoever asks, and name a program to start
  if (settings && (!isAbsolute(settings) || isInside(project, settings))) return false;
  let deep = Boolean(settings) && !whole, needed = !look.needs;
  for (let i = 0; i < rest.length; i++) {
    const { text, quoted } = rest[i]!;
    if (!text.startsWith('-') || (quoted && !look.program)) {
      if (!within(places, folder, text)) return false;
      seen.push(text);
      continue;
    }
    if (look.short?.test(text)) { deep ||= /r/i.test(text); continue; }
    const key = text.slice(1).toLowerCase();
    const option = Object.hasOwn(look.options, key) ? look.options[key]! : undefined;
    if (!option) return false;
    needed ||= key === look.needs;
    deep ||= key === 'recurse' || key === 'depth';
    if (option === 'alone') continue;
    const value = rest[++i];
    if (!value || (!value.quoted && value.text.startsWith('-'))) return false;
    if (option === 'path') { if (!within(places, folder, value.text)) return false; seen.push(value.text); }
    else if (option === 'number') { if (!/^\d{1,6}$/.test(value.text)) return false; }
    else if (option === 'pattern') { if (/[\\/:]|\.\./.test(value.text) || (look.program && !value.quoted && value.text.includes('*'))) return false; } // bash would put file names there
    else if (!option.includes(value.text.toLowerCase())) return false;
  }
  if (!needed) return false;
  if (deep && !(seen.length ? seen : ['.']).every((path) => { const full = isAbsolute(path) ? path : join(folder, path); return staysInside(places.find((place) => isInside(place, full)) ?? project, full); })) return false;
  return look.paths === 'any' || (look.paths === 'some' ? seen.length > 0 : rest.length === 0);
}
