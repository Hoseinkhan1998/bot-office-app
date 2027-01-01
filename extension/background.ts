// The part of the extension that is always there: it finds the office, makes sure that it is the real one, and passes on what
// it asks to the tabs. While there is no office, nothing is done.
import { equal, fresh, half, meet, MOST_BYTES, PATH, PORTS, promise, proof, TALK, type Ask, type FromApp, type FromChrome } from '../src/shared/chrome-link';
import { Tabs } from './tabs';

export interface Shown {
  state: 'off' | 'looking' | 'nobody' | 'number' | 'said' | 'on';
  paired: boolean;
  number: string;
  tabs: { tab: string; title: string; url: string; name: string; /** `asks`: a card in the office waits for what the user does here. */ state: string; doing: string }[];
  note: '' | 'typed' | 'given' | 'no' | 'old';
}
export type Press = 'pair' | 'same' | 'other' | 'forget' | 'stop' | 'give' | 'give-sure' | { hold: 'pause' | 'give' | 'take'; tab: string };

let line: WebSocket | null = null;
let secret = '';
let state: Shown['state'] = 'off';
let number = '';
let note: Shown['note'] = '';
let people: { tab: string; name: string; state: string; doing: string }[] = [];
let decide: ((same: boolean) => void) | null = null;
let busy = false;
const windows = new Set<chrome.runtime.Port>();
const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

const say = (message: FromChrome): void => { if (line?.readyState === 1) line.send(JSON.stringify(message)); };
const shown = (): Shown => ({ state, paired: secret !== '', number, note, tabs: tabs.list.map((one) => { const who = people.find((it) => it.tab === one.tab); return { tab: one.tab, title: one.title, url: one.url, name: who?.name ?? one.group, state: who?.state ?? '', doing: who?.doing ?? '' }; }) });
/** A page waits for the user. */
const calls = (): boolean => tabs.list.some((one) => people.some((it) => it.tab === one.tab && (it.state === 'taken' || it.state === 'asks')));
const changed = (): void => { for (const one of windows) try { one.postMessage(shown()); } catch { /* it closed */ } void chrome.action.setBadgeText({ text: tabs.list.length ? String(tabs.list.length) : '' }); const [back, ink] = calls() ? ['#f0a92b', '#2b1a00'] : ['#0d7570', '#ffffff']; void chrome.action.setBadgeBackgroundColor({ color: back }); void chrome.action.setBadgeTextColor({ color: ink }); };
const tabs = new Tabs(say, () => changed());
/** For the checks, which give it wrong orders. Nothing outside this part can reach it. */
Object.assign(globalThis, { officeTabs: tabs });
const tidy = Tabs.tidy().catch(() => {});

/** The words of somebody at a port, one after the other. */
function words(it: WebSocket): () => Promise<Record<string, unknown>> {
  const heard: Record<string, unknown>[] = [];
  let next: { done(value: Record<string, unknown>): void; fail(error: Error): void } | null = null;
  let over = false;
  it.onmessage = ({ data }) => {
    try {
      if (typeof data !== 'string' || data.length > 4096) throw new Error('strange');
      const said = JSON.parse(data) as Record<string, unknown>;
      if (next) { next.done(said); next = null; } else heard.push(said);
    } catch { it.close(); }
  };
  it.onclose = () => { over = true; next?.fail(new Error('closed')); };
  return () => new Promise((done, fail) => { const first = heard.shift(); if (first) done(first); else if (over) fail(new Error('closed')); else next = { done, fail }; });
}
const reach = (port: number): Promise<WebSocket | null> => new Promise((done) => {
  const it = new WebSocket(`ws://127.0.0.1:${port}${PATH}`);
  const timer = setTimeout(() => { it.close(); done(null); }, 3000);
  it.onopen = () => { clearTimeout(timer); done(it); };
  it.onerror = () => { clearTimeout(timer); done(null); };
});
const late = <T>(ms: number, work: Promise<T>): Promise<T> => Promise.race([work, wait(ms).then(() => { throw new Error('late'); })]);

/** Shows who we are and wants to see the same. A stranger at the port learns nothing it could use. */
async function greet(it: WebSocket): Promise<boolean> {
  const next = words(it), hello = fresh(), at = Date.now();
  it.send(JSON.stringify({ hello, at, proof: await proof(secret, 'hello', hello, String(at)) }));
  const first = await late(5000, next());
  if (!equal(first['proof'], await proof(secret, 'app', hello, String(first['hello'])))) return false;
  it.send(JSON.stringify({ proof: await proof(secret, 'chrome', String(first['hello']), hello), version: chrome.runtime.getManifest().version, talk: TALK }));
  if ((await late(5000, next()))['welcome'] !== true) return false;
  join(it);
  if (first['talk'] !== TALK) note = 'old';
  return true;
}

async function seek(): Promise<void> {
  if (busy || line || !secret) return;
  busy = true;
  try {
    await tidy;
    for (const port of PORTS) {
      const it = await reach(port);
      if (!it) continue;
      if (await greet(it).catch(() => false)) return;
      it.close();
    }
  } finally { busy = false; }
}

function join(it: WebSocket): void {
  line = it;
  state = 'on';
  note = '';
  // an app that started again counts from one again
  done = 0;
  const beat = setInterval(() => say({ tell: 'alive' }), 20_000);
  let last = Date.now();
  const watch = setInterval(() => { if (Date.now() - last > 60_000) it.close(); }, 10_000);
  it.onmessage = ({ data }) => {
    last = Date.now();
    if (line !== it) return;
    let said: FromApp;
    try { if (typeof data !== 'string' || data.length > MOST_BYTES) throw new Error('strange'); said = JSON.parse(data) as FromApp; } catch { it.close(); return; }
    if ('may' in said) tabs.answered(said.may, said.yes === true);
    else if ('do' in said) void answer(said, it);
    else if (said.tell === 'people') { people = said.people; changed(); }
    else if (said.tell === 'reload') { if (!tabs.list.length) chrome.runtime.reload(); }
    else if (said.tell === 'bye') void forget();
  };
  it.onclose = () => {
    clearInterval(beat);
    clearInterval(watch);
    if (line !== it) return;
    // nobody decides any more, so nobody works any more
    line = null;
    state = 'off';
    people = [];
    void tabs.stop().finally(changed);
    setTimeout(() => void seek(), 2000);
  };
  changed();
}

/** Each question of a line is done once, and answered only there: on a new line the same number is another question. */
let done = 0;
async function answer(ask: Ask, from: WebSocket): Promise<void> {
  const tell = (message: FromChrome): void => { if (line === from) say(message); };
  if (!Number.isInteger(ask.n) || typeof ask.tab !== 'string') return;
  if (ask.n <= done) return tell({ n: ask.n, no: 'This was asked before.' });
  done = ask.n;
  try { tell({ n: ask.n, fine: await tabs.do(ask) ?? null }); } catch (error) { tell({ n: ask.n, no: plain(error) }); }
}
/** Chrome wraps what the protocol says into JSON. */
function plain(error: unknown): string {
  const text = String((error as Error)?.message ?? error);
  try { return String((JSON.parse(text) as { message?: string }).message ?? text).slice(0, 400); } catch { return text.slice(0, 400); }
}

// ------------------------------------------------------------- the first time

async function pair(): Promise<void> {
  if (busy || line || state === 'number') return;
  busy = true;
  state = 'looking';
  changed();
  try {
    for (const port of PORTS) {
      const it = await reach(port);
      if (it && await meetAt(it).catch(() => false)) return;
      it?.close();
    }
    state = 'nobody';
  } finally { busy = false; decide = null; number = ''; if ((state as Shown['state']) !== 'nobody' && !line) state = 'off'; changed(); void seek(); }
}
async function meetAt(it: WebSocket): Promise<boolean> {
  const next = words(it), mine = await half();
  it.send(JSON.stringify({ pair: await promise(mine.open, mine.salt) }));
  const first = await late(5000, next());
  const theirs = { open: String(first['open'] ?? ''), salt: String(first['salt'] ?? '') };
  const met = await meet(mine, theirs, false);
  it.send(JSON.stringify({ open: mine.open, salt: mine.salt }));
  number = met.number;
  state = 'number';
  const answer = next();
  answer.catch(() => {});
  changed();
  // both people's answers count: a program that only plays the office cannot say yes for the user here
  const same = await Promise.race([new Promise<boolean>((choose) => { decide = choose; }), answer.then(() => new Promise<never>(() => {}), () => false)]);
  if (!same) return false;
  state = 'said';
  changed();
  it.send(JSON.stringify({ yes: await proof(met.secret, 'yes', 'chrome') }));
  if (!equal((await late(600_000, answer))['yes'], await proof(met.secret, 'yes', 'app'))) return false;
  if ((await late(10_000, next()))['kept'] !== true) return false;
  secret = met.secret;
  await chrome.storage.local.set({ secret });
  it.close();
  return true;
}
async function forget(): Promise<void> {
  secret = '';
  await chrome.storage.local.remove('secret');
  await tabs.stop();
  line?.close();
  changed();
}

// ------------------------------------------------------------- the small window

async function press(what: Press): Promise<void> {
  note = '';
  if (what === 'pair') return pair();
  if (what === 'same' || what === 'other') return decide?.(what === 'same');
  if (what === 'forget') { say({ tell: 'bye' }); return forget(); }
  if (what === 'stop') { say({ stop: true }); return tabs.stop(); }
  if (!line) return;
  if (typeof what === 'object') return say({ hold: what.hold, tab: what.tab });
  const offer = await tabs.offer(what === 'give-sure');
  if (typeof offer === 'string') note = offer; else { say(offer); note = 'given'; }
}
chrome.runtime.onConnect.addListener((port) => {
  // only our own small window has a say here
  if (port.sender?.id !== chrome.runtime.id || !port.sender.url?.startsWith(chrome.runtime.getURL('popup.html'))) return port.disconnect();
  windows.add(port);
  port.onDisconnect.addListener(() => { windows.delete(port); note = ''; });
  port.onMessage.addListener((what: Press) => void press(what).finally(changed));
  void ready.then(() => { port.postMessage(shown()); void seek(); });
  // the answer brings who works now
  say({ tell: 'alive' });
});

const ready = chrome.storage.local.get('secret').then(({ secret: kept }) => { if (typeof kept === 'string') secret = kept; void seek(); });
chrome.runtime.onStartup.addListener(() => void ready);
chrome.runtime.onInstalled.addListener(({ reason }) => { if (reason === 'install') void ready.then(() => { if (!secret) void chrome.tabs.create({ url: 'popup.html?page' }); }); });
// the only way to look again after Chrome let this part sleep
void chrome.alarms.create('seek', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(() => void ready.then(seek));
