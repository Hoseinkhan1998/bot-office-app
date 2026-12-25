import { existsSync, realpathSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, parse, relative, resolve } from 'node:path';
import { Problem, type ProblemCode } from '../shared/problem';

/** The real place a path points to, following junctions, even when its last parts do not exist yet. */
export function realPath(path: string): string {
  let head = resolve(path);
  const tail: string[] = [];
  while (!existsSync(head) && dirname(head) !== head) {
    tail.unshift(basename(head));
    head = dirname(head);
  }
  return join(existsSync(head) ? realpathSync.native(head) : head, ...tail);
}

/** True when `path` really is `folder` or inside it. Windows compares names without case. */
export function isInside(folder: string, path: string): boolean {
  const from = realPath(folder).toLowerCase();
  const to = realPath(isAbsolute(path) ? path : join(folder, path)).toLowerCase();
  const between = relative(from, to);
  return between === '' || (!/^\.\.([\\/]|$)/.test(between) && !isAbsolute(between));
}

/**
 * Why a change at this path needs a yes of its own: Git runs what stands in its own folder, and nothing the office
 * compares looks into the folders of installed packages. Checked as written and as Windows really opens it.
 */
export function guarded(folder: string, path: string): 'git' | 'packages' | null {
  const full = isAbsolute(path) ? path : join(folder, path);
  const inside = (one: string): string => (isInside(folder, one) ? relative(realPath(folder), realPath(one)) : realPath(one));
  // a stream, dots and spaces at the end, and the short name all open the same folder
  const parts = [isAbsolute(path) ? '' : path, inside(full)].flatMap((one) => one.split(/[\\/]+/)).map((one) => one.replace(/^([a-z]):/i, '$1').replace(/:.*$/, '').replace(/[. ]+$/, '').toLowerCase());
  if (parts.some((one) => one === '.git' || /^git~\d+$/.test(one))) return 'git';
  return parts.some((one) => ['node_modules', '.venv', '__pycache__'].includes(one)) ? 'packages' : null;
}

/** Folders that may never be a project, with the reason; null when the folder is fine. */
export function projectProblem(folder: string): Problem | null {
  if (!isAbsolute(folder) || folder.startsWith('\\\\')) return new Problem('folder-remote', 'A project must be a folder on this computer.');
  if (!existsSync(folder) || !statSync(folder).isDirectory()) return new Problem('folder-missing', 'This folder does not exist.');
  const real = realPath(folder);
  if (parse(real).root.toLowerCase() === real.toLowerCase()) return new Problem('folder-drive', 'A whole drive cannot be a project.');
  const env = process.env;
  const home = homedir();
  if (isInside(real, home)) return new Problem('folder-home', 'The home folder cannot be a project.');
  const closed: [string | undefined, ProblemCode, string][] = [
    [tmpdir(), 'folder-temp', 'The Temp folder cannot hold a project: some tools do not ask for permission there.'],
    [env['TEMP'], 'folder-temp', 'The Temp folder cannot hold a project: some tools do not ask for permission there.'],
    [env['SystemRoot'], 'folder-system', 'A Windows folder cannot be a project.'],
    [env['ProgramFiles'], 'folder-system', 'A program folder cannot be a project.'],
    [env['ProgramFiles(x86)'], 'folder-system', 'A program folder cannot be a project.'],
    [env['ProgramData'], 'folder-system', 'A program folder cannot be a project.'],
    [env['APPDATA'], 'folder-system', 'An application data folder cannot be a project.'],
    [env['LOCALAPPDATA'], 'folder-system', 'An application data folder cannot be a project.'],
  ];
  for (const name of ['.codex', '.claude', '.gemini', '.ssh']) closed.push([join(home, name), 'folder-tool', 'This folder belongs to another tool.']);
  for (const [root, code, why] of closed) if (root && (isInside(root, real) || isInside(real, root))) return new Problem(code, why);
  return null;
}
