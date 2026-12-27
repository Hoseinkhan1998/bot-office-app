// What belongs to the office itself: its data and its program. Nobody changes them through a command or an edit,
// whatever their level is. Looking at them is free.
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join } from 'node:path';
import { unwrapShell } from '../shared/shell';
import { humanOnly } from './human';
import { isInside, realPath } from './paths';
import type { Ask } from './rules';

const slashes = (path: string): string => path.replace(/[\\/]+/g, '/').replace(/\/$/, '').toLowerCase();
const literal = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The command with its folders written out, so that two ways of naming one place look the same. */
export function spelled(command: string): string {
  const env = (name: string): string | undefined => (/^home$/i.test(name) ? homedir() : process.env[Object.keys(process.env).find((one) => one.toLowerCase() === name.toLowerCase()) ?? '']);
  return unwrapShell(command)
    // a caret or a backtick inside a word says the same word
    .replace(/(\w)[\^`](?=\w)/g, '$1')
    .replace(/%(\w+)%|\$\{(?:env:)?(\w+)\}|\$(?:env:)?(\w+)/gi, (whole, a?: string, b?: string, c?: string) => env((a ?? b ?? c)!) ?? whole)
    .replace(/(^|[\s"'=(])~(?=[\\/])/g, (_, before: string) => before + homedir())
    .replace(/["']/g, '').replace(/[\\/]+/g, '/').replace(/(^|[\s=(])\/([a-z])(?=\/)/gi, '$1$2:').toLowerCase();
}

/** Programs that only show something. Everything else that names a place of the office could change it. */
const SHOWS = /^(?:cd|chdir|pushd|popd|sl|set-location|push-location|get-childitem|gci|dir|ls|get-content|gc|type|cat|head|tail|more|less|wc|test-path|get-item|gi|get-itemproperty|resolve-path|get-filehash|get-acl|stat|file|du|tree|findstr|select-string|sls|rg|grep|where-object|where|select-object|select|sort-object|sort|measure-object|measure|format-table|ft|format-list|fl|out-string|convertfrom-json|write-output|write-host|echo|pwd)(?:\.exe)?$/;
function onlyShows(command: string): boolean {
  if (humanOnly(command) || /\{|\$\(|`/.test(unwrapShell(command))) return false;
  const text = spelled(command).replace(/\d?>\s*&\d|\d?>\s*(?:\/dev\/null|nul\b|\$null)/g, ' ');
  return !text.includes('>') && text.split(/[\n;|&]+/).every((part) => { const first = part.trim().split(/\s+/)[0]!; return first === '' || SHOWS.test(first); });
}
/** Takes away or moves whole folders. */
const TAKES = /(?:^|[\s;|&(])(?:rm|del|erase|rd|rmdir|ri|remove-item|rimraf|mv|move|move-item|mi|ren|rename|rename-item|rni|robocopy|shred|sdelete|find|icacls|takeown|cipher)(?:\.exe)?(?=\s)|rmtree|rmsync|deletetree|directory\]::(?:delete|move)/;

/**
 * Whether this would change a place of the office. `open`: folders in there where the work itself happens.
 * Best effort for commands, like every reading of them: a program can still build a path by itself.
 */
export function changesOffice(ask: Ask, own: string[], open: string[]): boolean {
  if (ask.kind === 'read' || ask.kind === 'web') return false;
  const mine = (path: string): boolean => { const full = isAbsolute(path) ? path : join(ask.folder, path); return own.some((one) => isInside(one, full)) && !open.some((one) => isInside(one, full)); };
  if (ask.kind !== 'command') return ask.paths.some(mine);
  if (!own.length || onlyShows(ask.what)) return false;
  if (mine(ask.folder) || ask.paths.some(mine)) return true;
  let text = spelled(ask.what);
  // the work may name its own folder, also when that lies among the data of the office
  for (const one of open) for (const name of new Set([slashes(one), slashes(realPath(one))])) text = text.replaceAll(`${name}/`, './').replace(new RegExp(`${literal(name)}(?=$|[\\s;|&)},])`, 'g'), '.');
  return own.some((one) => [...new Set([slashes(one), slashes(realPath(one))])].some((place) => {
    const at = (path: string): RegExp => new RegExp(`${literal(path)}(?=$|[/\\s;|&)},:*])`);
    if (at(place).test(text)) return true;
    const above: string[] = [];
    for (let up = dirname(place); up !== dirname(up) && up !== '.'; up = dirname(up)) above.push(slashes(up));
    above.push(place.slice(0, 2));
    const here = slashes(ask.folder);
    const named = (path: string): boolean => here === path || at(path).test(text);
    // the folder around it, and its name on its own: "cd ...; rm 'Bot Office'"
    if (above.length && named(above[0]!) && new RegExp(`(?:^|[\\s/])${literal(basename(place))}(?=$|[/\\s;|&)},:*])`).test(text)) return true;
    if (!TAKES.test(text)) return false;
    // a folder around it goes with everything in it, also by a pattern
    if (above.some((path) => new RegExp(`${literal(path)}/?(?:\\*(?:\\.\\*)?)?(?=$|[\\s;|&)},])`).test(text))) return true;
    if (above.includes(here) && /\s(?:\.\/?)?(?:\*|\.)(?=$|[\s;|&])/.test(text)) return true;
    return [...text.matchAll(/[^\s;|&()]*[*?][^\s;|&()]*/g)].some(([pattern]) => {
      const full = /^[a-z]:/.test(pattern) ? pattern : `${here}/${pattern.replace(/^\.\//, '')}`;
      const rule = new RegExp(`^${literal(full).replace(/\\\*/g, '[^/]*').replace(/\\\?/g, '[^/]')}$`);
      return [place, ...above].some((path) => rule.test(path));
    });
  }));
}

/** Whole paths written in a command, as far as they can be read from it (Codex shows them with doubled separators), to see afterwards what became of them. */
export function namedIn(command: string): string[] {
  const body = unwrapShell(command).replace(/%(\w+)%|\$env:(\w+)/gi, (whole, a?: string, b?: string) => process.env[(a ?? b)!.toUpperCase()] ?? whole).replace(/(^|[\s"'=(])(?:~|\$HOME)(?=[\\/])/g, (_, before: string) => before + homedir());
  return [...body.matchAll(/"([^"\r\n]+)"|'([^'\r\n]+)'|([^\s"'`;|&<>(),]+)/g)].map((one) => (one[1] ?? one[2] ?? one[3])!.trim().replace(/^\/([a-z])\//i, '$1:/').replace(/^([a-z]:|\.\.)[^]*/i, (path) => path.replace(/\\{2,}/g, '\\')))
    .filter((one) => /^[a-z]:[\\/][^*?"<>|:]+$/i.test(one) || /^\.\.[\\/][^*?"<>|:]+$/.test(one));
}
