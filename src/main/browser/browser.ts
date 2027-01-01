// The browser in the office. Every page runs in a view of its own with its own storage, in a sandbox, without Node and
// without anything of ours. Pages are strangers: they get no permission, reach no other protocol, and what they say is
// only shown, never obeyed.
import { app, dialog, session, shell, WebContentsView, type BrowserWindow, type BrowserWindowConstructorOptions, type DownloadItem, type Session, type WebContents } from 'electron';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { copyFile } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { runnable } from '../../engine/scripts';
import { addressOf, isLocal, isNear } from '../../shared/address';
import type { Area, Bounds, BrowserEvent, BrowserState, Fault, Frozen, NoticeKind, PageError, PagePicture, Runnable, Tab, Under } from '../../shared/browser-types';
import { seen } from '../../shared/page-item';
import { comes } from '../../shared/comes';
import { Problem } from '../../shared/problem';
import { guard, headersFor, hostOf as host } from './guard';
import { foundOf, lookScript, scrollOf, scrollScript, type Found } from './pick';
import type { Hold, Lent } from './hands';
import { lineOf } from './line';
import { Runner } from './runner';

const MOST_TABS = 20;
const MOST_ERRORS = 30;
const WORLD = 1001;
/** A page may open a tab only right after a click or a key of the user. */
const AFTER_CLICK = 1200;
/** So much of a file may arrive before the user answers; servers do not wait for ever. */
const MOST_UNASKED = 50_000_000;
const WIDEST = 1600;
const LONGEST = 8000;

interface Page {
  projectId: string;
  id: string;
  url: string;
  title: string;
  view: WebContentsView | null;
  loading: boolean;
  fault: Fault | null;
  errors: PageError[];
  errorCount: number;
  touched: number;
  /** The address being opened; what is told late about an older one no longer counts. */
  heading: string;
  /** The employee who has it. */
  hold: Hold | null;
  /** The user went to another tab while this employee worked. */
  left: boolean;
  /** The user typed something here since the page came. */
  typed: boolean;
  /** The tab that opened it: the user is back there when this one closes. */
  opener: Page | null;
  /** Tabs with the same one can talk to each other, as a sign-in does with the page that asked for it. */
  tie: string;
}

interface Asked { id: string; item: DownloadItem; file: string; name: string; size: number; place: string; from: string; answered: boolean; ended: string | null }

const line = (text: string, most: number): string => seen(text, most).replaceAll('\n', ' ');
const within = <T>(ms: number, work: Promise<T>): Promise<T | null> => Promise.race([work.catch(() => null), new Promise<null>((done) => setTimeout(done, ms, null))]);

/** A name that is safe on Windows and looks like what it is. */
export function fileName(given: string): string {
  const name = line(basename(given.replaceAll('\\', '/')), 200).replace(/[<>:"/\\|?*]/g, '_').replace(/[. ]+$/, '');
  if (!name || /^\.+$/.test(name)) return 'download';
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name) ? `_${name}` : name;
}

function free(folder: string, name: string): string {
  const end = extname(name);
  const start = name.slice(0, name.length - end.length);
  for (let i = 0; ; i++) {
    const file = join(folder, i ? `${start} (${i})${end}` : name);
    if (!existsSync(file)) return file;
  }
}

export class Browser {
  readonly session: Session;
  private pages: Page[] = [];
  /** The project whose tabs are seen; none before the first one. */
  private inFront = '';
  /** The open tab of each project. */
  private readonly actives = new Map<string, string>();
  private bounds: Bounds | null = null;
  /** The view that is on screen now. */
  private shown: WebContentsView | null = null;
  private picking = false;
  private looking = false;
  /** Which page the last picture for drawing shows. */
  private frozen: { page: string; url: string } | null = null;
  private point: { x: number; y: number } | null = null;
  /** Bad certificates of this computer the user went on with, until the app ends. */
  private readonly trusted = new Set<string>();
  private asked: Asked[] = [];
  private notices = 0;
  private refused = new Map<string, number>();
  private timer: NodeJS.Timeout | null = null;
  private said: Record<string, string> = {};
  private readonly runner: Runner;
  private readonly kept: string;
  private readonly incoming: string;

  constructor(private readonly window: BrowserWindow, data: string, private readonly folderOf: (projectId: string) => string, private readonly send: (event: BrowserEvent) => void) {
    this.kept = join(data, 'browser.json');
    this.incoming = join(data, 'browser-incoming');
    rmSync(this.incoming, { recursive: true, force: true });
    this.session = session.fromPartition('persist:browser');
    this.guard();
    this.restore();
    this.runner = new Runner(() => this.changed(), (project, text) => { this.said[project] = (this.said[project] ?? '') + text; this.changed(); }, (project, address) => this.openRun(project, address));
    // after a graphics crash the office starts again and says anew where the page belongs
    // Whatever of our own page has the keyboard, the first Escape ends the pointing and does nothing else: the chat would
    // take it to close itself, and right after the click on the button nothing in the page listens for it yet.
    window.webContents.on('before-input-event', (event, key) => { if (key.type === 'keyDown' && key.key === 'Escape' && this.picking) { event.preventDefault(); void this.pick(false); } });
    window.webContents.on('did-start-navigation', (event) => { if (event.isMainFrame && !event.isSameDocument) { this.bounds = null; this.arrange(); } });
    for (const name of ['minimize', 'restore'] as const) window.on(name as 'minimize', () => { for (const page of this.pages) page.hold?.resized(); });
  }

  // ------------------------------------------------------------- what pages may do

  private guard(): void {
    const ses = this.session;
    const agent = guard(ses, { permission: (what, from) => this.notice('permission', what, from), protocol: (what, from) => this.notice('protocol', what, from), held: (details) => {
      const hold = details.webContentsId === undefined ? null : this.pages.find((one) => one.hold && one.view && !one.view.webContents.isDestroyed() && one.view.webContents.id === details.webContentsId)?.hold;
      return hold ? hold.passes(details.url, details.resourceType === 'mainFrame', /Frame$/.test(details.resourceType), details.method) : null;
    } });
    ses.webRequest.onBeforeSendHeaders((details, callback) => { const requestHeaders = headersFor(details.url, details.requestHeaders, agent); callback(requestHeaders ? { requestHeaders } : {}); });
    // Chromium tells the console of the page about these, but not us
    const failed = (id: number | undefined, kind: string, url: string, why: string): void => {
      const page = kind === 'mainFrame' ? undefined : this.pages.find((one) => one.view && !one.view.webContents.isDestroyed() && one.view.webContents.id === id);
      if (page) this.fault(page, `Request failed: ${why}`, url);
    };
    ses.webRequest.onCompleted((details) => { if (details.statusCode >= 400) failed(details.webContentsId, details.resourceType, details.url, String(details.statusCode)); });
    ses.webRequest.onErrorOccurred((details) => { if (!/ABORTED|BLOCKED_BY_CLIENT/.test(details.error)) failed(details.webContentsId, details.resourceType, details.url, details.error); });
    ses.on('will-download', (event, item, contents) => this.download(event, item, contents));
  }

  private wire(page: Page, contents: WebContents): void {
    const mine = (): boolean => page.view?.webContents === contents;
    contents.setWindowOpenHandler(({ url, disposition }) => {
      if (page.hold?.popup(url)) return { action: 'deny' };
      const from = host(contents.getURL());
      // an empty one is filled by the page that opened it, and is not shown before it has an address
      const empty = !page.hold && disposition === 'new-window' && /^(about:blank)?$/i.test(url);
      const address = /^https?:/i.test(url) ? addressOf(url) : empty ? '' : null;
      if (address === null) this.notice('protocol', url.split(':')[0]!, from);
      else if (Date.now() - page.touched > AFTER_CLICK || this.of(page.projectId).length >= MOST_TABS) this.notice('popup', host(address || contents.getURL()), from);
      else {
        // one click, one tab
        page.touched = 0;
        // a small window waits for an answer or gives one, such as "Continue with Google". A tab an employee has gets no such tie.
        if (!page.hold && disposition === 'new-window') return { action: 'allow', outlivesOpener: true, createWindow: (options) => this.tied(page, address, options) };
        this.load(this.add(address, '', true, page.projectId), address);
      }
      return { action: 'deny' };
    });
    contents.on('will-redirect', (event) => { if (event.isMainFrame && page.hold && !page.hold.leads(event.url)) event.preventDefault(); });
    contents.on('will-frame-navigate', (event) => {
      if (event.isMainFrame && page.hold && /^https?:/i.test(event.url) && !page.hold.leads(event.url)) { event.preventDefault(); return; }
      if (/^https?:/i.test(event.url) || (!event.isMainFrame && /^(about|data|blob):/i.test(event.url))) return;
      event.preventDefault();
      this.notice('protocol', event.url.split(':')[0]!, host(contents.getURL()));
    });
    // a page may close itself; its tab goes with it
    contents.once('destroyed', () => { if (page.view && !this.window.isDestroyed() && this.pages.includes(page) && (page.view.webContents === undefined || mine())) { const { view } = page; page.view = null; if (this.shown === view) this.shown = null; this.window.contentView.removeChildView(view); this.closeTab(page.id); } });
    contents.on('will-attach-webview', (event) => event.preventDefault());
    // a page may not keep the user from leaving
    contents.on('will-prevent-unload', (event) => event.preventDefault());
    contents.on('select-bluetooth-device', (event, _devices, callback) => { event.preventDefault(); callback(''); });
    contents.on('certificate-error', (event, url, error, certificate, callback, isMainFrame) => {
      if (this.trusted.has(`${host(url)} ${certificate.fingerprint}`)) { event.preventDefault(); callback(true); return; }
      if (isMainFrame && url === page.heading) {
        page.fault = { kind: 'certificate', detail: error, mayContinue: isLocal(new URL(url).hostname) };
        this.seenCertificates.set(page.id, `${host(url)} ${certificate.fingerprint}`);
        this.changed();
      }
      callback(false);
    });

    contents.on('input-event', (_event, input) => { if (input.type === 'mouseDown' || input.type === 'keyDown' || input.type === 'rawKeyDown') page.touched = Date.now(); });
    contents.on('before-mouse-event', (event, mouse) => {
      // the window counts its own dots, the employee those of the page, which are larger when the user enlarged it
      if (/^mouse(Down|Wheel)$/.test(mouse.type) && !page.hold) this.used();
      if (!this.picking && page.hold && mouse.type === 'mouseDown') { const by = contents.getZoomFactor(); page.hold.touched({ x: mouse.x / by, y: mouse.y / by }); }
      if (!this.picking || !mine() || page.id !== this.active) return;
      if (mouse.type === 'mouseWheel') return;
      event.preventDefault();
      if (mouse.type === 'mouseMove') { this.point = { x: mouse.x, y: mouse.y }; void this.mark(contents); }
      if (mouse.type === 'mouseDown' && mouse.button === 'left') void this.take(page, contents, mouse.x, mouse.y);
    });
    contents.on('before-input-event', (event, key) => {
      if (key.type !== 'keyDown') return;
      if (!page.hold) { this.used(); if (!key.control && !key.meta && (key.key.length === 1 || key.key === 'Process')) page.typed = true; }
      if (key.key === 'Escape' && this.picking) { event.preventDefault(); void this.pick(false); return; }
      if (page.hold && !/^(Control|Shift|Alt|Meta)$/.test(key.key)) page.hold.touched({ key: key.key });
      if (key.key === 'F5' || (key.control && key.code === 'KeyR')) { event.preventDefault(); this.reload(); }
    });

    contents.on('did-start-navigation', (event) => {
      if (!event.isMainFrame || event.isSameDocument) return;
      page.hold?.moved();
      Object.assign(page, { errors: [], errorCount: 0, fault: null, loading: true, typed: false, heading: event.url });
      if (this.picking && page.id === this.active) void this.pick(false);
      this.changed();
    });
    contents.on('did-redirect-navigation', (event) => { if (event.isMainFrame) page.heading = event.url; });
    const moved = (url: string): void => { if (mine() && /^https?:/i.test(url)) { page.url = url; this.keep(); this.changed(); } };
    contents.on('did-navigate', (_event, url, status) => { page.hold?.answered(status); moved(url); });
    contents.on('did-navigate-in-page', (_event, url, isMainFrame) => { if (isMainFrame) moved(url); });
    contents.on('page-title-updated', (_event, title) => { page.title = line(title, 120); this.keep(); this.changed(); });
    contents.on('did-start-loading', () => { page.loading = true; this.changed(); });
    contents.on('did-stop-loading', () => { page.loading = false; this.changed(); });
    contents.on('did-fail-load', (_event, code, detail, url, isMainFrame) => {
      if (!isMainFrame || url !== page.heading) return;
      // -3: the server had no page for it, so the old one stays
      if (code === -3) { this.stayed(page, contents); return; }
      // the office kept back a form the page sent by itself: the page before it comes back
      if (code === -20 && page.hold && contents.navigationHistory.canGoBack()) { contents.navigationHistory.goBack(); return; }
      if (page.fault?.kind !== 'certificate') page.fault = { kind: code <= -200 && code > -300 ? 'certificate' : 'connect', detail, mayContinue: false };
      if (/^https?:/i.test(url)) page.url = url;
      page.loading = false;
      this.changed();
    });
    contents.on('render-process-gone', (_event, { reason }) => {
      if (reason === 'clean-exit') return;
      page.fault = { kind: 'crashed', detail: reason, mayContinue: false };
      page.loading = false;
      if (this.picking && page.id === this.active) void this.pick(false);
      this.changed();
    });
    contents.on('console-message', ({ level, message, sourceId, lineNumber }) => { if (level === 'error') this.fault(page, message, sourceId && `${sourceId}${lineNumber ? `:${lineNumber}` : ''}`); });
  }

  private stayed(page: Page, contents: WebContents): void {
    page.loading = false;
    const url = contents.getURL();
    page.url = /^https?:/i.test(url) ? url : '';
    page.title = page.url && line(contents.getTitle(), 120);
    this.keep();
    this.changed();
  }

  private readonly seenCertificates = new Map<string, string>();

  private fault(page: Page, text: string, from: string): void {
    page.errorCount = Math.min(999, page.errorCount + 1);
    if (page.errors.length < MOST_ERRORS) page.errors.push({ text: line(text, 300), from: line(from, 200) });
    this.changed();
  }

  /** Says the same thing about the same page at most every few seconds. */
  private notice(kind: NoticeKind, what: string, from: string): void {
    const key = `${kind} ${what} ${from}`;
    const now = Date.now();
    if (now - (this.refused.get(key) ?? 0) < 8000) return;
    if (this.refused.size > 200) this.refused.clear();
    this.refused.set(key, now);
    this.send({ type: 'notice', notice: { key: ++this.notices, kind, what: line(what, 300), from: line(from, 100) } });
  }

  // ------------------------------------------------------------- tabs

  private of(projectId: string): Page[] { return this.pages.filter((one) => one.projectId === projectId); }
  private get active(): string { return this.actives.get(this.inFront) ?? ''; }
  private page(): Page { const mine = this.of(this.inFront); return mine.find((one) => one.id === this.active) ?? mine[0]!; }

  /** Another project is looked at, and with it only its own tabs. Those from before the first project, or from before each had its own, go to it. */
  front(projectId: string | null): void {
    const next = projectId ?? '';
    if (next === this.inFront && this.of(next).length) return;
    if (this.picking) void this.pick(false);
    if (next) {
      this.folderOf(next);
      const waited = this.of(''), active = this.actives.get('');
      const mine = this.of(next).length > 0;
      for (const page of waited) if (page.url) page.projectId = next; else this.drop(page);
      this.pages = this.pages.filter((one) => one.projectId);
      if (!mine && active && this.of(next).some((one) => one.id === active)) this.actives.set(next, active);
      this.actives.delete('');
    }
    this.inFront = next;
    if (!this.of(next).length) this.add();
    // pages of a project that is off the list do not go on running unseen
    for (const page of this.pages) if (page.projectId && page.projectId !== next && page.view && !this.known(page.projectId)) { const { hold } = page; page.hold = null; hold?.closed(); this.drop(page); }
    this.keep();
    this.arrange();
    this.changed();
  }
  private known(projectId: string): boolean { try { this.folderOf(projectId); return true; } catch { return false; } }

  private add(url = '', title = '', front = true, projectId = this.inFront): Page {
    const page: Page = { projectId, id: randomUUID(), url, title, view: null, loading: false, fault: null, errors: [], errorCount: 0, touched: 0, heading: '', hold: null, left: false, typed: false, opener: null, tie: '' };
    this.pages.push(page);
    if (front) this.actives.set(projectId, page.id);
    if (front && projectId === this.inFront && this.picking) void this.pick(false);
    this.keep();
    this.changed();
    return page;
  }

  private restore(): void {
    try {
      const { tabs, active } = JSON.parse(readFileSync(this.kept, 'utf8')) as { tabs: { url: string; title: string; project?: string; open?: boolean }[]; active: number };
      const open: string[] = [];
      for (const [i, tab] of tabs.entries()) {
        const project = typeof tab.project === 'string' ? tab.project : '';
        if (this.of(project).length >= MOST_TABS) continue;
        const { id } = this.add(addressOf(String(tab.url)) ?? '', line(String(tab.title), 120), true, project);
        if (tab.open ?? i === active) open.push(id);
      }
      for (const page of this.pages) if (open.includes(page.id)) this.actives.set(page.projectId, page.id);
    } catch { /* nothing kept, or not readable: start with an empty tab */ }
    if (!this.of(this.inFront).length) this.add();
  }

  private keep(): void {
    // what an employee opened and nobody looked at is no tab of the user, also when the app ends suddenly
    const mine = this.pages.filter((one) => !one.hold || one.hold.stays);
    try { writeFileSync(this.kept, JSON.stringify({ tabs: mine.map(({ id, projectId, url, title }) => ({ url: url === 'about:blank' ? '' : url, title, ...(projectId && { project: projectId }), open: this.actives.get(projectId) === id })), active: Math.max(0, mine.findIndex((one) => one.id === this.active)) })); } catch { /* tabs are a comfort only */ }
  }

  private dress(page: Page, webContents?: WebContents): WebContents {
    page.view = new WebContentsView({ ...(webContents && { webContents }), webPreferences: { session: this.session, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, spellcheck: false, safeDialogs: true, focusOnNavigation: false } });
    page.view.setVisible(false);
    this.window.contentView.addChildView(page.view);
    this.wire(page, page.view.webContents);
    return page.view.webContents;
  }

  /** A tab that Chromium itself opens from another one, so that the two can talk. */
  private tied(opener: Page, address: string, options: BrowserWindowConstructorOptions): WebContents {
    // without an address until it has its view, so that nothing else is loaded into it
    const page = this.add('', '', true, opener.projectId);
    // the type does not name it, but this is how Electron hands it over
    const contents = this.dress(page, (options as { webContents?: WebContents }).webContents);
    Object.assign(page, { opener, tie: (opener.tie ||= randomUUID()), url: address, heading: address, loading: address !== '' });
    this.keep();
    this.changed();
    return contents;
  }
  /** An employee gets a tab without such ties, because the rules for it would not hold for the others: it is loaded anew, alone. */
  private part(page: Page): void {
    if (page.tie && this.pages.some((one) => one !== page && one.tie === page.tie)) this.drop(page);
    Object.assign(page, { tie: '', opener: null });
  }

  private load(page: Page, address: string): void {
    if (!page.view || page.view.webContents.isDestroyed()) this.dress(page);
    // the same page again keeps its name until it says another, so an app that ends meanwhile does not lose it
    Object.assign(page, { url: address, title: address === page.url ? page.title : '', loading: true, fault: null, heading: address });
    this.keep();
    // what goes wrong is told by the events
    page.view!.webContents.loadURL(address).catch(() => {});
    this.changed();
  }

  private drop(page: Page): void {
    const { view } = page;
    page.view = null;
    if (!view) return;
    if (this.shown === view) this.shown = null;
    this.window.contentView.removeChildView(view);
    if (!view.webContents.isDestroyed()) view.webContents.close();
  }

  /** Only the page of the open tab is on screen, and only where the window says there is room for it. */
  private arrange(): void {
    const page = this.page();
    // a tab from before the restart is loaded when it is looked at
    if (this.bounds && page.url && !page.view) this.load(page, page.url);
    const view = this.bounds && page.url && !page.fault ? page.view : null;
    if (this.shown && this.shown !== view) this.shown.setVisible(false);
    for (const one of this.pages) one.hold?.show(view !== null && one.view === view);
    if (view) {
      view.setBounds(this.bounds!);
      if (this.shown !== view) view.setVisible(true);
      // the cursor follows only the user into a page, never an employee
      if (this.follow === page.id) { this.follow = ''; view.webContents.focus(); }
    } else if (this.shown && !this.window.isDestroyed()) this.window.webContents.focus();
    this.shown = view;
  }

  /** The tab the user has just sent somewhere. */
  private follow = '';

  private changed(): void {
    // many small changes in a row cost one message
    this.timer ??= setTimeout(() => {
      this.timer = null;
      if (this.window.isDestroyed()) return;
      this.arrange();
      this.send({ type: 'state', state: this.state() });
      for (const [projectId, text] of Object.entries(this.said)) this.send({ type: 'output', projectId, text });
      this.said = {};
    }, 40);
  }

  state(): BrowserState {
    const [asked] = this.asked.filter((one) => !one.answered);
    return {
      projectId: this.inFront,
      tabs: this.of(this.inFront).map((page): Tab => {
        const history = page.view?.webContents.navigationHistory;
        return { id: page.id, url: page.url, title: page.title, loading: page.loading, fault: page.fault, errors: page.errorCount, canBack: history?.canGoBack() ?? false, canForward: history?.canGoForward() ?? false, asleep: !page.view && page.url !== '', ...(page.hold && { held: { ...page.hold.grip } }) };
      }),
      active: this.active,
      picking: this.picking,
      download: asked ? { id: asked.id, name: asked.name, size: asked.size, place: asked.place, from: asked.from } : null,
      runs: this.runner.runs.map((run) => ({ ...run })),
    };
  }

  place(bounds: Bounds | null): void {
    this.bounds = bounds && bounds.width >= 1 && bounds.height >= 1 ? { x: Math.round(bounds.x), y: Math.round(bounds.y), width: Math.round(bounds.width), height: Math.round(bounds.height) } : null;
    if (!this.bounds && this.picking) void this.pick(false);
    this.arrange();
  }

  /** Never keeps the window waiting long: what the office wants to show is more important than the picture of a page. */
  async still(): Promise<string | null> {
    const view = this.shown;
    const picture = view && (await within(250, view.webContents.capturePage()));
    this.place(null);
    return picture && !picture.isEmpty() ? picture.toJPEG(70).toString('base64') : null;
  }

  go(text: string): void {
    const address = addressOf(text);
    if (!address) throw new Problem('bad-address', 'This is no web address.');
    const page = this.page();
    // whoever types an address there has taken the page
    page.hold?.passed();
    this.follow = page.id;
    this.load(page, address);
  }

  newTab(): void {
    if (this.of(this.inFront).length >= MOST_TABS) throw new Problem('tabs-full', `There can be ${MOST_TABS} tabs.`, { most: MOST_TABS });
    this.add();
    this.chose('');
  }

  selectTab(id: string): void {
    if (!this.of(this.inFront).some((one) => one.id === id)) return;
    if (this.picking) void this.pick(false);
    this.actives.set(this.inFront, id);
    this.chose(id);
    this.keep();
    this.changed();
  }

  // ------------------------------------------------------------- the work before the eyes of the user

  /** When the user did something in the browser last, and whether an address is half typed. */
  private last = -Infinity;
  private half = false;
  used(half = false): void { this.last = Date.now(); this.half = half; }
  /** Where the user goes while somebody works is the choice of the user. */
  private chose(id: string): void { for (const page of this.of(this.inFront)) page.left = page.hold !== null && page.id !== id; }
  private async come(page: Page): Promise<void> {
    const may = (busy: boolean): boolean => {
      const now = this.page(), { grip } = now.hold ?? {};
      return comes({ open: this.bounds !== null && page.projectId === this.inFront && page.url !== '' && !page.fault, front: now === page, quiet: Date.now() - this.last, left: page.left, other: now !== page && grip?.state === 'works', busy: busy || this.half || this.picking || (grip !== undefined && grip.state !== 'works') });
    };
    if (!may(false) || (await this.filled(this.page())) || !may(false)) return;
    this.actives.set(page.projectId, page.id);
    this.keep();
    this.arrange();
    this.changed();
  }
  /** What the user typed still stands there. What a page fills in by itself does not count. */
  private async filled({ typed, view }: Page): Promise<boolean> {
    if (!typed || !view || view.webContents.isDestroyed()) return false;
    const code = "[...document.querySelectorAll('input,textarea,[contenteditable]')].some((one) => 'defaultValue' in one ? !/^(?:hidden|checkbox|radio|submit|button|reset|image)$/.test(one.type) && one.value !== one.defaultValue : one.innerText.trim() !== '')";
    return (await within(500, view.webContents.executeJavaScriptInIsolatedWorld(WORLD, [{ code }]))) !== false;
  }

  closeTab(id: string): void {
    const at = this.pages.findIndex((one) => one.id === id);
    if (at < 0) return;
    if (this.picking && id === this.active) void this.pick(false);
    const { hold, projectId, opener } = this.pages[at]!;
    for (const one of this.pages) if (one.opener?.id === id) one.opener = null;
    const beside = this.of(projectId).findIndex((one) => one.id === id);
    this.pages[at]!.hold = null;
    hold?.closed();
    this.drop(this.pages[at]!);
    this.pages.splice(at, 1);
    const left = this.of(projectId);
    if (!left.length) this.add('', '', true, projectId);
    else if (id === this.actives.get(projectId)) this.actives.set(projectId, (left.find((one) => one === opener) ?? left[Math.min(beside, left.length - 1)]!).id);
    this.keep();
    this.changed();
  }

  // ------------------------------------------------------------- in the hands of an employee

  /** A new tab behind the others, or one of the user. */
  lend(projectId: string, id: string | null, make: (lent: Lent) => Hold): Hold {
    if (!id && this.of(projectId).length >= MOST_TABS) throw new Error(`The browser has ${MOST_TABS} tabs, and more do not fit. The CEO has to close one first.`);
    const page = id ? this.pages.find((one) => one.id === id)! : this.add('', '', false, projectId);
    if (id) this.part(page);
    const hold = make({
      id: page.id, hidden: () => this.window.isMinimized(),
      line: () => (page.view ? lineOf(page.view.webContents) : null),
      question: (kind, said) => (kind === 'beforeunload' ? Promise.resolve(true) : dialog.showMessageBox(this.window, { title: host(page.url), message: said, buttons: kind === 'alert' ? ['OK'] : ['OK', 'Cancel'], cancelId: 1, noLink: true }).then(({ response }) => response === 0 && kind !== 'prompt')),
      address: () => { const url = page.view && !page.view.webContents.isDestroyed() ? page.view.webContents.getURL() : ''; return /^https?:/i.test(url) ? url : ''; },
      title: () => page.title,
      fault: () => (!page.fault ? '' : page.fault.kind === 'crashed' ? 'The page crashed. Open it again with web_open.' : page.fault.kind === 'certificate' ? 'The certificate of this website is not in order. Only the CEO could go on there, so go on without it and say so.' : `The page could not be opened: ${page.fault.detail}.`),
      load: (url) => this.load(page, url),
      come: () => this.come(page),
      changed: () => this.changed(),
      end: (keep) => {
        page.hold = null;
        // a page on this computer that was handed over stays as well
        if (keep) { this.keep(); this.changed(); } else this.closeTab(page.id);
      },
    });
    page.hold = hold;
    page.left = false;
    // a tab from before the restart has to be loaded before anybody can look at it
    if (id && page.url && !page.view) this.load(page, page.url);
    this.changed();
    return hold;
  }
  free(id: string, projectId: string): boolean { return this.of(projectId).some((one) => one.id === id && !one.hold && one.url !== ''); }
  offered(id: string, projectId: string): { url: string; title: string; own: boolean; held: boolean } | null {
    const page = this.of(projectId).find((one) => one.id === id);
    if (!page || !/^https?:/i.test(page.url) || page.fault) return null;
    const { hostname, origin } = new URL(page.url);
    const near = isLocal(hostname) || isNear(hostname);
    const own = near && this.runner.runs.some((run) => run.projectId === projectId && run.address && new URL(run.address).origin === origin);
    // of this computer only what runs here for the user
    return near && !own ? null : { url: page.url, title: page.title, own, held: page.hold !== null };
  }
  holdTab(id: string, how: 'pause' | 'take' | 'give'): void {
    const hold = this.pages.find((one) => one.id === id)?.hold;
    if (!hold) throw new Problem('page-back', 'Nobody works with this page any more.');
    if (how === 'pause') hold.pause(); else if (how === 'take') hold.take(); else void hold.give('ceo');
  }

  back(): void { this.page().hold?.passed(); this.page().view?.webContents.navigationHistory.goBack(); }
  forward(): void { this.page().hold?.passed(); this.page().view?.webContents.navigationHistory.goForward(); }
  reload(): void {
    const page = this.page();
    if (!page.url) return;
    page.hold?.passed();
    if (!page.view || page.fault) this.load(page, page.url);
    else page.view.webContents.reload();
  }

  async outside(): Promise<void> {
    const address = addressOf(this.page().url);
    if (address) await shell.openExternal(address);
  }

  trustPage(): void {
    const page = this.page();
    const certificate = this.seenCertificates.get(page.id);
    if (page.fault?.kind !== 'certificate' || !page.fault.mayContinue) return;
    // after a restart nobody knows the certificate any more: the page is asked again and shows it
    if (certificate) this.trusted.add(certificate);
    this.load(page, page.url);
  }

  // ------------------------------------------------------------- pointing at something

  async pick(on: boolean): Promise<void> {
    const contents = this.shown?.webContents;
    if (on === this.picking || (on && !contents)) return;
    this.picking = on;
    this.point = null;
    this.changed();
    if (on) {
      // Chromium's own marker: it is no part of the page, so the page neither sees nor changes it
      try {
        if (!contents!.debugger.isAttached()) contents!.debugger.attach('1.3');
        await contents!.debugger.sendCommand('DOM.enable');
        await contents!.debugger.sendCommand('Overlay.enable');
      } catch { /* then there is no marker, and picking still works */ }
      if (this.picking) contents!.focus();
    } else for (const { view, hold } of this.pages) if (hold && view && !view.webContents.isDestroyed()) {
      // an employee still needs the line to this page
      if (view.webContents.debugger.isAttached()) void view.webContents.debugger.sendCommand('Overlay.hideHighlight').catch(() => {});
    } else if (view && !view.webContents.isDestroyed() && view.webContents.debugger.isAttached()) try { view.webContents.debugger.detach(); } catch { /* already gone */ }
  }

  private async look(contents: WebContents, x: number, y: number, width = 0, height = 0): Promise<Found | null> {
    return foundOf(await within(1500, contents.executeJavaScriptInIsolatedWorld(WORLD, [{ code: lookScript(x, y, width, height) }])));
  }

  private async mark(contents: WebContents): Promise<void> {
    if (this.looking) return;
    this.looking = true;
    while (this.point && this.picking) {
      const { x, y } = this.point;
      this.point = null;
      const found = await this.look(contents, x, y);
      if (!found || !this.picking || !contents.debugger.isAttached()) continue;
      const rect = Object.fromEntries(Object.entries(found.rect).map(([key, value]) => [key, Math.round(value)]));
      const colour = { r: 13, g: 117, b: 112 };
      await within(500, contents.debugger.sendCommand('Overlay.highlightRect', { ...rect, color: { ...colour, a: 0.2 }, outlineColor: { ...colour, a: 1 } }));
    }
    this.looking = false;
  }

  private async take(page: Page, contents: WebContents, x: number, y: number): Promise<void> {
    const address = page.url;
    const found = await this.look(contents, x, y);
    // the page went somewhere else, or the user gave up meanwhile
    if (!this.picking || page.url !== address) return;
    await this.pick(false);
    if (!found) return;
    const { width, height } = this.bounds ?? { width: 0, height: 0 };
    const { rect } = found;
    const left = Math.max(0, Math.floor(rect.x - 8)), top = Math.max(0, Math.floor(rect.y - 8));
    const cut = { x: left, y: top, width: Math.min(width, Math.ceil(rect.x + rect.width + 8)) - left, height: Math.min(height, Math.ceil(rect.y + rect.height + 8)) - top };
    // one drawing later the marker is gone
    await new Promise((done) => setTimeout(done, 80));
    const picture = cut.width > 0 && cut.height > 0 ? await within(2000, contents.capturePage(cut)) : null;
    this.send({ type: 'picked', picked: { page: line(address, 300), selector: found.selector, text: found.text, width: Math.round(rect.width), height: Math.round(rect.height), picture: picture && !picture.isEmpty() ? this.jpeg(picture) : null } });
  }

  private jpeg(picture: Electron.NativeImage): string {
    const { width } = picture.getSize();
    return (width > WIDEST ? picture.resize({ width: WIDEST }) : picture).toJPEG(85).toString('base64');
  }

  async picture(whole: boolean): Promise<PagePicture> {
    const page = this.page();
    const contents = this.shown?.webContents;
    const none = new Problem('no-picture', 'There is no page to take a picture of.');
    if (!contents) throw none;
    if (this.picking) await this.pick(false);
    const address = line(page.url, 300);
    if (!whole) {
      const picture = await within(3000, contents.capturePage());
      if (!picture || picture.isEmpty()) throw none;
      return { page: address, picture: this.jpeg(picture) };
    }
    const attached = contents.debugger.isAttached();
    try {
      if (!attached) contents.debugger.attach('1.3');
      const sizes = (await within(3000, contents.debugger.sendCommand('Page.getLayoutMetrics'))) as { cssContentSize?: { width: number; height: number } } | null;
      const size = sizes?.cssContentSize;
      if (!size) throw none;
      const width = Math.min(size.width, WIDEST), height = Math.min(size.height, LONGEST);
      const answer = (await within(15_000, contents.debugger.sendCommand('Page.captureScreenshot', { format: 'jpeg', quality: 80, captureBeyondViewport: true, clip: { x: 0, y: 0, width, height, scale: 1 } }))) as { data?: string } | null;
      if (!answer?.data || answer.data.length > 7_500_000) throw none;
      return { page: address, picture: answer.data };
    } finally { if (!attached && contents.debugger.isAttached()) contents.debugger.detach(); }
  }

  /** Every pixel of the screen, and the page itself stays where it is. */
  async freeze(): Promise<Frozen> {
    const page = this.page();
    const contents = this.shown?.webContents;
    const none = new Problem('no-picture', 'There is no page to take a picture of.');
    if (!contents || !this.bounds) throw none;
    if (this.picking) await this.pick(false);
    const [picture, scroll] = await Promise.all([within(3000, contents.capturePage()), this.scroll(contents)]);
    if (!picture || picture.isEmpty()) throw none;
    this.frozen = { page: page.id, url: page.url };
    return { page: line(page.url, 300), picture: picture.toJPEG(94).toString('base64'), width: this.bounds.width, height: this.bounds.height, scroll };
  }

  private async scroll(contents: WebContents): Promise<{ scrollX: number; scrollY: number }> {
    return scrollOf(await within(1500, contents.executeJavaScriptInIsolatedWorld(WORLD, [{ code: scrollScript }])));
  }

  async under({ x, y, width, height, scrollX, scrollY }: Area): Promise<Under | null> {
    const page = this.pages.find((one) => one.id === this.frozen?.page);
    const contents = page?.view?.webContents;
    // it went somewhere else meanwhile, so nothing there belongs to the picture
    if (!page || !contents || page.url !== this.frozen!.url) return null;
    const now = await this.scroll(contents);
    const dx = scrollX - now.scrollX, dy = scrollY - now.scrollY;
    const found = await this.look(contents, x + dx, y + dy, width, height);
    return found && { ...found, rect: { ...found.rect, x: found.rect.x - dx, y: found.rect.y - dy } };
  }

  errors(): { page: string; errors: PageError[] } {
    const page = this.page();
    return { page: line(page.url, 300), errors: [...page.errors] };
  }

  // ------------------------------------------------------------- downloads

  private download(event: Electron.Event, item: DownloadItem, contents: WebContents | undefined): void {
    if (this.asked.filter((one) => !one.answered).length >= 3) { event.preventDefault(); return; }
    mkdirSync(this.incoming, { recursive: true });
    const id = randomUUID();
    const file = join(this.incoming, id);
    // it waits under a name without meaning until the user says yes
    item.setSavePath(file);
    const name = fileName(item.getFilename());
    const page = this.pages.find((one) => one.view?.webContents === contents);
    const one: Asked = { id, item, file, name, size: item.getTotalBytes(), place: free(app.getPath('downloads'), name), from: line(host(item.getURL()) || (page?.url ?? ''), 100), answered: false, ended: null };
    this.asked.push(one);
    // a small file is complete before anybody could answer; then it waits as well
    item.on('updated', () => { if (!one.answered && !item.isPaused() && item.getReceivedBytes() > MOST_UNASKED) item.pause(); });
    item.once('done', (_event, state) => { one.ended = state; one.size ||= item.getReceivedBytes(); this.changed(); if (one.answered || state !== 'completed') void this.finish(one); });
    page?.hold?.refuse(`a file wants to be saved ("${name}"); the CEO decides about it in the browser`);
    // the page before it is still there, and so is its address
    if (page && contents) this.stayed(page, contents);
    this.changed();
  }

  private async finish(one: Asked): Promise<void> {
    if (!this.asked.includes(one)) return;
    this.asked = this.asked.filter((other) => other !== one);
    let saved = one.ended === 'completed' && one.answered;
    // a copy keeps the mark that it comes from the web
    if (saved) try { await copyFile(one.file, one.place); } catch { saved = false; }
    rmSync(one.file, { force: true });
    if (one.ended !== 'cancelled') this.notice(saved ? 'saved' : 'not-saved', saved ? one.place : one.name, one.from);
    this.changed();
  }

  async answerDownload(id: string, answer: 'save' | 'choose' | 'refuse'): Promise<void> {
    const one = this.asked.find((other) => other.id === id && !other.answered);
    if (!one) return;
    if (answer === 'refuse') {
      if (one.ended) { one.ended = 'cancelled'; await this.finish(one); } else one.item.cancel();
      return;
    }
    if (answer === 'choose') {
      const { canceled, filePath } = await dialog.showSaveDialog(this.window, { defaultPath: one.place });
      if (canceled || !filePath) return;
      one.place = filePath;
    } else {
      mkdirSync(dirname(one.place), { recursive: true });
      one.place = free(dirname(one.place), basename(one.place));
    }
    one.answered = true;
    if (one.ended) await this.finish(one);
    else if (one.item.isPaused()) one.item.resume();
    this.changed();
  }

  async clear(): Promise<void> {
    for (const one of [...this.asked]) if (one.ended) { one.ended = 'cancelled'; void this.finish(one); } else one.item.cancel();
    for (const page of this.pages) { const { hold } = page; page.hold = null; hold?.closed(); this.drop(page); }
    this.pages = [];
    this.trusted.clear();
    this.seenCertificates.clear();
    this.picking = false;
    this.add();
    await this.session.clearData();
    await this.session.clearCache();
    await this.session.clearAuthCache();
    await this.session.clearHostResolverCache();
    this.notice('cleared', '', '');
  }

  // ------------------------------------------------------------- the running project

  runnable(projectId: string): Runnable { return runnable(this.folderOf(projectId)); }
  run(projectId: string, script: string | null, command: string): Promise<void> { return this.runner.start(projectId, this.folderOf(projectId), script, command); }
  stopRun(projectId: string): Promise<void> { return this.runner.stop(projectId); }
  output(): Record<string, string> { this.said = {}; return this.runner.output; }

  private readonly lastRun = new Map<string, string>();

  /** Uses the tab that already shows this address, or an empty one, before it opens another. */
  private openRun(projectId: string, address: string): void {
    // a project may choose another port each time
    const known = [host(address), this.lastRun.get(projectId)];
    this.lastRun.set(projectId, host(address));
    const mine = this.of(projectId);
    const same = mine.find((one) => one.url && known.includes(host(one.url))) ?? mine.find((one) => one.id === this.actives.get(projectId) && !one.url);
    if (same) this.actives.set(projectId, same.id);
    else if (mine.length >= MOST_TABS) return this.notice('no-tab', address, '');
    this.load(same ?? this.add(address, '', true, projectId), address);
  }

  async close(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    await this.runner.stopAll();
    for (const { item, ended } of this.asked) if (!ended) item.cancel();
    rmSync(this.incoming, { recursive: true, force: true });
  }
}
