// The window an employee looks through. Nobody sees it, it has storage of its own that is gone with the task, and it gets
// every refusal the browser of the user has, and some more: no downloads, no dialogs, no other site.
import { BrowserWindow, session, type Session, type WebContents } from 'electron';
import { randomUUID } from 'node:crypto';
import type { Eye, Eyes, EyeView, Route } from '../../engine/pages';
import { isLocal } from '../../shared/address';
import type { PageError } from '../../shared/browser-types';
import { seen } from '../../shared/page-item';
import { guard, hostOf } from './guard';
import { findScript, outlineOf, outlineScript, spotOf } from './pick';

const WORLD = 1001;
const MOST_LINES = 80;
const MOST_NEWS = 12;
/** A picture never has more dots than this, so that its price stays the same for a long page. */
const DOTS = 1280 * 1280;
const LONGEST = 4000;
const line = (text: string, most: number): string => seen(text, most).replaceAll('\n', ' ');

export class PageEyes implements Eyes {
  private readonly all = new Set<Window>();

  async open(route: Route): Promise<Eye> {
    const eye = new Window(route, () => this.all.delete(eye));
    this.all.add(eye);
    return eye;
  }

  /** A hidden window would keep the app alive after the office is closed. */
  close(): void { for (const eye of this.all) eye.close(); }
}

class Window implements Eye {
  private readonly session: Session = session.fromPartition(`eye-${randomUUID()}`);
  private window: BrowserWindow | null = null;
  private size = { width: 1280, height: 800 };
  private errors = new Map<string, PageError & { times: number }>();
  private refused = new Set<string>();
  private fault = '';
  private closed = false;
  /** When something was last loaded. */
  private busy = 0;
  private status = 0;

  constructor(private readonly route: Route, private readonly gone: () => void) {
    guard(this.session, {
      permission: (what) => this.refuse(`permission for "${line(what, 60)}"`),
      protocol: (what) => this.refuse(`an address that starts with "${line(what, 40)}:"`),
      route: async (url, main) => {
        this.busy = Date.now();
        const to = await this.route(url, main, (host) => this.numbers(host));
        if (to === null) this.refuse(main ? `going to ${line(url, 200)}: it is not part of your task` : `a request to ${line(url, 200)}: it leads to this computer or its network, or nowhere`);
        return to;
      },
    });
    const { webRequest } = this.session;
    webRequest.onCompleted((details) => { this.busy = Date.now(); if (details.statusCode >= 400 && details.resourceType !== 'mainFrame') this.error(`Request failed: ${details.statusCode}`, details.url); });
    webRequest.onErrorOccurred((details) => { this.busy = Date.now(); if (!/ABORTED|BLOCKED_BY_CLIENT/.test(details.error) && details.resourceType !== 'mainFrame') this.error(`Request failed: ${details.error}`, details.url); });
    this.session.on('will-download', (event, item) => { event.preventDefault(); this.refuse(`a download: ${line(item.getFilename(), 100)}`); });
    // the servers of a task make their own certificates
    this.session.setCertificateVerifyProc((request, answer) => answer(isLocal(request.hostname) ? 0 : -3));
  }

  /** The same finder of names the page itself uses. */
  private async numbers(host: string): Promise<string[]> { return (await this.session.resolveHost(host)).endpoints.map((one) => one.address); }
  private refuse(what: string): void { if (this.refused.size < MOST_NEWS) this.refused.add(what); }
  private error(text: string, from: string): void {
    const one = { text: line(text, 300), from: line(from, 200) };
    const key = `${one.text} ${one.from}`;
    const old = this.errors.get(key);
    if (old) old.times++;
    else if (this.errors.size < MOST_NEWS) this.errors.set(key, { ...one, times: 1 });
  }

  private async make(): Promise<WebContents> {
    this.window?.destroy();
    this.fault = '';
    // Drawn without a window of the system: a hidden window draws only now and then, so that a picture of it may never come.
    // Playwright starts Electron with switches that hide this; scripts/plain-eyes.mjs looks at it without them.
    const window = new BrowserWindow({
      show: false, width: 1280, height: 800, focusable: false, skipTaskbar: true, title: 'Page of a task',
      webPreferences: { offscreen: true, session: this.session, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, spellcheck: false, backgroundThrottling: false },
    });
    this.window = window;
    window.setMenu(null);
    const contents = window.webContents;
    contents.setAudioMuted(true);
    window.on('closed', () => { if (this.window === window) { this.window = null; this.fault ||= 'The page closed its own window. Open it again with page_open.'; } });
    contents.setWindowOpenHandler(({ url }) => {
      void this.route(url, true).catch(() => null).then((to) => this.refuse(to ? `opening a second window; open it yourself: ${line(url, 200)}` : `opening a window for ${line(url, 200)}: it is not part of your task`));
      return { action: 'deny' };
    });
    contents.on('will-attach-webview', (event) => event.preventDefault());
    contents.on('will-prevent-unload', (event) => event.preventDefault());
    contents.on('login', () => this.refuse('a password dialog of the server'));
    contents.on('select-bluetooth-device', (event, _devices, callback) => { event.preventDefault(); callback(''); });
    // a refused request would leave an empty page, so what leads to another place is stopped before it begins
    const leave = (event: Electron.Event<{ url: string; isMainFrame: boolean }>): void => {
      if (!event.isMainFrame || hostOf(event.url) === hostOf(contents.getURL())) return;
      event.preventDefault();
      const { url } = event;
      void this.route(url, true).catch(() => null).then((to) => {
        if (!to) this.refuse(`going to ${line(url, 200)}: it is not part of your task`);
        else if (this.window === window && !contents.isDestroyed()) contents.loadURL(to).catch(() => {});
      });
    };
    contents.on('will-frame-navigate', leave);
    contents.on('will-redirect', leave);
    contents.on('did-navigate', (_event, _url, code) => { this.status = code; });
    contents.on('render-process-gone', () => { this.fault = 'The page crashed. Open it again with page_open.'; });
    contents.on('console-message', ({ level, message, sourceId, lineNumber }) => { if (level === 'error' && !/ERR_BLOCKED_BY_CLIENT/.test(message)) this.error(message, sourceId && `${sourceId}${lineNumber ? `:${lineNumber}` : ''}`); });

    // without any page there is nobody who could answer the orders below
    await this.within(15_000, contents.loadURL('about:blank'));
    const tell = contents.debugger;
    tell.attach('1.3');
    tell.on('message', (_event, method, params: Record<string, unknown>) => {
      if (method === 'Page.javascriptDialogOpening') {
        const leaving = params['type'] === 'beforeunload';
        if (!leaving) this.refuse(`a dialog (${line(String(params['type']), 20)}): ${line(String(params['message']), 200)}`);
        void tell.sendCommand('Page.handleJavaScriptDialog', { accept: leaving }).catch(() => {});
      }
      if (method === 'Page.fileChooserOpened') this.refuse('choosing a file');
    });
    await this.order('Page.enable', {});
    await this.order('Page.setInterceptFileChooserDialog', { enabled: true });
    // printing would open a window of the system
    await this.order('Page.addScriptToEvaluateOnNewDocument', { source: 'window.print = () => {};' });
    await this.order('Emulation.setFocusEmulationEnabled', { enabled: true });
    await this.measure();
    return contents;
  }

  private async measure(): Promise<void> {
    await this.order('Emulation.setDeviceMetricsOverride', { ...this.size, deviceScaleFactor: 1, mobile: false });
    // the bars of a phone take no room
    await this.order('Emulation.setScrollbarsHidden', { hidden: this.size.width <= 600 });
  }

  private contents(): WebContents {
    if (this.closed) throw new Error('Your task is over.');
    if (this.fault || !this.window || this.window.isDestroyed()) throw new Error(this.fault || 'No page is open. Call page_open first.');
    return this.window.webContents;
  }

  /** A page that is caught in a loop of its own must not hold the employee. It is given up, and the next one gets a new window. */
  private within<T>(ms: number, work: Promise<T>, why?: string): Promise<T> {
    let timer: NodeJS.Timeout;
    const late = new Promise<never>((_done, fail) => { timer = setTimeout(() => {
      this.fault ||= why ?? `The page did not answer within ${ms / 1000} seconds, so the office closed it. It may be caught in an endless loop. Open it again with page_open.`;
      fail(new Error(this.fault));
      this.window?.destroy();
    }, ms); });
    return Promise.race([work, late]).finally(() => clearTimeout(timer));
  }

  private inside(code: string): Promise<unknown> { return this.within(8000, this.contents().executeJavaScriptInIsolatedWorld(WORLD, [{ code }])); }
  private order(method: string, params: object): Promise<unknown> { return this.within(8000, this.contents().debugger.sendCommand(method, params)); }

  /** Until nothing was loaded for a moment. A page that never rests is taken as it is. */
  private async rest(most: number): Promise<void> {
    const start = Date.now();
    await new Promise((done) => setTimeout(done, 150));
    while (Date.now() - start < most && !this.closed && !this.fault) {
      if (!this.contents().isLoading() && Date.now() - this.busy > 400 && Date.now() - start > 450) return;
      await new Promise((done) => setTimeout(done, 60));
    }
  }

  async open(url: string): Promise<void> {
    if (this.closed) throw new Error('Your task is over.');
    const contents = !this.window || this.window.isDestroyed() || this.fault ? await this.make() : this.window.webContents;
    this.status = 0;
    this.busy = Date.now();
    try {
      // with a mark behind # the same page would only scroll
      if (url.includes('#')) await contents.loadURL('about:blank');
      await this.within(30_000, contents.loadURL(url, { extraHeaders: 'pragma: no-cache\n' }));
    } catch (error) {
      const message = (error as Error).message;
      // why it was refused is told a moment later
      await new Promise((done) => setTimeout(done, 100));
      // the page went on to another place by itself, or it was refused; what is there now is shown
      if (!/ERR_ABORTED|ERR_BLOCKED_BY_CLIENT/.test(message) && (this.fault || !this.refused.size)) throw new Error(this.fault || `The page could not be opened: ${line(message, 200)}`);
      if (/^(about:|chrome-error:|$)/.test(contents.isDestroyed() ? '' : contents.getURL())) {
        const { refused } = this.news();
        throw new Error(`Nothing was opened.${refused.length ? ` The office refused: ${refused.join('; ')}` : ''}`);
      }
    }
    await this.rest(10_000);
    if (this.status >= 400) this.error(`The server answered this page with ${this.status}`, url);
    this.contents();
  }

  async resize(width: number, height: number): Promise<void> {
    this.size = { width, height };
    if (!this.window || this.window.isDestroyed() || this.fault) return;
    await this.measure();
    await this.rest(1500);
  }

  private async spot(selector: string): Promise<{ x: number; y: number; field: boolean }> { return spotOf(await this.inside(findScript(selector)), selector); }

  private async press(x: number, y: number): Promise<void> {
    await this.order('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await this.order('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    await this.order('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }

  async click(selector: string): Promise<void> {
    const { x, y } = await this.spot(selector);
    await this.press(x, y);
    await this.rest(5000);
  }

  async type(selector: string, text: string, enter: boolean): Promise<void> {
    const { x, y, field } = await this.spot(selector);
    if (!field) throw new Error('This element takes no text.');
    const way = await this.inside(`((one, text) => {
      const kind = one.localName === 'select' ? 'select' : one.localName === 'input' ? one.type : 'text';
      const tell = () => { for (const name of ['input', 'change']) one.dispatchEvent(new Event(name, { bubbles: true })); };
      if (kind === 'select') { const found = [...one.options].find((option) => option.text.trim() === text || option.value === text); if (!found) return 'no option'; one.value = found.value; tell(); return 'done'; }
      if (/^(date|time|month|week|datetime-local|color|range)$/.test(kind)) { one.value = text; tell(); return one.value ? 'done' : 'no value'; }
      if (/^(checkbox|radio|file|button|submit|reset|image|hidden)$/.test(kind)) return 'no text';
      if (one.disabled || one.readOnly) return 'closed';
      return 'keys';
    })(document.querySelector(${JSON.stringify(selector)}), ${JSON.stringify(text)})`);
    if (way === 'no option') throw new Error('This list has no such entry.');
    if (way === 'no value') throw new Error('This field did not take the text. Dates are written as 2026-12-31, times as 13:45.');
    if (way === 'no text') throw new Error('This element takes no text. Click it instead.');
    if (way === 'closed') throw new Error('This field is disabled or can only be read.');
    if (way === 'keys') {
      await this.press(x, y);
      await this.inside(`((one) => { one.focus(); if (one.select) one.select(); else getSelection().selectAllChildren(one); })(document.querySelector(${JSON.stringify(selector)}))`);
      if (text) await this.order('Input.insertText', { text });
      else for (const type of ['keyDown', 'keyUp']) await this.order('Input.dispatchKeyEvent', { type, key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 });
    }
    if (enter) for (const type of ['keyDown', 'keyUp']) await this.order('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...(type === 'keyDown' && { text: '\r' }) });
    await this.rest(5000);
  }

  async view(): Promise<EyeView> {
    const contents = this.contents();
    const { lines, width, height } = outlineOf(await this.inside(outlineScript(MOST_LINES)));
    return { url: line(contents.getURL(), 300), title: line(contents.getTitle(), 120), ...this.size, pageWidth: width, pageHeight: height, lines };
  }

  async picture(whole: boolean): Promise<string> {
    const { width, height } = this.size;
    let clip = { x: 0, y: 0, width, height, scale: 1 };
    if (whole) {
      const { cssContentSize: size } = (await this.order('Page.getLayoutMetrics', {})) as { cssContentSize: { width: number; height: number } };
      clip = { ...clip, width: Math.min(1600, Math.max(width, Math.ceil(size.width))), height: Math.min(LONGEST, Math.max(height, Math.ceil(size.height))) };
      clip.scale = Math.min(1, Math.sqrt(DOTS / (clip.width * clip.height)));
    }
    const take = async (): Promise<string | undefined> => ((await this.contents().debugger.sendCommand('Page.captureScreenshot', { format: 'jpeg', quality: 75, ...(whole && { captureBeyondViewport: true, clip }) })) as { data?: string }).data;
    // one picture that never comes is no fault of the page; the second time the page is given up
    let timer: NodeJS.Timeout | undefined;
    const first = await Promise.race([take(), new Promise<null>((done) => { timer = setTimeout(() => done(null), 6000); })]).finally(() => clearTimeout(timer));
    const data = first ?? await this.within(14_000, take(), 'No picture of the page could be taken within 20 seconds, so the office closed it. This may be the computer and not the page. Open it once more with page_open; if that fails too, report that you could not see it.');
    if (!data) throw new Error('No picture could be taken.');
    return data;
  }

  news(): { errors: PageError[]; refused: string[] } {
    const errors = [...this.errors.values()].map(({ text, from, times }) => ({ text: times > 1 ? `${text} (${times} times)` : text, from }));
    const refused = [...this.refused];
    this.errors.clear();
    this.refused.clear();
    return { errors, refused };
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.window?.destroy();
    this.window = null;
    void this.session.clearStorageData().catch(() => {});
    this.gone();
  }
}
