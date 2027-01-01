import { app, clipboard, safeStorage, shell, type BrowserWindow } from 'electron';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { problemWith, type Schema } from '../../engine/check';
import type { Engine } from '../../engine/engine';
import type { Holder, WebTab, WebTabs } from '../../engine/web';
import { CHROME_TAB, type ChromeEvent } from '../../shared/chrome-types';
import { CHROME_EVENTS, CHROME_METHODS, chromeChannel, type ChromeMethod } from '../../shared/ipc';
import { Problem } from '../../shared/problem';
import type { Where } from '../../shared/web-types';
import { answer } from '../answers';
import { SAMPLE } from '../sample';
import type { Hands } from '../browser/hands';
import { looksOf } from '../browser';
import { Chrome } from './chrome';
import type { Keeper } from './link';

const id: Schema = { type: 'string', minLength: 1, maxLength: 100 };
export const CHROME_INPUTS: Record<ChromeMethod, Schema[]> = {
  state: [], setUp: [], openFolder: [], forget: [], copy: [{ type: 'string', enum: ['address', 'folder'] }], answer: [{ type: 'boolean' }], show: [id], holdTab: [id, { type: 'string', enum: ['pause', 'take', 'give'] }],
};
export function chromeProblem(method: ChromeMethod, args: unknown[]): string | null {
  const schemas = CHROME_INPUTS[method];
  if (args.length !== schemas.length) return `${method} needs ${schemas.length} values`;
  for (const [i, schema] of schemas.entries()) { const problem = problemWith(schema, args[i], `value ${i + 1}`); if (problem) return problem; }
  return null;
}

/** The secret of the pairing, which only this user of Windows can read. */
function keeperAt(file: string): Keeper {
  let known: string | null | undefined;
  return {
    read() {
      if (known === undefined) try { known = existsSync(file) ? safeStorage.decryptString(readFileSync(file)) : null; } catch { known = null; }
      return known;
    },
    write(secret) {
      if (secret === null) { rmSync(file, { force: true }); known = null; return; }
      if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows cannot keep the secret safely now.');
      writeFileSync(`${file}.new`, safeStorage.encryptString(secret));
      renameSync(`${file}.new`, file);
      known = secret;
    },
  };
}

/** The two browsers as the engine sees them. */
export class Browsers implements WebTabs {
  private mine: Chrome | null = null;
  constructor(private readonly hands: Hands) {}
  connect(chrome: Chrome): void { this.mine = chrome; }
  private get there(): Chrome { if (!this.mine) throw new Error('Chrome is not connected to the office now.'); return this.mine; }
  chrome(): boolean { return this.mine?.ready ?? false; }
  open(who: Holder, where: Where): Promise<WebTab> { return where === 'chrome' ? this.there.open(who) : this.hands.open(who); }
  take(tab: string, who: Holder): Promise<WebTab | null> { return tab.startsWith(CHROME_TAB) ? this.there.take(tab, who) : this.hands.take(tab, who); }
  offered(tab: string, projectId: string): { url: string; title: string; own: boolean } { return tab.startsWith(CHROME_TAB) ? this.there.offered(tab) : this.hands.offered(tab, projectId); }
  known(site: string): Promise<boolean> { return this.hands.known(site); }
  numbers(host: string): Promise<string[]> { return this.hands.numbers(host); }
}

export function startChrome(window: BrowserWindow, engine: Promise<Engine>, hands: Hands, trusted: (url: string) => boolean, ports?: readonly number[]): Chrome {
  let ready: Engine | null = null;
  void engine.then((it) => { ready = it; }, () => {});
  const home = join(app.getPath('userData'), 'chrome');
  mkdirSync(home, { recursive: true });
  const folder = join(home, 'Bot Office for Chrome');
  const chrome = new Chrome({
    source: app.isPackaged ? join(process.resourcesPath, 'extension') : join(app.getAppPath(), 'out/extension'), folder,
    keeper: keeperAt(join(home, 'pairing')),
    numbers: (host) => hands.numbers(host),
    nameOf: ({ projectId, employeeId }) => ready?.state().teams[projectId]?.employees.find((one) => one.id === employeeId)?.name ?? '',
    looksOf: looksOf(engine),
    language: () => ready?.state().settings.language ?? 'en',
    stop: (all) => { for (const one of all) void ready?.stopEmployee({ projectId: one.projectId, id: one.employeeId }, one.conversationId).catch((error: Error) => console.error(error.message)); },
    tell: (event: ChromeEvent) => { if (!window.isDestroyed()) window.webContents.send(CHROME_EVENTS, event); },
  }, ports);
  answer(CHROME_METHODS, chromeChannel, chromeProblem, trusted, Promise.resolve({
    state: () => chrome.state(),
    // the sample shows how it looks, and connects to nothing
    setUp: () => { if (SAMPLE) throw new Problem('no-chrome', 'The sample connects to no browser.'); return chrome.setUp(); },
    openFolder: () => { if (existsSync(folder)) shell.showItemInFolder(join(folder, 'manifest.json')); },
    copy: (what: 'address' | 'folder') => clipboard.writeText(what === 'address' ? 'chrome://extensions' : folder),
    answer: (same: boolean) => chrome.answer(same),
    forget: () => chrome.forget(),
    show: (tab: string) => chrome.show(tab),
    holdTab: (tab: string, how: 'pause' | 'take' | 'give') => chrome.holdTab(tab, how),
  }));
  if (!SAMPLE) chrome.start().catch((error: Error) => console.error(`Chrome cannot come to the office now: ${error.message}`));
  return chrome;
}
