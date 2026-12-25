// The sample is the same program started once more beside this one, with a folder of its own that is thrown away afterwards.
// So it cannot touch the real office, whatever it does: other process, other data, and no adapter of a real tool in it.
import { app, nativeTheme, type BrowserWindow } from 'electron';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import type { Language } from '../shared/sample';

const PREFIX = 'bot-office-sample-';
const LANGUAGE = '--sample=';
const FOLDER = '--sample-folder=';
const OWNER = '--sample-of=';
const THEME = '--sample-theme=';
const READY = 'sample-is-ready';
/** Longer than a sample needs from its new folder to the lock in it. */
const STARTING = 60_000;

const given = (name: string): string | undefined => process.argv.find((one) => one.startsWith(name))?.slice(name.length);
const make = (): string => mkdtempSync(join(app.getPath('temp'), PREFIX));
/** Only folders made here are ever used, because what is in them gets deleted. */
const ours = (folder: string): boolean => dirname(resolve(folder)) === resolve(app.getPath('temp')) && basename(folder).startsWith(PREFIX);

const language = given(LANGUAGE);
/** This process is the sample. Everything real stays closed in it. */
export const SAMPLE: { language: Language; folder: string; theme: string | undefined } | null = language === undefined ? null : (() => {
  const folder = given(FOLDER);
  return { language: language === 'en' ? 'en' : 'fa', folder: folder && ours(folder) ? folder : make(), theme: given(THEME) };
})();

/** The window is there, so the office that opened it may step back. */
export const sampleReady = (): void => { process.stdout.write(`${READY}\n`); };

async function throwAway(folder: string): Promise<void> {
  // the last files are let go a moment after the process has ended
  for (let i = 0; i < 20; i++) {
    try { return rmSync(folder, { recursive: true, force: true }); } catch { await new Promise((done) => setTimeout(done, 500)); }
  }
}

/** A sample ends with the office that opened it, also when that office ended hard and could tell nobody. */
if (SAMPLE) {
  const owner = Number(given(OWNER));
  if (owner > 0) setInterval(() => { try { process.kill(owner, 0); } catch { app.quit(); } }, 1000);
}

/** Holds the folder of a sample as long as it runs: Windows itself takes the file away with the process, however that ends. */
const LOCK = 'lockfile';
/** Deletes what samples left that ended hard. True when one is too young to be judged. */
export function sweep(temp = app.getPath('temp'), now = Date.now()): boolean {
  let young = false;
  for (const name of readdirSync(temp).filter((one) => one.startsWith(PREFIX))) {
    const folder = join(temp, name);
    try {
      if (existsSync(join(folder, LOCK))) continue;
      if (now - statSync(folder).birthtimeMs < STARTING) young = true;
      else rmSync(folder, { recursive: true, force: true });
    } catch { /* next time */ }
  }
  return young;
}
/** At the start of the office, and once more when everything young has had its time. */
export function tidySamples(): void {
  try { if (sweep()) setTimeout(() => { try { sweep(); } catch { /* it is only tidying */ } }, STARTING + 5000).unref(); } catch { /* it is only tidying */ }
}

let running = false;
/** The user looks at a sample that ends with this office. */
export const sampleOpen = (): boolean => running;
/** Opens the sample and hides this office until it is left. Agents that work here go on. */
export function openSample(chosen: Language, office: BrowserWindow, forTests: string[]): Promise<void> {
  if (running || SAMPLE) return Promise.resolve();
  running = true;
  const folder = make();
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [...(app.isPackaged ? [] : [app.getAppPath()]), `${LANGUAGE}${chosen}`, `${FOLDER}${folder}`, `${OWNER}${process.pid}`, `${THEME}${nativeTheme.themeSource}`, ...forTests], { stdio: ['ignore', 'pipe', 'ignore'] });
    let over = false;
    const back = (): void => { if (!office.isDestroyed()) { office.show(); office.focus(); } };
    const end = (error?: Error): void => {
      if (over) return;
      over = true;
      running = false;
      back();
      void throwAway(folder);
      if (error) fail(error); else done();
    };
    const hide = (): void => { if (!over && !office.isDestroyed()) office.hide(); done(); };
    child.stdout.on('data', (text: Buffer) => { if (String(text).includes(READY)) hide(); });
    child.on('error', end);
    child.on('exit', () => end());
  });
}
