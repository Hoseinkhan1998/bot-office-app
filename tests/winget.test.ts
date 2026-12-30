// The command WinGet accepts: `--force` only for a file that is surely not the one it installed.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { updaterOf } from '../src/engine/adapters/common';
import { Program } from '../src/engine/adapters/program';
import { accepted, changedSince, hashOf, recordsFrom, type WingetRecord } from '../src/engine/adapters/winget';

let home: string, target: string;
const sum = (text: string): string => createHash('sha256').update(text).digest('hex');
const says = (...some: Partial<WingetRecord>[]): void => recordsFrom(async () => JSON.stringify(some.map((one) => ({ type: 'portable', hash: sum('as installed'), target, link: '', ...one }))));
beforeEach(() => { home = mkdtempSync(join(tmpdir(), 'winget-خانه-')); target = join(home, 'agy.exe'); writeFileSync(target, 'as installed'); says({}); });
afterEach(() => rmSync(home, { recursive: true, force: true }));
const changed = (path = target): Promise<boolean> => changedSince('antigravity', path);

it('knows the file WinGet installed, however the hash and the path are written', async () => {
  expect(await changed()).toBe(false);
  says({ hash: sum('as installed').toUpperCase(), target: target.toUpperCase().replaceAll('\\', '/') });
  expect(await changed()).toBe(false);
  writeFileSync(target, 'as the tool made it');
  expect(await changed()).toBe(true);
});
it('claims nothing without a clear answer', async () => {
  writeFileSync(target, 'as the tool made it');
  expect(await changed()).toBe(true);
  // an archive has no hash there; anything else is not checked by WinGet
  for (const one of [{ hash: '' }, { hash: 'abc' }, { type: 'zip' }, { type: '' }, { target: join(home, 'other.exe') }, { target: '' }]) { says(one); expect(await changed(), JSON.stringify(one)).toBe(false); }
  says(); expect(await changed()).toBe(false);
  for (const out of ['', 'Access is denied.', 'null', '{}']) { recordsFrom(async () => out); expect(await changed(), out).toBe(false); }
  recordsFrom(async () => { throw new Error('no PowerShell'); }); expect(await changed()).toBe(false);
  // the file is gone, or is no file
  says({}); rmSync(target); expect(await changed()).toBe(false);
  mkdirSync(target); expect(await changed()).toBe(false);
});
it('takes the record of this very program, of the user or of the whole computer', async () => {
  const wide = join(home, 'Program Files'); mkdirSync(wide);
  const other = join(wide, 'agy.exe'); writeFileSync(other, 'changed');
  says({}, { target: other });
  expect([await changed(), await changed(other)]).toEqual([false, true]);
  // found by the short name WinGet made for it
  says({ target: other, link: join(home, 'Links', 'agy.exe') });
  expect(await changed(join(home, 'Links', 'agy.exe'))).toBe(true);
  // a folder that leads to it; Windows lets everybody make this kind
  symlinkSync(wide, join(home, 'way'), 'junction');
  says({ target: other });
  expect(await changed(join(home, 'way', 'agy.exe'))).toBe(true);
});
it('knows a file by its short name too, and never takes another one for it', async ({ skip }) => {
  const folder = join(realpathSync.native(home), 'a folder with a long name'); mkdirSync(join(folder, 'Links'), { recursive: true });
  const long = join(folder, 'agy.exe'), other = join(folder, 'other.exe');
  writeFileSync(long, 'changed'); writeFileSync(other, 'another');
  const short = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8;[Console]::Out.Write((New-Object -ComObject Scripting.FileSystemObject).GetFolder($env:LONG).ShortPath)'], { env: { ...process.env, LONG: folder }, encoding: 'utf8' });
  if (!/~\d/.test(short.slice(short.lastIndexOf('\\')))) skip('this drive gives no short names');
  says({ target: join(short, 'agy.exe') });
  expect([await changed(long), await changed(join(short, 'agy.exe')), await changed(other), await changed(join(short, 'other.exe'))]).toEqual([true, true, false, false]);
  says({ target: long });
  expect([await changed(join(short, 'agy.exe')), await changed(join(short, 'other.exe'))]).toEqual([true, false]);
  // the link itself may be gone; its folder still has two names
  says({ target: long, link: join(short, 'Links', 'agy.exe') });
  expect([await changed(join(folder, 'Links', 'agy.exe')), await changed(join(folder, 'Links', 'other.exe'))]).toEqual([true, false]);
  // PowerShell can be slow to start
}, 30_000);
it('reads a file once, and again when it is another one', async () => {
  const first = hashOf(target);
  expect(hashOf(target)).toBe(first);
  expect(await first).toBe(sum('as installed'));
  writeFileSync(target, 'AS INSTALLED'); utimesSync(target, 1, 1);
  expect(await hashOf(target)).toBe(sum('AS INSTALLED'));
});
it('adds --force only to a command of WinGet, and only then', async () => {
  const own = { command: 'agy update', byHand: false }, winget = updaterOf('winget', 'antigravity', own)!;
  expect(await accepted(winget, 'antigravity', target)).toEqual({ command: 'winget upgrade --id Google.AntigravityCLI --exact', byHand: true, winget: 'same' });
  writeFileSync(target, 'as the tool made it');
  expect(await accepted(winget, 'antigravity', target)).toEqual({ command: 'winget upgrade --id Google.AntigravityCLI --exact --force', byHand: true, winget: 'changed' });
  for (const kind of ['maker', 'scoop', 'copy'] as const) expect((await accepted(updaterOf(kind, 'antigravity', own)!, 'antigravity', target)).command).not.toContain('--force');
});
it('looks at a program again when its file became another one', async () => {
  const program = new Program('antigravity', () => null, async () => ({}), async () => ({ env: { LOCALAPPDATA: home }, home, path: [], arm: false }));
  const at = join(home, 'agy', 'bin', 'agy.exe'); mkdirSync(join(home, 'agy', 'bin'), { recursive: true }); writeFileSync(at, 'one');
  let version = '1.0.0', tries = 0;
  program.try = async (path, kind) => { tries++; return { path, kind, version, how: 'fine', node: null, able: {} }; };
  expect((await program.find())?.version).toBe('1.0.0');
  await program.find(); expect(tries).toBe(1);
  version = '1.1.0'; writeFileSync(at, 'another');
  expect((await program.find())?.version).toBe('1.1.0');
  expect(program.current).toEqual({ path: at, version: '1.1.0', fits: true });
});
