// What WinGet wrote down about a tool it brought here. It does not replace a file that is no longer the one it installed, unless it is
// told `--force`; a tool that renews itself in the background gets there. Everything here only reads.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, realpathSync, statSync } from 'node:fs';
import { basename, dirname, join, normalize } from 'node:path';
import type { Updater } from '../../shared/engine-types';
import { WINGET, type Tool } from './find';

/** `target` is the file it put there and `link` the short name for it. An archive has neither a target nor a hash here. */
export interface WingetRecord { type: string; hash: string; target: string; link: string }

/** Of the user, and of the whole computer in both halves of the registry. PowerShell reads them, because `reg` spoils names in other letters. */
function fromWindows(tool: Tool): Promise<string> {
  const script = `[Console]::OutputEncoding=[Text.Encoding]::UTF8;$o=@(foreach($r in 'HKCU:\\Software','HKLM:\\Software','HKLM:\\Software\\WOW6432Node'){Get-ItemProperty "$r\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${WINGET[tool]}_*" -ErrorAction SilentlyContinue|ForEach-Object{@{type=[string]$_.WinGetInstallerType;hash=[string]$_.SHA256;target=[string]$_.TargetFullPath;link=[string]$_.SymlinkFullPath}}});ConvertTo-Json -InputObject $o -Compress`;
  // the modules of a newer PowerShell would get in the way of this one
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PSMODULEPATH'));
  return new Promise((done) => execFile(join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32\\WindowsPowerShell\\v1.0\\powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 15_000, env }, (_error, out) => done(out ?? '')));
}
let read = fromWindows;
/** For checks, which must not see the records of this computer. */
export function recordsFrom(other: typeof fromWindows): void { read = other; }

async function records(tool: Tool): Promise<WingetRecord[]> {
  try { const found: unknown = JSON.parse(await read(tool)); return Array.isArray(found) ? found as WingetRecord[] : []; } catch { return []; }
}

const markOf = (path: string): string | null => { try { const { size, mtimeMs } = statSync(path); return `${size}|${mtimeMs}`; } catch { return null; } };
const hashes = new Map<string, { mark: string; hash: Promise<string | null> }>();
/** Hundreds of megabytes, so it goes piece by piece, and only once for the same file. Null when it cannot be read, or changed meanwhile. */
export function hashOf(path: string): Promise<string | null> {
  const mark = markOf(path), known = hashes.get(path);
  if (!mark) return Promise.resolve(null);
  if (known?.mark === mark) return known.hash;
  const hash = (async () => {
    const sum = createHash('sha256');
    try { for await (const piece of createReadStream(path, { highWaterMark: 1 << 20 })) sum.update(piece as Buffer); } catch { return null; }
    return markOf(path) === mark ? sum.digest('hex') : null;
  })();
  hashes.set(path, { mark, hash });
  // what could not be read is tried again the next time
  void hash.then((one) => { if (!one && hashes.get(path)?.hash === hash) hashes.delete(path); });
  return hash;
}

const same = (one: string, other: string): boolean => Boolean(one) && normalize(one).toLowerCase() === normalize(other).toLowerCase();
/** The same place without short names (`RUNNER~1`) and without folders that lead elsewhere; as it is written when Windows cannot say. */
const realOf = (path: string): string => { try { return path && realpathSync.native(path); } catch { return path; } };
/** Written the same way, or the same file. Of the link only the folder is resolved: it may lead to another file than the record is about. */
function isAbout(one: WingetRecord, path: string): boolean {
  const heres = [path, realOf(path), join(realOf(dirname(path)), basename(path))];
  const theirs = [one.target, realOf(one.target), one.link, one.link && join(realOf(dirname(one.link)), basename(one.link))];
  return heres.some((here) => theirs.some((their) => same(their, here)));
}
/** Whether the file is surely another one than WinGet put there. No record, no hash or no answer is no. */
export async function changedSince(tool: Tool, path: string): Promise<boolean> {
  const mine = (await records(tool)).find((one) => one.type === 'portable' && isAbout(one, path));
  if (!mine || !/^[0-9a-f]{64}$/i.test(mine.hash)) return false;
  const now = await hashOf(mine.target);
  return now !== null && now !== mine.hash.toLowerCase();
}

/** The command that WinGet will accept for this file. */
export async function accepted(updater: Updater, tool: Tool, path: string): Promise<Updater> {
  return updater.winget && (await changedSince(tool, path)) ? { ...updater, command: `${updater.command} --force`, winget: 'changed' } : updater;
}
