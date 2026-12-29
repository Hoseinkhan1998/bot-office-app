// Looks for a newer version, loads it, and starts its installer when the office is quiet. electron-updater does the loading (only what
// changed, when the server can do that); whether something is ours is decided here, by our own signature, and never by the library.
import { app, shell, type BrowserWindow } from 'electron';
import { CancellationToken, NsisUpdater } from 'electron-updater';
import { spawn } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { statfs } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Hold, UpdateFault, UpdateState } from '../../shared/update-types';
import { CHECK } from '../check-build';
import { faultOf, headersToSend, mayAsk, Refused, RELEASES, sameFile } from './rules';
import { isLater, measured, opened, type Update } from './update-file.mjs';
import { UPDATE_KEYS } from './update-keys.mjs';

const MINUTE = 60_000;
const FIRST = CHECK?.first ?? 1.5 * MINUTE;
const EVERY = CHECK?.every ?? 6 * 60 * MINUTE;
const FEED = CHECK?.feed ?? RELEASES;
/** A server that says nothing for so long will not go on. */
const SILENCE = CHECK ? 6_000 : MINUTE;
/** Between two steps of one job nobody works for a moment. */
const QUIET = 5_000;
/** The loaded installer, what it unpacks and the app beside the old one. */
const ROOM = 5;
// a check build looks only where its check tells it to
const KEYS = CHECK ? (CHECK.feed && CHECK.key ? [CHECK.key] : []) : UPDATE_KEYS;

/** What is remembered over a restart. */
interface Memory { last?: string; from?: string; /** An installer of this version was started. */ tried?: string; resume?: string; fault?: UpdateFault }

const within = <T>(work: Promise<T>, ms: number): Promise<T> => new Promise((done, fail) => {
  const timer = setTimeout(() => fail(Object.assign(new Error('No answer.'), { name: 'TimeoutError' })), ms);
  work.then(done, fail).finally(() => clearTimeout(timer));
});

export class Updates {
  private now: UpdateState;
  private update: Update | null = null;
  private file: string | null = null;
  private memory: Memory = {};
  private readonly store = join(app.getPath('userData'), 'updates.json');
  private updater: NsisUpdater | null = null;
  private timers: NodeJS.Timeout[] = [];
  private freeSince = 0;

  constructor(able: boolean, private readonly wanted: () => boolean, private readonly hold: () => Hold | null, private readonly window: () => BrowserWindow | null, private readonly tell: (state: UpdateState) => void) {
    const version = app.getVersion();
    this.now = { able: able && KEYS.length > 0, version, phase: 'idle', offer: null, loaded: null, fault: null, plan: null, hold: null, from: null, resume: null };
    if (!this.now.able) return;
    try { this.memory = JSON.parse(readFileSync(this.store, 'utf8')) as Memory; } catch { /* the first start of a version that can do this */ }
    const { last, tried, resume, fault } = this.memory;
    if (last && isLater(version, last)) this.memory.from = last;
    // its installer was started, and still this is the old one
    const failed = tried && isLater(tried, version) ? fault ?? 'installer' : fault;
    this.now = { ...this.now, from: this.memory.from ?? null, resume: resume ?? null, fault: failed ?? null };
    this.memory = { last: version, ...(this.memory.from && { from: this.memory.from }), ...(failed && { fault: failed }) };
    this.keep();
    this.timers.push(setTimeout(() => { this.byItself(); this.timers.push(setInterval(() => this.byItself(), EVERY)); }, FIRST), setInterval(() => this.watch(), 1000));
  }

  state(): UpdateState { return this.now; }

  private keep(): void {
    try { writeFileSync(this.store, JSON.stringify(this.memory)); } catch { /* then nobody is told that the app was updated */ }
  }

  private set(change: Partial<UpdateState>): void {
    this.now = { ...this.now, ...change };
    this.tell(this.now);
  }

  private byItself(): void {
    // nobody asked, so nobody hears of a computer without a connection
    if (this.wanted()) void this.look(false);
  }

  /** Everything it asks goes through one session of its own, and this is its only door. */
  private library(): NsisUpdater {
    if (this.updater) return this.updater;
    const updater = new NsisUpdater();
    Object.assign(updater, { logger: null, autoDownload: false, autoInstallOnAppQuit: false, allowDowngrade: false, allowPrerelease: false, disableWebInstaller: true });
    // without this the library makes up an id of the installation and keeps it in a file
    Object.assign(updater, { stagingUserIdPromise: { value: Promise.resolve('') } });
    const { webRequest } = updater.netSession;
    webRequest.onBeforeRequest(({ url }, answer) => answer({ cancel: !mayAsk(url, CHECK !== null) }));
    webRequest.onBeforeSendHeaders(({ requestHeaders }, answer) => answer({ requestHeaders: headersToSend(requestHeaders) }));
    updater.on('download-progress', ({ transferred, total }) => { this.heard = Date.now(); if (this.now.phase === 'loading') this.set({ loaded: { done: transferred, total } }); });
    this.updater = updater;
    return updater;
  }
  private heard = 0;

  async look(asked = true): Promise<void> {
    if (!this.now.able || !['idle', 'newest', 'found'].includes(this.now.phase)) return;
    const before = this.now;
    this.set({ phase: 'looking', ...(asked && { fault: null }) });
    try {
      const updater = this.library();
      const answer = await updater.netSession.fetch(`${FEED}latest/download/update.json`, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(20_000) });
      if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
      const text = await answer.text();
      let update: Update;
      try { update = opened(text, KEYS); } catch (error) { throw new Refused((error as Error).message); }
      if (!isLater(update.version, app.getVersion())) { this.update = null; return this.set({ phase: 'newest', offer: null }); }
      updater.setFeedURL({ provider: 'generic', url: `${FEED}download/v${update.version}/`, useMultipleRangeRequest: false });
      const found = await within(updater.checkForUpdates(), 30_000);
      if (!found?.isUpdateAvailable || !sameFile(found.updateInfo, update)) throw new Refused('latest.yml does not name what was signed.');
      this.update = update;
      const { version, date, size, news } = update;
      this.set({ phase: 'found', offer: { version, date, size, news } });
    } catch (error) {
      const fault = faultOf(error, false);
      // what is not ours is worth a word in the log even when nobody asked
      if (fault === 'refused') { console.error(String(error)); this.update = null; }
      this.set({ phase: this.update ? 'found' : 'idle', offer: this.update ? before.offer : null, ...(asked && { fault }) });
    }
  }

  async load(): Promise<void> {
    const { update } = this;
    if (!update || this.now.phase !== 'found') return;
    const updater = this.library(), token = new CancellationToken();
    this.set({ phase: 'loading', loaded: null, fault: null });
    this.heard = Date.now();
    const watch = setInterval(() => { if (Date.now() - this.heard > SILENCE) token.cancel(); }, 1000);
    try {
      const { bavail, bsize } = await statfs(process.env['LOCALAPPDATA'] ?? app.getPath('userData'));
      if (bavail * bsize < update.size * ROOM) throw Object.assign(new Error('Not enough room.'), { code: 'ENOSPC' });
      const [file] = await updater.downloadUpdate(token);
      if (!file) throw new Error('Nothing was loaded.');
      this.file = file;
      await this.prove();
      this.set({ phase: 'ready', loaded: null });
    } catch (error) {
      this.set({ phase: 'found', loaded: null, fault: faultOf(error, true) });
    } finally { clearInterval(watch); }
  }

  /** The file on the disk is, now, the one we signed. Anything else is deleted. */
  private async prove(): Promise<string> {
    const { file, update } = this;
    if (!file || !update) throw new Refused('There is nothing to install.');
    const found = await measured(file).catch(() => null);
    if (found?.sha512 === update.sha512 && found.size === update.size) return file;
    this.file = null;
    try { rmSync(file, { force: true }); } catch { /* it is not started either way */ }
    throw new Refused('The loaded file is not the one that was signed.');
  }

  install(when: 'free' | 'close' | null): void {
    if (this.now.phase !== 'ready') return;
    const hold = this.hold();
    // at once when nobody works at this very moment; later only after a while without work
    this.freeSince = hold ? 0 : 1;
    this.set({ plan: when, hold });
    if (when === 'free') this.watch();
  }

  seen(): void {
    delete this.memory.from;
    delete this.memory.fault;
    this.keep();
    this.set({ from: null, resume: null, fault: null });
  }

  page(): Promise<void> { return shell.openExternal(RELEASES); }

  /** Tells the window what holds a restart, and restarts when nothing does and that was the wish. */
  private watch(): void {
    if (this.now.phase !== 'ready') return;
    const hold = this.hold();
    if (hold !== this.now.hold) this.set({ hold });
    if (hold) { this.freeSince = 0; return; }
    this.freeSince ||= Date.now();
    if (this.now.plan === 'free' && Date.now() - this.freeSince >= QUIET) void this.restart();
  }

  private async restart(): Promise<void> {
    this.set({ phase: 'leaving' });
    try {
      // looked at before anything is closed, so that the office stays open when it is wrong
      await this.prove();
      // written by the window for a page that starts again; the new version gives it back
      this.memory.resume = String(await this.window()?.webContents.executeJavaScript(`(() => { let draft = ''; try { draft = JSON.parse(window.name).draft ?? ''; } catch { /* nothing was being written */ } return JSON.stringify({ ...JSON.parse(sessionStorage.getItem('kept') ?? '{}'), draft }); })()`) ?? '').slice(0, 200_000);
    } catch (error) { return this.set({ phase: 'found', plan: null, fault: faultOf(error, true) }); }
    // someone may have begun meanwhile
    if (this.hold()) { this.freeSince = 0; return this.set({ phase: 'ready', hold: this.hold() }); }
    app.quit();
  }

  /** Windows itself ends: nothing may be started now. */
  forget(): void { this.file = null; this.now = { ...this.now, plan: null }; }

  /** The last thing before the app is gone, when every agent has ended. Starts the installer if that was the wish. */
  async leave(): Promise<void> {
    for (const timer of this.timers) clearTimeout(timer);
    const { plan } = this.now, { update } = this;
    if (!plan || !update) return;
    // somebody who closed the window before that does not want it back
    const again = this.now.phase === 'leaving';
    try {
      const file = await this.prove();
      this.memory.tried = update.version;
      this.keep();
      await new Promise<void>((done, fail) => {
        const child = spawn(file, ['--updated', '/S', ...(again ? ['--force-run'] : [])], { cwd: dirname(file), detached: true, stdio: 'ignore' });
        child.once('error', fail);
        child.once('spawn', () => { child.unref(); done(); });
      });
    } catch (error) {
      console.error(String(error));
      this.memory.fault = error instanceof Refused ? 'refused' : 'installer';
      this.keep();
      // the user waits for the app to come back
      if (again) app.relaunch();
    }
  }
}
