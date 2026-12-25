// The sample is the same program started once more beside this one, with a folder of its own that is thrown away afterwards.
// So it cannot touch the real office, whatever it does: other process, other data, and no adapter of a real tool in it.
import { app, type BrowserWindow } from 'electron';
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import type { Language } from '../shared/sample';

const PREFIX = 'bot-office-sample-';
const LANGUAGE = '--sample=';
const FOLDER = '--sample-folder=';
const READY = 'sample-is-ready';
const DAY = 86_400_000;

const given = (name: string): string | undefined => process.argv.find((one) => one.startsWith(name))?.slice(name.length);
const make = (): string => mkdtempSync(join(app.getPath('temp'), PREFIX));
/** Only folders made here are ever used, because what is in them gets deleted. */
const ours = (folder: string): boolean => dirname(resolve(folder)) === resolve(app.getPath('temp')) && basename(folder).startsWith(PREFIX);

const language = given(LANGUAGE);
/** This process is the sample. Everything real stays closed in it. */
export const SAMPLE: { language: Language; folder: string } | null = language === undefined ? null : (() => {
  const folder = given(FOLDER);
  return { language: language === 'en' ? 'en' : 'fa', folder: folder && ours(folder) ? folder : make() };
})();

/** The window is there, so the office that opened it may step back. */
export const sampleReady = (): void => { process.stdout.write(`${READY}\n`); };

async function throwAway(folder: string): Promise<void> {
  // the last files are let go a moment after the process has ended
  for (let i = 0; i < 20; i++) {
    try { return rmSync(folder, { recursive: true, force: true }); } catch { await new Promise((done) => setTimeout(done, 500)); }
  }
}

/** What a crash or a sample started by hand has left. A sample that runs now is younger. */
function sweep(): void {
  const temp = app.getPath('temp');
  for (const name of readdirSync(temp).filter((one) => one.startsWith(PREFIX))) {
    try { if (Date.now() - statSync(join(temp, name)).mtimeMs > DAY) rmSync(join(temp, name), { recursive: true, force: true }); } catch { /* next time */ }
  }
}

let running = false;
/** Opens the sample and hides this office until it is left. Agents that work here go on. */
export function openSample(chosen: Language, office: BrowserWindow, forTests: string[]): Promise<void> {
  if (running || SAMPLE) return Promise.resolve();
  running = true;
  try { sweep(); } catch { /* it is only tidying */ }
  const folder = make();
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [...(app.isPackaged ? [] : [app.getAppPath()]), `${LANGUAGE}${chosen}`, `${FOLDER}${folder}`, ...forTests], { stdio: ['ignore', 'pipe', 'ignore'] });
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
