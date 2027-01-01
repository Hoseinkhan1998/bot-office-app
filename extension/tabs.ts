// The tabs of the employees, and the guard around each. The office decides what is done; this part believes neither the page
// nor the office: it knows its own tabs, touches no other one, and uses a tab only while the whole guard stands.
import { isLocal, isNear } from '../src/shared/address';
import { comes } from '../src/shared/comes';
import { ORDERS, type Ask, type FromChrome } from '../src/shared/chrome-link';

const WORLD = 'bot-office';
const SAYS = 'officeSays';
/** What the browser itself forbids to a page of ours: new windows and downloads. The page cannot take it off again. */
const HEADER = 'sandbox allow-scripts allow-forms allow-same-origin allow-modals allow-top-navigation allow-pointer-lock allow-presentation allow-orientation-lock allow-storage-access-by-user-activation';
/** Ways around the guard, gone before the first word of the page runs. What a site installed earlier stays as it is. */
const EARLY = `(() => {
  for (const name of ['SharedWorker', 'RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel', 'WebTransport']) delete globalThis[name];
  if (globalThis.ServiceWorkerContainer) Object.defineProperty(ServiceWorkerContainer.prototype, 'register', { value: function register() { return Promise.reject(new DOMException('Not allowed here', 'SecurityError')); }, writable: false, configurable: false });
})()`;
const CHILDREN = { autoAttach: true, waitForDebuggerOnStart: true, flatten: true, filter: [{ type: 'service_worker', exclude: true }, { type: 'shared_worker', exclude: true }, {}] };
const LATE = 15_000;
const MOST = 4;

type Place = chrome.debugger.Debuggee & { sessionId?: string };
interface Held {
  name: string; id: number; main: string; group: string;
  /** The user has it: nothing is guarded, pictured or told. */
  user: boolean;
  /** Something was loaded while the guard was down. */
  loose: boolean;
  /** The user went to another tab while the employee worked. */
  left: boolean;
  /** It was the user's, or the user looked at it. */
  keep: boolean; given: boolean; muted: boolean; ready: boolean; over: boolean;
  url: string; title: string; loading: boolean; shown: boolean; low: boolean; fault: string;
  rules: number[]; 
  /** The places of the office in this page, by number, with the name Chrome gives to no other place ever again. */
  worlds: Map<number, string>; children: Set<string>; hosts: Set<string>;
}

const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const hostOf = (url: string): string => { try { return new URL(url).hostname; } catch { return ''; } };
/** What may be opened at all, whatever the office says. */
const web = (url: string): boolean => { const host = hostOf(url); return /^https?:\/\//i.test(url) && host !== '' && !isLocal(host) && !isNear(host); };
const send = (at: Place, method: string, params: object = {}): Promise<Record<string, unknown>> => chrome.debugger.sendCommand(at, method, params as Record<string, unknown>) as Promise<Record<string, unknown>>;

export class Tabs {
  private readonly all = new Map<string, Held>();
  private readonly offers = new Map<string, { id: number; fine: boolean }>();
  private readonly questions = new Map<string, (yes: boolean) => void>();
  private count = 0;

  /** When Chrome was the window in front last. */
  private last = -Infinity;

  constructor(private readonly tell: (message: FromChrome) => void, private readonly changed: () => void) {
    chrome.debugger.onEvent.addListener((at, method, params) => { const tab = this.of(at.tabId); if (tab) this.heard(tab, at as Place, method, (params ?? {}) as Record<string, unknown>); });
    chrome.debugger.onDetach.addListener((at) => { const tab = this.of(at.tabId); if (tab) this.lost(tab); });
    chrome.tabs.onRemoved.addListener((id) => { const tab = this.of(id); if (tab) this.lost(tab); });
    chrome.tabs.onUpdated.addListener((id, _change, now) => { const tab = this.of(id); if (tab) this.look(tab, now); });
    chrome.windows.onFocusChanged.addListener(() => { this.last = Date.now(); });
    chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
      // only the user changes tabs in the window in front; a tab that closes there by itself is a rare exception
      void chrome.windows.get(windowId).then(({ focused }) => { if (focused) for (const tab of this.all.values()) tab.left = tab.id !== tabId; }, () => {});
      for (const tab of this.all.values()) void chrome.tabs.get(tab.id).then((now) => this.look(tab, now), () => {});
    });
  }

  private of(id: number | undefined): Held | undefined { return id === undefined ? undefined : [...this.all.values()].find((one) => one.id === id); }
  get list(): { tab: string; title: string; url: string; group: string }[] { return [...this.all.values()].map(({ name, title, url, group }) => ({ tab: name, title, url, group })); }

  /** After a sudden end of this part nothing of a guard may be left behind on any tab. */
  static async tidy(): Promise<void> {
    const old = await chrome.declarativeNetRequest.getSessionRules();
    await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: old.map((one) => one.id) });
    const { held } = await chrome.storage.session.get('held');
    for (const id of Array.isArray(held) ? held as number[] : []) { await chrome.debugger.detach({ tabId: id }).catch(() => {}); await chrome.tabs.ungroup(id).catch(() => {}); }
    await chrome.storage.session.remove('held');
  }
  private remember(): void { void chrome.storage.session.set({ held: [...this.all.values()].map((one) => one.id) }); this.changed(); }

  // ------------------------------------------------------------- what the office asks

  async do(ask: Ask): Promise<unknown> {
    if (ask.do === 'new') return this.make(ask.tab, ask.group, ask.colour);
    if (ask.do === 'take') return this.take(ask.tab, ask.group, ask.colour);
    const tab = this.all.get(ask.tab);
    if (!tab) throw new Error('This is no tab of the office.');
    if (ask.do === 'end') return this.end(tab, ask.keep);
    if (!tab.ready) throw new Error('This tab is not guarded, so it is not used.');
    switch (ask.do) {
      case 'go': return this.go(tab, ask.url);
      case 'back': return this.back(tab);
      case 'turn': return this.turn(tab, ask.user);
      case 'kill': return this.replace(tab);
      case 'come': return this.come(tab);
      case 'front': { tab.left = false; const { windowId } = await chrome.tabs.update(tab.id, { active: true }) ?? {}; if (windowId !== undefined) await chrome.windows.update(windowId, { focused: true }); return true; }
      case 'mute': if (!tab.given || !ask.on) { tab.muted = ask.on; await chrome.tabs.update(tab.id, { muted: ask.on }); } return true;
      case 'order': return this.order(tab, ask.method, ask.params as Record<string, unknown>);
      default: throw new Error('The extension does not know this.');
    }
  }

  /** To the front of its window by the same rule as in the office, and never the window itself. */
  private async come(tab: Held): Promise<boolean> {
    const { windowId } = await chrome.tabs.get(tab.id);
    const [now] = await chrome.tabs.query({ active: true, windowId });
    const other = this.of(now?.id);
    const may = async (busy: boolean): Promise<boolean> => comes({ open: !(await chrome.windows.getAll()).some((one) => one.focused), front: now?.id === tab.id, quiet: Date.now() - this.last, left: tab.left, busy: busy || other?.user === true, other: other !== undefined && other !== tab && !other.user });
    if (!(await may(false)) || (now?.id !== undefined && !other && web(now.url ?? '') && (await this.typed(now.id, true).catch(() => false))) || !(await may(false))) return false;
    const shown = await chrome.tabs.update(tab.id, { active: true });
    if (shown) this.look(tab, shown);
    return true;
  }

  private async order(tab: Held, method: string, params: Record<string, unknown>): Promise<unknown> {
    if (!(ORDERS as readonly string[]).includes(method)) throw new Error('The extension does not do this.');
    if (tab.user && /^Input\.|Screen|Screenshot/i.test(method)) throw new Error('The user has this page.');
    // nothing of the office ever runs beside the scripts of the page
    if (method === 'Runtime.evaluate') {
      // the numbers begin again in every process, so after a move the same one may be the page itself
      const { contextId, ...rest } = params, uniqueContextId = tab.worlds.get(Number(contextId));
      if (!uniqueContextId) throw new Error('This is no place of the office.');
      params = { ...rest, uniqueContextId };
    }
    if ((method === 'Page.addScriptToEvaluateOnNewDocument' || method === 'Page.createIsolatedWorld') && params['worldName'] !== WORLD) throw new Error('This is no place of the office.');
    // every step begins with this one
    if (method === 'Page.getFrameTree') await this.lowered(tab).catch(() => {});
    return send({ tabId: tab.id }, method, params);
  }

  // ------------------------------------------------------------- the guard

  private async room(): Promise<number> {
    const [last] = (await chrome.windows.getAll({ windowTypes: ['normal'] })).filter((one) => !one.incognito).sort((a, b) => Number(b.focused) - Number(a.focused));
    const made = last ?? await chrome.windows.create({ focused: false });
    if (made?.id === undefined) throw new Error('Chrome has no window for the office.');
    return made.id;
  }

  private async blank(): Promise<number> {
    const { id } = await chrome.tabs.create({ windowId: await this.room(), url: 'about:blank', active: false });
    if (id === undefined) throw new Error('Chrome opened no tab.');
    return id;
  }

  private async make(name: string, group: string, colour: string): Promise<true> {
    if (this.all.size >= MOST || this.all.has(name)) throw new Error('There are enough tabs of the office in Chrome.');
    const id = await this.blank();
    await this.hold(name, id, group, colour, false).catch(async (error: Error) => { await chrome.tabs.remove(id).catch(() => {}); throw error; });
    return true;
  }

  private async hold(name: string, id: number, group: string, colour: string, given: boolean): Promise<Held> {
    const now = await chrome.tabs.get(id);
    if (now.incognito) throw new Error('The office uses no incognito windows.');
    const tab: Held = { name, id, main: '', group, user: false, loose: false, left: false, keep: given, given, muted: false, ready: false, over: false, url: '', title: now.title ?? '', loading: false, shown: now.active, low: false, fault: '', rules: [], worlds: new Map(), children: new Set(), hosts: new Set() };
    this.all.set(name, tab);
    this.remember();
    try {
      await this.guard(tab);
      await this.sort(tab, group, colour);
    } catch (error) { await this.let(tab); throw new Error(`Chrome could not guard this tab, so it is not used: ${String((error as Error).message).slice(0, 200)}`); }
    return tab;
  }

  /** All of it, or the tab is not used. */
  private async guard(tab: Held): Promise<void> {
    const at = { tabId: tab.id };
    await chrome.debugger.attach(at, '1.3');
    await this.fence(tab);
    await send(at, 'Page.enable');
    await send(at, 'Runtime.enable');
    await send(at, 'Network.enable', { maxTotalBufferSize: 0, maxResourceBufferSize: 0 });
    await send(at, 'Network.setBypassServiceWorker', { bypass: true });
    await send(at, 'Runtime.addBinding', { name: SAYS, executionContextName: WORLD });
    tab.main = String(((await send(at, 'Page.getFrameTree'))['frameTree'] as { frame: { id: string } }).frame.id);
    await this.watch(tab, at);
    tab.ready = true;
  }
  /** Every request of this part of the page waits for a yes, and so does every part it brings along. */
  private async watch(tab: Held, at: Place): Promise<void> {
    await send(at, 'Page.addScriptToEvaluateOnNewDocument', { source: EARLY });
    if (!tab.user) await send(at, 'Fetch.enable', { patterns: [{ urlPattern: '*' }, { urlPattern: '*', resourceType: 'Document', requestStage: 'Response' }] });
    await send(at, 'Target.setAutoAttach', CHILDREN);
  }
  /** Rules of Chrome itself, for this tab alone and only until Chrome ends. */
  private async fence(tab: Held): Promise<void> {
    const condition = { tabIds: [tab.id] };
    const [stop, box] = [++this.count, ++this.count];
    await chrome.declarativeNetRequest.updateSessionRules({ addRules: [
      { id: stop, priority: 1, action: { type: 'block' }, condition: { ...condition, resourceTypes: ['websocket', 'webtransport'] } },
      { id: box, priority: 1, action: { type: 'modifyHeaders', responseHeaders: [{ header: 'content-security-policy', operation: 'append', value: HEADER }] }, condition: { ...condition, resourceTypes: ['main_frame'] } },
    ] as chrome.declarativeNetRequest.Rule[] });
    tab.rules.push(stop, box);
    const there = (await chrome.declarativeNetRequest.getSessionRules()).filter((one) => one.id === stop || one.id === box);
    if (there.length !== 2) throw new Error('a rule is missing');
  }
  private async unfence(tab: Held): Promise<void> {
    await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: tab.rules.splice(0) });
    tab.hosts.clear();
  }

  private async turn(tab: Held, user: boolean): Promise<true> {
    if (tab.user === user) return true;
    const places: Place[] = [{ tabId: tab.id }, ...[...tab.children].map((sessionId) => ({ tabId: tab.id, sessionId }))];
    if (user) {
      tab.user = tab.keep = true;
      await this.unfence(tab);
      for (const at of places) await send(at, 'Fetch.disable').catch(() => {});
      return true;
    }
    try {
      await this.fence(tab);
      tab.user = false;
      await this.watch(tab, places[0]!);
      for (const at of places.slice(1)) await this.watch(tab, at).catch(() => {});
      // what came while the guard was down could still do what is forbidden, so the same address is opened anew
      if (tab.loose) { tab.loose = false; await this.go(tab, tab.url); await this.calm(tab); }
    } catch (error) { await this.end(tab, true); throw error; }
    return true;
  }
  private async calm(tab: Held): Promise<void> { await wait(300); for (let i = 0; i < 80 && tab.loading; i++) await wait(100); }

  // ------------------------------------------------------------- what comes out of the page

  private heard(tab: Held, at: Place, method: string, params: Record<string, unknown>): void {
    const { name } = tab;
    switch (method) {
      case 'Fetch.requestPaused': return void this.paused(tab, at, params as never);
      case 'Target.attachedToTarget': return void this.child(tab, at, params as never);
      case 'Target.detachedFromTarget': tab.children.delete(String(params['sessionId'])); return;
      case 'Page.frameNavigated': {
        const { parentId, id, url, unreachableUrl } = params['frame'] as { parentId?: string; id: string; url: string; unreachableUrl?: string };
        if (at.sessionId || parentId) return;
        tab.main = id;
        if (unreachableUrl) tab.fault ||= 'the site cannot be reached'; else { tab.fault = ''; tab.url = url; }
        if (tab.user) tab.loose = true;
        // Chrome keeps pages it left; one from before the guard is not taken as it is
        else if (params['type'] === 'BackForwardCacheRestore') void this.go(tab, url).catch(() => {});
        this.tell({ tab: name, news: 'moved' });
        return this.page(tab);
      }
      case 'Runtime.executionContextCreated': {
        const { id, uniqueId, name: called, auxData } = params['context'] as { id: number; uniqueId: string; name: string; auxData?: { isDefault?: boolean } };
        if (!at.sessionId && called === WORLD && auxData?.isDefault === false) tab.worlds.set(id, uniqueId);
        return;
      }
      case 'Runtime.executionContextDestroyed': if (!at.sessionId && tab.worlds.get(Number(params['executionContextId'])) === params['executionContextUniqueId']) tab.worlds.delete(Number(params['executionContextId'])); return;
      case 'Runtime.executionContextsCleared': if (!at.sessionId) tab.worlds.clear(); return;
      case 'Page.navigatedWithinDocument': if (!at.sessionId && params['frameId'] === tab.main) { tab.url = String(params['url']); this.page(tab); } return;
      case 'Page.windowOpen': if (!tab.user) this.tell({ tab: name, news: 'popup', url: String(params['url']).slice(0, 4000) }); return;
      case 'Page.downloadWillBegin': if (!tab.user) this.tell({ tab: name, news: 'refused', what: 'saving a file; that does not work in Chrome, only the CEO can do it there' }); return;
      case 'Network.webSocketCreated': if (!tab.user) void this.live(tab, String(params['url'])); return;
      case 'Runtime.bindingCalled': {
        if (params['name'] !== SAYS) return;
        // that the user did something, and never what
        if (tab.user) { this.tell({ tab: name, news: 'touched' }); return; }
        try { const { x, y, key } = JSON.parse(String(params['payload'])) as Record<string, unknown>; this.tell({ tab: name, news: 'touched', ...(typeof x === 'number' && { x }), ...(typeof y === 'number' && { y }), ...(typeof key === 'string' && { key: key.slice(0, 30) }) }); } catch { /* no word of ours */ }
        return;
      }
      case 'Page.javascriptDialogOpening': case 'Page.fileChooserOpened': if (!tab.user) this.tell({ tab: name, news: 'heard', method, params: { type: params['type'], message: String(params['message'] ?? '').slice(0, 1000) } });
    }
  }

  private ask(tab: Held, question: { url: string; main: boolean; frame: boolean; method: string }): Promise<boolean> {
    const may = String(++this.count);
    return new Promise((done) => {
      const end = (yes: boolean): void => { clearTimeout(timer); this.questions.delete(may); done(yes); };
      const timer = setTimeout(() => end(false), LATE);
      this.questions.set(may, end);
      this.tell({ may, tab: tab.name, ...question });
    });
  }
  answered(may: string, yes: boolean): void { this.questions.get(may)?.(yes); }

  private async paused(tab: Held, at: Place, it: { requestId: string; request: { url: string; method: string }; frameId: string; resourceType: string; responseStatusCode?: number; responseErrorReason?: string; responseHeaders?: { name: string; value: string }[] }): Promise<void> {
    const { requestId, request } = it;
    const main = it.resourceType === 'Document' && !at.sessionId && it.frameId === tab.main;
    const on = (): Promise<unknown> => send(at, 'Fetch.continueRequest', { requestId }).catch(() => {});
    const off = (): Promise<unknown> => send(at, 'Fetch.failRequest', { requestId, errorReason: main ? 'Aborted' : 'BlockedByClient' }).catch(() => {});
    if (tab.user) return void on();
    if (it.responseStatusCode !== undefined || it.responseErrorReason) {
      if (!main || !it.responseStatusCode || (it.responseStatusCode >= 300 && it.responseStatusCode < 400)) return void on();
      const head = (name: string): string => it.responseHeaders?.find((one) => one.name.toLowerCase() === name)?.value ?? '';
      const kind = head('content-type');
      if (/^\s*attachment/i.test(head('content-disposition')) || (kind && !/^\s*(?:text\/|image\/|application\/(?:xhtml\+xml|xml|json))/i.test(kind))) {
        this.tell({ tab: tab.name, news: 'refused', what: `a file (${kind.split(';')[0]!.slice(0, 60) || 'unknown'}); files are neither saved nor shown in Chrome for you` });
        return void off();
      }
      this.tell({ tab: tab.name, news: 'answered', status: it.responseStatusCode });
      return void on();
    }
    if (/^(?:data|blob):/i.test(request.url) && !main) return void on();
    if (main && request.url !== 'about:blank' && !web(request.url)) { this.tell({ tab: tab.name, news: 'refused', what: 'an address that is no public website' }); return void off(); }
    const yes = await this.ask(tab, { url: request.url.slice(0, 8000), main, frame: it.resourceType === 'Document', method: request.method });
    await (yes ? on() : off());
  }

  private async child(tab: Held, at: Place, { sessionId, targetInfo }: { sessionId: string; targetInfo: { type: string } }): Promise<void> {
    const place = { tabId: tab.id, sessionId };
    // the requests of a worker are those of its page. A frame that cannot be guarded never starts.
    try {
      if (targetInfo.type === 'worker') await send(place, 'Target.setAutoAttach', CHILDREN).catch(() => {});
      else {
        tab.children.add(sessionId);
        await send(place, 'Page.enable');
        await send(place, 'Runtime.enable');
        await send(place, 'Runtime.addBinding', { name: SAYS, executionContextName: WORLD });
        await this.watch(tab, place);
      }
      await send(place, 'Runtime.runIfWaitingForDebugger');
    } catch { tab.children.delete(sessionId); if (!tab.over) await send(at, 'Target.detachFromTarget', { sessionId }).catch(() => {}); }
  }

  /** A live line is shut until the office said yes to where it leads; pages try again by themselves. */
  private async live(tab: Held, url: string): Promise<void> {
    const host = hostOf(url);
    if (!host || tab.hosts.has(host) || tab.hosts.size > 30 || isLocal(host) || isNear(host)) return;
    tab.hosts.add(host);
    if (!(await this.ask(tab, { url: url.slice(0, 8000), main: false, frame: false, method: 'GET' })) || tab.user || tab.over) return;
    const id = ++this.count;
    tab.rules.push(id);
    await chrome.declarativeNetRequest.updateSessionRules({ addRules: [{ id, priority: 2, action: { type: 'allow' }, condition: { tabIds: [tab.id], resourceTypes: ['websocket'], requestDomains: [host] } }] as chrome.declarativeNetRequest.Rule[] }).catch(() => {});
  }

  private look(tab: Held, now: chrome.tabs.Tab): void {
    if (now.id !== tab.id) return;
    tab.title = now.title ?? '';
    tab.loading = now.status === 'loading';
    if (now.active) tab.keep = true;
    tab.shown = now.active;
    this.page(tab);
  }
  /** Whether its window went down to the task bar. Chrome tells nobody, so it is asked with every step. */
  private async lowered(tab: Held): Promise<void> {
    const { windowId } = await chrome.tabs.get(tab.id), low = (await chrome.windows.get(windowId)).state === 'minimized';
    if (tab.low !== low && !tab.over) { tab.low = low; this.page(tab); }
  }
  private page(tab: Held): void {
    this.tell({ tab: tab.name, news: 'page', url: tab.url.slice(0, 8000), title: tab.title.slice(0, 300), loading: tab.loading, shown: tab.shown, low: tab.low, fault: tab.fault });
    this.changed();
  }

  // ------------------------------------------------------------- moving

  private async go(tab: Held, url: string): Promise<true> {
    if (url !== 'about:blank' && !web(url)) throw new Error('This is no public website.');
    tab.fault = '';
    tab.loading = true;
    this.page(tab);
    void send({ tabId: tab.id }, 'Page.navigate', { url }).then(({ errorText }) => { if (errorText && !/ABORTED|BLOCKED_BY_CLIENT/.test(String(errorText))) tab.fault = String(errorText).slice(0, 100); }, (error: Error) => { tab.fault = error.message.slice(0, 100); })
      .then(() => chrome.tabs.get(tab.id)).then((now) => this.look(tab, now), () => {});
    return true;
  }
  private async back(tab: Held): Promise<boolean> {
    const { currentIndex, entries } = await send({ tabId: tab.id }, 'Page.getNavigationHistory') as unknown as { currentIndex: number; entries: { id: number; url: string }[] };
    const to = entries[currentIndex - 1];
    if (!to || !web(to.url)) return false;
    tab.loading = true;
    await send({ tabId: tab.id }, 'Page.navigateToHistoryEntry', { entryId: to.id });
    setTimeout(() => void chrome.tabs.get(tab.id).then((now) => this.look(tab, now), () => {}), 200);
    return true;
  }
  /** A page that is caught in a loop is ended together with its tab, and a new one takes its place. */
  private async replace(tab: Held): Promise<true> {
    const old = tab.id;
    tab.ready = false;
    const { color } = await chrome.tabs.get(old).then((it) => chrome.tabGroups.get(it.groupId)).catch(() => ({ color: 'cyan' }));
    await this.unfence(tab);
    tab.id = await this.blank();
    this.remember();
    await chrome.debugger.detach({ tabId: old }).catch(() => {});
    await chrome.tabs.remove(old).catch(() => {});
    Object.assign(tab, { url: '', title: '', fault: '', loading: false, loose: false });
    tab.children.clear();
    tab.worlds.clear();
    try { await this.guard(tab); await this.sort(tab, tab.group, color); } catch (error) { await this.end(tab, false); throw error; }
    return true;
  }
  private async sort(tab: Held, title: string, colour: string): Promise<void> {
    const { windowId } = await chrome.tabs.get(tab.id);
    const [known] = await chrome.tabGroups.query({ title, windowId });
    const mine = known && [...this.all.values()].some((one) => one !== tab && one.group === title) ? known.id : undefined;
    const groupId = await chrome.tabs.group({ tabIds: [tab.id], ...(mine === undefined ? { createProperties: { windowId } } : { groupId: mine }) });
    await chrome.tabGroups.update(groupId, { title, color: colour as 'cyan' });
  }

  // ------------------------------------------------------------- a tab of the user

  /** Only the tab in front, and only because the user pressed the button just now. */
  async offer(sure: boolean): Promise<{ offer: string; url: string; title: string } | 'typed' | 'no'> {
    const [now] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (!now?.id || !now.url || now.incognito || !web(now.url) || this.of(now.id)) return 'no';
    if (!sure && (await this.typed(now.id))) return 'typed';
    const name = crypto.randomUUID();
    this.offers.set(name, { id: now.id, fine: sure });
    return { offer: name, url: now.url.slice(0, 4000), title: (now.title ?? '').slice(0, 200) };
  }
  /** `quick`: what stands in a field for searching is no work that would be lost. */
  private async typed(id: number, quick = false): Promise<boolean> {
    const found = await chrome.scripting.executeScript({ target: { tabId: id, allFrames: true }, args: [quick], func: (less) => [...document.querySelectorAll('input,textarea')].some((one) => !(less && (one.closest('search,[role="search"],[role="searchbox"]') || (one as HTMLInputElement).type === 'search')) && !/^(?:hidden|checkbox|radio|submit|button|reset|image)$/.test((one as HTMLInputElement).type) && (one as HTMLInputElement).value !== (one as HTMLInputElement).defaultValue) || [...document.querySelectorAll('[contenteditable]')].some((one) => (one as HTMLElement).isContentEditable && (one as HTMLElement).innerText.trim() !== '') }).catch(() => [{ result: true }]);
    return found.some((one) => one.result === true);
  }
  private async take(name: string, group: string, colour: string): Promise<boolean> {
    const offer = this.offers.get(name);
    if (this.all.size >= MOST) throw new Error('There are enough tabs of the office in Chrome.');
    const now = offer && !this.of(offer.id) ? await chrome.tabs.get(offer.id).catch(() => null) : null;
    if (!offer || !now?.url || !web(now.url)) return false;
    if (!offer.fine && (await this.typed(offer.id))) throw new Error('The CEO typed something in this tab, and it would be lost, so the office did not touch it. Say so, and ask for the tab again when that is done.');
    const tab = await this.hold(name, offer.id, group, colour, true);
    // the page was loaded without the guard, so it is loaded once more
    tab.url = now.url;
    await this.go(tab, now.url);
    await this.calm(tab);
    return true;
  }

  // ------------------------------------------------------------- the end

  /** The guard goes, and nothing of it stays. */
  private async let(tab: Held): Promise<void> {
    tab.over = true;
    this.all.delete(tab.name);
    this.remember();
    // the mouse of the employee does not stay behind; without us it would go too, only later
    const away = [...tab.worlds.values()].map((uniqueContextId) => send({ tabId: tab.id }, 'Runtime.evaluate', { uniqueContextId, expression: 'globalThis.office?.pointer?.away()' }).catch(() => {}));
    await Promise.race([Promise.all(away), new Promise((done) => setTimeout(done, 300))]);
    await this.unfence(tab).catch(() => {});
    if (tab.muted) await chrome.tabs.update(tab.id, { muted: false }).catch(() => {});
    await chrome.debugger.detach({ tabId: tab.id }).catch(() => {});
    if (tab.given || tab.keep) await chrome.tabs.ungroup(tab.id).catch(() => {});
  }
  private async end(tab: Held, keep: boolean): Promise<true> {
    if (tab.over) return true;
    const stays = keep || tab.keep;
    await this.let(tab);
    if (!stays) await chrome.tabs.remove(tab.id).catch(() => {});
    return true;
  }
  /** The tab or its guard went away, or the user pressed "Cancel" in Chrome's own bar. */
  private lost(tab: Held): void {
    // a tab that is being replaced has not got its new guard yet
    if (tab.over || !tab.ready) return;
    this.tell({ tab: tab.name, news: 'gone' });
    // without its guard only a tab the user has looked at stays
    void this.end(tab, false);
  }
  /** Everything at once: the user wants it, or nobody is there any more who decides. */
  async stop(): Promise<void> {
    for (const done of [...this.questions.values()]) done(false);
    await Promise.all([...this.all.values()].map((tab) => { this.tell({ tab: tab.name, news: 'gone' }); return this.end(tab, false); }));
  }
}
