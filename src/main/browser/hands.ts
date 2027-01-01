// A tab of the office's browser in the hands of an employee. What may be done is decided in the engine; here it is done,
// and only to the element that was meant, with nothing in between. The user can take the page at any moment.
import { app, nativeImage, type Session } from 'electron';
import type { Thing } from '../../engine/web-rules';
import { siteOf } from '../../engine/sites';
import { differs, goesBack, placeOf, type Having } from '../../engine/page-back';
import { Interrupted, type Back, type By, type Holder, type Step, type WebTab, type WebTabs, type WebView, type Wish } from '../../engine/web';
import { seen } from '../../shared/page-item';
import { Problem } from '../../shared/problem';
import type { Grip, WebDoing } from '../../shared/web-types';
import type { Browser } from './browser';
import { call, officeScript } from './hands-page';
import type { Line } from './line';
import { paths, type Look, type Spot } from './pointer';

const WORLD = 'bot-office';
/** The window of a page nobody looks at. */
const UNSEEN = { width: 1280, height: 800 };
const MOST_LINES = 150;
const MOST_LETTERS = 7000;
const MOST_NEWS = 8;
const WIDEST = 1280;
const COLOUR = '#0d7570';
/** So often the page hears that the mouse in it still belongs to somebody. */
const BEAT = 1000;
/** So often a page in the hands of the user is asked whether the user is done. */
const ASKS = 1000;
/** So long the mouse rests on its goal before it presses, when somebody can follow it. */
const RESTS = 250;
const { wayOf } = paths();
/** What a field takes only as a whole and never letter by letter. */
const WHOLE = /^(date|time|month|week|datetime-local|color|range)$/;

const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const one = (value: unknown, most: number): string => seen(typeof value === 'string' ? value.slice(0, 4000) : '', most).replaceAll('\n', ' ');
const number = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? Math.max(-1e7, Math.min(1e7, value)) : 0);
const record = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' ? value as Record<string, unknown> : {});
const list = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.map(record) : []);

/** What the browser lends to a held tab. */
export interface Lent {
  id: string;
  line(): Line | null;
  address(): string;
  title(): string;
  /** Why the page cannot be shown now, in plain words. */
  fault(): string;
  load(url: string): void;
  changed(): void;
  /** Nothing of the window is on the screen now. */
  hidden(): boolean;
  /** Its tab comes to the front, when it may. */
  come?(): Promise<unknown>;
  /** Nobody can see it although its tab is in front. */
  lowered?(): boolean;
  /** The page asks something while the user has it. Null when the browser shows such questions itself. */
  question(kind: string, said: string): Promise<boolean> | null;
  /** The user has the page now, or the employee has it again. */
  turned?(user: boolean): Promise<void>;
  /** The grip is over. */
  end(keep: boolean): void;
}

interface Frame { id: string; name: string }
/** What the page says about itself while the user has it: never a word that was typed, only whether there is one. */
interface Present { half: boolean; open: boolean; there: boolean; chosen: boolean; marks: number[] }

export class Hold implements WebTab {
  readonly grip: Grip;
  /** It stays for the user when the task is over. */
  private keep: boolean;
  private waiting: { promise: Promise<Back>; done(back: Back): void } | null = null;
  /** Why the user has it, and what is known since. */
  private why: Having | null = null;
  private wish: Wish | null = null;
  private user = { did: false, at: 0, chosen: false };
  private first: { url: string; look: Present } | null = null;
  private expected: { wish: Wish; done(how: 'there' | By): void } | null = null;
  private readonly returns = new Map<string, number>();
  private giving: Promise<void> | null = null;
  private timer: NodeJS.Timeout | null = null;
  private taken = false;
  private over: string | null = null;
  private shown = false;
  private busy = Date.now();
  /** The CEO said yes to what is being sent just now. */
  private sending = false;
  private moves = 0;
  private script: string | null = null;
  /** Counts the processes this page had to be given. */
  private life = 0;
  private wired: Line | null = null;
  /** The page, counted by `moves`, in which something was written last. */
  private written = -1;
  private readonly refused = new Set<string>();
  private popups: string[] = [];
  /** Where the mouse of the employee was drawn last. */
  private tip: Spot | null = null;
  /** How long its last way took; nothing when it jumped. */
  private went = 0;
  private beat: NodeJS.Timeout | null = null;
  private drawing: Promise<unknown> = Promise.resolve();
  private lens = { x: 0, y: 0, by: 1 };
  /** Our own clicks and keys, which the window sees like those of a person. */
  private ours: { x: number; y: number; until: number } | { key: string; until: number } | null = null;

  constructor(private readonly lent: Lent, private readonly who: Holder, private readonly numbers: (host: string) => Promise<string[]>, given: boolean, private readonly looks: () => Look = () => ({ name: '', colour: COLOUR })) {
    this.keep = given;
    this.grip = { projectId: who.projectId, employeeId: who.employeeId, conversationId: who.conversationId, state: 'works', doing: 'thinks', detail: '' };
  }

  // ------------------------------------------------------------- talking to the page

  private line(): Line {
    if (this.over !== null) throw new Error(this.over);
    const line = this.lent.line();
    if (!line?.alive()) throw new Error(this.lent.fault() || 'No website is open. Call web_open first.');
    return line;
  }

  /** A page that is caught in a loop of its own must not hold the employee: it is ended. */
  private within<T>(ms: number, work: Promise<T>): Promise<T> {
    let timer: NodeJS.Timeout;
    let over = false;
    const { life } = this;
    // ending the page also breaks off the order, and then the reason is the better word
    const answer = work.catch((error: Error) => { if (over) return new Promise<never>(() => {}); throw error; });
    const late = new Promise<never>((_done, fail) => { timer = setTimeout(() => {
      over = true;
      const line = this.lent.line();
      // while the user has the page it is the user's to end
      const ended = line?.alive() && this.grip.state === 'works' && life === this.life ? this.crash(line) : Promise.resolve();
      void ended.then(() => fail(new Error(`The page did not answer within ${ms / 1000} seconds, so the office ended it. It may be caught in an endless loop. Open it again with web_open, or go on without it.`)));
    }, ms); });
    return Promise.race([answer, late]).finally(() => clearTimeout(timer));
  }
  /** Ends the page's process, and waits until it is really gone: a new page must not be taken for the dead one. */
  private async crash(line: Line): Promise<void> {
    this.life++;
    await line.kill();
    this.wired = null;
    this.script = '';
  }
  private order(method: string, params: object = {}): Promise<Record<string, unknown>> { return this.within(8000, this.line().send(method, params)); }

  /** The page or its process may be a new one; then everything is put in place again. */
  private async ready(): Promise<void> {
    const line = this.line();
    if (this.wired === line && line.open()) return;
    await line.begin((method, params) => this.heard(method, record(params)));
    this.wired = line;
    await this.order('Page.enable');
    await this.order('DOM.enable');
    await this.order('Overlay.enable');
    await this.order('Emulation.setFocusEmulationEnabled', { enabled: true });
    await this.lie(this.grip.state === 'taken');
    await this.measure();
  }

  /** What every new document begins with, and what the documents of now are told. */
  private async lie(user: boolean): Promise<void> {
    await this.lent.turned?.(user);
    if (this.script) await this.order('Page.removeScriptToEvaluateOnNewDocument', { identifier: this.script }).catch(() => {});
    this.script = String((await this.order('Page.addScriptToEvaluateOnNewDocument', { worldName: WORLD, source: officeScript(user) }))['identifier'] ?? '');
    await this.order('Page.setInterceptFileChooserDialog', { enabled: !user });
    for (const frame of await this.frames()) await this.ask(frame, call('hold', user)).catch(() => {});
  }

  private heard(method: string, params: Record<string, unknown>): void {
    if (method === 'Page.fileChooserOpened') this.refuse('choosing a file; only the CEO does that, with web_act {"action": "ask_ceo"}');
    if (method !== 'Page.javascriptDialogOpening') return;
    const kind = one(params['type'], 20), said = one(params['message'], 300);
    const answer = (accept: boolean): void => { const line = this.lent.line(); if (line?.open()) void line.send('Page.handleJavaScriptDialog', { accept }).catch(() => {}); };
    if (this.grip.state === 'taken') return void this.lent.question(kind, said)?.then(answer, () => answer(false));
    if (kind === 'beforeunload') return answer(true);
    this.refuse(kind === 'alert' ? `a message the page showed: "${said}"` : `a question, answered with no: "${said}"`);
    answer(false);
  }

  private async frames(): Promise<Frame[]> {
    const { frameTree } = await this.order('Page.getFrameTree');
    const found: Frame[] = [];
    const site = siteOf(this.lent.address());
    const add = (tree: Record<string, unknown>): void => {
      const { id, url } = record(tree['frame']);
      // frames of another site live in a process of their own and are not in this list; whatever is, is looked at once more
      if (found.length && !/^about:/.test(String(url)) && siteOf(String(url)) !== site) return;
      found.push({ id: String(id), name: found.length ? `frame${found.length}` : '' });
      for (const child of list(tree['childFrames'])) if (found.length < 12) add(child);
    };
    add(record(frameTree));
    return found;
  }

  private async ask(frame: Frame, code: string): Promise<unknown> {
    const { executionContextId: contextId } = await this.order('Page.createIsolatedWorld', { frameId: frame.id, worldName: WORLD });
    const say = async (expression: string): Promise<unknown> => record((await this.order('Runtime.evaluate', { contextId, expression, returnByValue: true, timeout: 7000 }))['result'])['value'];
    if (await say('typeof globalThis.office') !== 'object') await say(officeScript(this.grip.state === 'taken'));
    return say(code);
  }

  private check(): void {
    if (this.over !== null) throw new Error(this.over);
    if (this.grip.state !== 'works') throw new Interrupted();
  }

  private async measure(): Promise<void> {
    if (!this.wired?.open()) return;
    const seen = this.shown && !this.lent.hidden();
    // a page nobody sees has no size of its own and would not be drawn
    await this.wired.send(seen ? 'Emulation.clearDeviceMetricsOverride' : 'Emulation.setDeviceMetricsOverride', seen ? {} : { ...UNSEEN, deviceScaleFactor: 1, mobile: false }).catch(() => {});
    this.wired.mute(!seen);
  }

  /** The user looked at it, or it was the user's own: then it is a tab of the user too. */
  get stays(): boolean { return this.keep; }

  /** The browser put it on screen, or took it away. */
  show(on: boolean): void {
    if (on) this.keep = true;
    if (this.shown === on) return;
    this.shown = on;
    void this.measure();
    if (on) void this.stay();
  }
  /** The office went down to the task bar, or came back. */
  resized(): void { void this.measure(); }

  // ------------------------------------------------------------- the mouse one can see

  private get look(): Look { const { name, colour } = this.looks(); return { name: one(name, 60), colour: /^#[0-9a-f]{6}$/i.test(colour) ? colour : COLOUR }; }
  /** Somebody can see the page now. Otherwise nothing is drawn and nothing is waited for. */
  private get watched(): boolean { return this.shown && !this.lent.hidden() && !this.lent.lowered?.(); }
  /** Tells the picture in the page something. It is only a picture: whatever goes wrong there stops no step and ends no page. */
  private async draw(name: string, ...args: unknown[]): Promise<Record<string, unknown> | null> {
    const { wired } = this;
    if (!wired?.open()) return null;
    const work = async (): Promise<Record<string, unknown> | null> => {
      const { frameTree } = await wired.send('Page.getFrameTree');
      const { executionContextId: contextId } = await wired.send('Page.createIsolatedWorld', { frameId: record(record(frameTree)['frame'])['id'], worldName: WORLD });
      const said = await wired.send('Runtime.evaluate', { contextId, expression: call(`pointer?.${name}`, ...args), returnByValue: true, timeout: 1000 });
      const value = record(said['result'])['value'];
      return value ? record(value) : null;
    };
    // one after the other, so that what takes it away is not overtaken by what draws it
    const said = this.drawing.then(() => Promise.race([work().catch(() => null), wait(1200).then(() => null)]));
    this.drawing = said;
    return said;
  }
  /** A page that has just come gets it too, at the same place. */
  private async stay(): Promise<void> { if (this.tip && this.watched && this.over === null && this.grip.state !== 'taken') await this.draw('stay', this.look, this.tip); }
  private gone(): Promise<unknown> {
    const { tip } = this;
    this.tip = null;
    if (this.beat) clearInterval(this.beat);
    this.beat = null;
    return tip ? this.draw('away') : Promise.resolve();
  }
  private mouse(type: string, { x, y }: Spot, more: object = {}): Promise<unknown> { return this.order('Input.dispatchMouseEvent', { type, x: Math.max(0, x - this.lens.x), y: Math.max(0, y - this.lens.y), ...more }); }
  private move(to: Spot): Promise<unknown> { return this.mouse('mouseMoved', to); }
  /** Goes there so that one can follow it. `real`: the page feels the mouse on the way. Says from where it came, or null when nobody looked. */
  private async travel(to: Spot, real: boolean): Promise<Spot | null> {
    this.went = 0;
    const trip = this.watched ? await this.draw('go', this.look, to, this.tip) : null;
    if (trip) {
      this.check();
      this.tip = to;
      this.beat ??= setInterval(() => void this.stay(), BEAT);
      const from = { x: number(record(trip['from'])['x']), y: number(record(trip['from'])['y']) }, ms = Math.min(1000, number(trip['ms']));
      this.went = ms;
      for (const start = Date.now(); Date.now() - start < ms && this.watched;) {
        if (real) { const { x, y } = wayOf(from, to, (Date.now() - start) / ms); await this.move({ x, y }); }
        await wait(16);
        this.check();
      }
      if (real) await this.move(to);
      return from;
    }
    if (real) await this.move(to);
    return null;
  }

  /** The page moves there so that one can follow it, and stands exactly where a jump would have brought it. Null when nothing in it moves. */
  private async glide(frame: Frame, name: 'reveal' | 'scroll', ...args: unknown[]): Promise<boolean> {
    const said = record(await this.ask(frame, call(name, ...args, true))), ms = Math.min(600, number(said['ms']));
    if (ms > 0) {
      for (const start = Date.now(); Date.now() - start < ms && this.watched;) { await wait(16); this.check(); }
      await this.ask(frame, call('land'));
    }
    return said['moved'] === true;
  }

  /** Until nothing was loaded for a moment. A page that never rests is taken as it is. */
  private async rest(most: number): Promise<void> {
    const start = Date.now();
    await wait(150);
    while (Date.now() - start < most && this.over === null) {
      const line = this.lent.line();
      if (!line?.alive() || this.grip.state === 'taken') return;
      if (!line.loading() && Date.now() - this.busy > 400 && Date.now() - start > 450) return;
      await wait(60);
    }
  }

  // ------------------------------------------------------------- what goes out

  refuse(what: string): void { if (this.refused.size < MOST_NEWS) this.refused.add(what); }

  /** Every request of the page passes here while the employee has it. */
  async passes(url: string, main: boolean, frame: boolean, method: string): Promise<boolean> {
    this.busy = Date.now();
    if (this.grip.state === 'taken') return true;
    if (frame && method !== 'GET' && !this.sending) { this.refuse(`sending a form to ${siteOf(url)}: nobody allowed that`); return false; }
    const to = await this.who.route(url, main, this.numbers).catch(() => null);
    if (to === null) this.refuse(main ? this.away(url) : `a request to ${siteOf(url) || one(url, 60)}`);
    return to !== null;
  }
  private away(url: string): string { return `going to ${siteOf(url) || one(url, 60)}: nobody allowed this site yet. If you need it, call web_open with ${one(url, 300)}`; }

  /** Asked before a page goes somewhere, so that the old one stays when it may not. */
  leads(url: string): boolean {
    if (this.grip.state === 'taken' || this.who.may(url)) return true;
    this.refuse(this.away(url));
    return false;
  }
  moved(): void { this.moves++; if (this.why) this.user.at = Date.now(); }
  /** What the website said to the request for the page. */
  answered(status: number): void { if (status >= 400) this.refuse(`the website itself answered with the error ${status}`); }
  /** Null: the user has the page, and the usual rules count. */
  popup(url: string): true | null {
    if (this.grip.state === 'taken') return null;
    if (this.popups.length < 3) this.popups.push(url);
    return true;
  }

  news(): { refused: string[]; popups: string[] } {
    const refused = [...this.refused], { popups } = this;
    this.refused.clear();
    this.popups = [];
    return { refused, popups };
  }

  // ------------------------------------------------------------- who has it

  /** A real click or key of the user in the page takes it over. What key it was is used for one thing only: to know our own. */
  touched(input: { x?: number; y?: number; key?: string }): void {
    const { ours, lens } = this;
    // a page says where it was in the page, the window of the office where it was on the glass
    const near = (x: number, y: number): boolean => input.x !== undefined && Math.abs(x - input.x) < 2 && Math.abs(y - input.y!) < 2;
    if (ours && Date.now() < ours.until && ('key' in ours ? ours.key === input.key : near(ours.x, ours.y) || near((ours.x - lens.x) * lens.by, (ours.y - lens.y) * lens.by))) return;
    this.passed();
  }
  /** The user did something there, in the page or with a button of the browser. */
  passed(): void {
    if (this.over !== null) return;
    // a paused page was stopped on purpose, and a click there does not change that
    if (this.grip.state !== 'taken') this.stood(this.expected?.wish ?? null, this.expected ? this.expected.wish.reason : this.grip.state === 'paused' ? 'kept' : 'touch');
    Object.assign(this.user, { did: true, at: Date.now() });
    this.expected?.done('there');
  }

  private stand(state: 'paused' | 'taken'): void {
    this.grip.state = state;
    if (!this.waiting) {
      let done!: (back: Back) => void;
      this.waiting = { promise: new Promise((it) => { done = it; }), done };
    }
    this.lent.changed();
  }
  held(): Promise<Back> | null { return this.waiting?.promise ?? null; }
  having(): Having | null { return this.grip.state === 'works' ? null : this.grip.state === 'paused' ? 'kept' : this.why; }
  pause(): void { if (this.grip.state === 'works' && this.over === null) this.stand('paused'); }
  /** The button: the user keeps the page until the user says so. */
  take(): void {
    if (this.over !== null) return;
    this.stood(null, 'kept');
    this.expected?.done('there');
  }
  expect(wish: Wish): Promise<'there' | By>;
  expect(wish: null): void;
  expect(wish: Wish | null): Promise<'there' | By> | void {
    this.expected = null;
    if (wish) this.grip.wants = true; else delete this.grip.wants;
    this.lent.changed();
    if (!wish) return;
    return new Promise((done) => { this.expected = { wish, done: (how) => { this.expected = null; done(how); } }; });
  }
  hand(wish: Wish): void { if (this.over === null && this.why !== 'kept') this.stood(wish, wish.reason); }
  /** From now on the user has the page, for this reason. */
  private stood(wish: Wish | null, why: Having): void {
    Object.assign(this, { wish, why });
    if (this.grip.state === 'taken') return this.watch();
    this.taken = this.keep = true;
    this.user = { did: false, at: Date.now(), chosen: false };
    this.first = null;
    void this.gone();
    this.stand('taken');
    if (this.wired) void this.lie(true).catch(() => {}).then(() => this.watch()); else this.watch();
  }
  give(by: By): Promise<void> {
    if (this.over !== null) return Promise.resolve();
    // the card is still open, and the user is done already
    if (this.grip.state === 'works') { this.expected?.done(by); return Promise.resolve(); }
    if (by !== 'office') this.returns.clear();
    if (this.giving) return this.giving.then(() => this.give(by));
    return (this.giving = this.returning(by).finally(() => { this.giving = null; }));
  }
  private async returning(by: By, went = false): Promise<void> {
    const began = Date.now();
    // the page is guarded again before the employee hears of it
    if (this.taken && this.wired) await this.lie(false).catch(() => {});
    if (this.over !== null) return;
    // the user came back in that moment
    if (by === 'office' && this.user.at > began && this.user.did) { if (this.wired) await this.lie(true).catch(() => {}); return this.watch(); }
    const { waiting, taken } = this;
    this.taken = false;
    Object.assign(this.grip, { state: 'works', doing: 'thinks', detail: '' });
    Object.assign(this, { waiting: null, why: null, wish: null, first: null });
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.news();
    this.lent.changed();
    waiting?.done({ how: taken ? 'changed' : 'same', by, ...(went && { went: true as const }) });
  }

  // ------------------------------------------------------------- whether the user is done

  /** The reason together with the place, so that the next page of a long sign-in is no circle. */
  private get circle(): string { return `${this.why} ${this.wish?.selector ?? ''} ${(this.first?.url ?? '').split(/[?#]/)[0]}`; }
  private watch(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.over !== null || this.grip.state !== 'taken' || this.why === 'kept') return;
    this.timer = setTimeout(() => void this.done().catch(() => false).then((back) => { if (!back && !this.giving) this.watch(); }), ASKS);
  }
  private async done(): Promise<boolean> {
    if (this.giving || this.over !== null || this.grip.state !== 'taken') return false;
    const line = this.lent.line();
    if (!line?.alive() || this.lent.fault()) return false;
    const loading = line.loading();
    const url = placeOf(this.lent.address());
    const look = await this.present();
    if (!look) return false;
    const first = (this.first ??= { url, look });
    const moved = url !== first.url;
    const changed = differs(first.look.marks, look.marks) || ((first.look.open || first.look.half) && !look.open && !look.half);
    const { why, user } = this;
    if (!why || this.giving || (this.grip.state as Grip['state']) !== 'taken') return false;
    const back = goesBack({ why, returns: this.returns.get(this.circle) ?? 0, quiet: Date.now() - user.at, did: user.did, loading, moved, changed, gone: this.wish?.selector !== '' && !look.there, chosen: user.chosen, open: look.open, half: look.half });
    if (!back) return false;
    if (why !== 'touch') this.returns.set(this.circle, (this.returns.get(this.circle) ?? 0) + 1);
    await (this.giving = this.returning('office', moved || changed || user.chosen || (why !== 'touch' && !look.there)).finally(() => { this.giving = null; }));
    return (this.grip.state as Grip['state']) === 'works';
  }
  /** Asks every part of the page that can be asked. */
  private async present(): Promise<Present | null> {
    await this.ready();
    const { name, inner } = Hold.split(this.wish?.selector ?? '');
    const all: Present = { half: false, open: false, there: false, chosen: false, marks: [] };
    for (const frame of await this.frames()) {
      const said = await this.ask(frame, call('present', frame.name === name ? inner : ''));
      // the page is a new one just now
      if (!said || typeof said !== 'object') return null;
      const found = record(said);
      all.half ||= found['half'] === true || (found['blind'] === true && this.why !== 'captcha');
      all.open ||= found['open'] === true;
      all.there ||= found['there'] === true;
      if (found['chosen'] === true) this.user.chosen = true;
      if (Array.isArray(found['marks'])) all.marks.push(...found['marks'].map(number));
      if (number(found['did']) > 0) { this.user.did = true; this.user.at = Math.max(this.user.at, Date.now() - number(found['ago'])); }
    }
    return all;
  }
  tell(doing: WebDoing, detail: string): void {
    if (this.over !== null || (this.grip.doing === doing && this.grip.detail === detail)) return;
    Object.assign(this.grip, { doing, detail: one(detail, 120) });
    this.lent.changed();
  }

  /** The user closed the tab. */
  closed(why = 'The CEO closed this tab. Do not open the site again unless your task cannot be done without it.'): void {
    if (this.over !== null) return;
    this.over = why;
    void this.gone();
    this.stopWaiting();
    this.who.gone();
  }

  private stopWaiting(): void {
    if (this.timer) clearTimeout(this.timer);
    this.waiting?.done({ how: 'changed', by: 'ceo' });
    this.expected?.done('there');
  }

  end(): void {
    if (this.over !== null) return;
    this.over = 'Your task is over.';
    this.stopWaiting();
    // what was written there and never sent may be worth something to the user
    const keep = this.keep || this.written === this.moves;
    const end = (): void => { this.lent.line()?.release(); this.lent.end(keep); };
    // a tab that stays is left without the mouse
    if (this.tip && keep) void Promise.race([this.gone(), wait(300)]).finally(end); else { void this.gone(); end(); }
  }

  // ------------------------------------------------------------- what the employee does

  address(): string { return this.lent.address(); }
  title(): string { return this.lent.title(); }

  async open(url: string): Promise<void> {
    this.check();
    this.refused.clear();
    const before = this.lent.line();
    // the guard has to be there before the first page is, and a page that crashed has nobody left to put it up
    const empty = !before?.alive() || before.crashed();
    if (empty) {
      this.lent.load('about:blank');
      await wait(50);
      for (let i = 0; i < 50 && this.line().loading(); i++) await wait(50);
    }
    await this.ready();
    this.check();
    this.busy = Date.now();
    this.lent.load(url);
    await this.come();
    const start = Date.now();
    await wait(100);
    while (Date.now() - start < 30_000 && this.over === null && this.line().loading()) { this.check(); await wait(60); }
    await this.rest(8000);
    this.check();
    if (/^https?:/.test(this.address()) && !this.lent.fault()) {
      // the empty page from before is no place to go back to
      if (empty) this.line().forget();
      void this.stay();
      return;
    }
    const { refused } = this.news();
    throw new Error(`The page was not opened.${refused.length ? ` The office refused: ${refused.join('; ')}.` : ''} ${this.lent.fault()}`.trim());
  }

  async back(): Promise<boolean> {
    this.check();
    if (!(await this.line().back())) return false;
    await this.rest(8000);
    void this.stay();
    return true;
  }

  private async fine(): Promise<void> {
    this.check();
    if (this.lent.fault()) throw new Error(this.lent.fault());
    await this.ready();
    await this.come();
    this.check();
  }
  /** The work is before the eyes of the user, when that does not disturb them. Nothing waits for it long. */
  private async come(): Promise<void> { if (!this.shown && this.grip.state === 'works') await Promise.race([this.lent.come?.().catch(() => {}), wait(1500)]); }

  /** Where a frame lies in the window; null when it cannot be seen. */
  private async place(frame: Frame): Promise<number[] | null> {
    if (!frame.name) return [];
    try {
      const { backendNodeId } = await this.order('DOM.getFrameOwner', { frameId: frame.id });
      const { quads } = await this.order('DOM.getContentQuads', { backendNodeId });
      const [quad] = Array.isArray(quads) ? quads as unknown[] : [];
      return Array.isArray(quad) && quad.length === 8 ? quad.map(number) : null;
    } catch { return null; }
  }
  private static point(quad: number[], x: number, y: number, width: number, height: number): { x: number; y: number } {
    if (!quad.length) return { x, y };
    const [ax = 0, ay = 0, bx = 0, by = 0, , , dx = 0, dy = 0] = quad;
    const across = x / Math.max(1, width), down = y / Math.max(1, height);
    return { x: ax + across * (bx - ax) + down * (dx - ax), y: ay + across * (by - ay) + down * (dy - ay) };
  }

  async view(): Promise<WebView> {
    await this.fine();
    const lines: string[] = [];
    const blind: string[] = [];
    let left = MOST_LETTERS;
    let dropped = 0;
    let screens = { at: 1, of: 1 };
    const here = siteOf(this.address());
    for (const frame of await this.frames()) {
      if (frame.name) { const quad = await this.place(frame); if (!quad || Math.max(quad[1]!, quad[5]!) < 0 || Math.max(quad[0]!, quad[4]!) < 0) continue; }
      const found = record(await this.ask(frame, call('view', MOST_LINES)));
      this.check();
      dropped += number(found['more']);
      if (!frame.name) {
        const tall = Math.max(1, number(found['window']));
        const of = Math.max(1, Math.ceil(number(found['height']) / tall - 0.05));
        screens = { of, at: Math.min(of, Math.floor(number(found['y']) / tall + 0.5) + 1) };
        if (number(found['height']) - number(found['y']) - tall < 4) screens.at = of;
      }
      if (number(found['canvas'])) blind.push('Part of the page is drawn as one picture (canvas). Its words are not in the list and nothing in it can be used by selector; look at the picture.');
      if (number(found['shut'])) blind.push('Some parts of the page are closed to the office and are not in the list.');
      for (const src of Array.isArray(found['frames']) ? found['frames'] as unknown[] : []) { const site = siteOf(one(src, 300)); if (site && site !== here) blind.push(`A part of the page comes from ${site}. It can be neither read nor used from here.`); }
      for (const item of list(found['lines'])) {
        const href = one(item['href'], 300);
        const line = [
          `${frame.name && `${frame.name} >> `}${one(item['selector'], 300)} "${one(item['text'], 300)}"`,
          ...(item['field'] === true ? [item['hidden'] === true ? 'field, filled in, not for you to read' : item['value'] ? `field with "${one(item['value'], 200)}"` : 'empty field'] : []),
          ...(typeof item['checked'] === 'boolean' ? [item['checked'] ? 'checked' : 'not checked'] : []),
          ...(Array.isArray(item['options']) ? [`choices: ${(item['options'] as unknown[]).map((it) => one(it, 60)).join(' | ')}`] : []),
          ...(href ? [`link to ${siteOf(href) === here ? href.replace(/^https?:\/\/[^/]+/, '') || '/' : href}`.slice(0, 160)] : []),
          ...(item['disabled'] === true ? ['disabled'] : []),
        ].join(', ');
        if ((left -= line.length) < 0) { dropped++; continue; }
        lines.push(line);
      }
    }
    if (!lines.length) lines.push('(nothing)');
    if (dropped > 0) lines.push(`and ${dropped} more in this window`);
    return { url: one(this.address(), 500), title: one(this.title(), 120), lines, blind: [...new Set(blind)], ...screens };
  }

  async read(from: number, most: number): Promise<{ text: string; whole: number; blind: string[] }> {
    await this.fine();
    const parts: string[] = [];
    let cut = false;
    for (const frame of await this.frames()) {
      const found = record(await this.ask(frame, call('read')));
      const text = seen(typeof found['text'] === 'string' ? found['text'] : '', 1_000_000);
      if (!frame.name || text.length > 200) parts.push(text);
      cut ||= found['cut'] === true;
    }
    this.check();
    const all = parts.join('\n\n');
    return { text: all.slice(from, from + most), whole: all.length, blind: cut ? ['The page is very long, and only its first part could be taken in.'] : [] };
  }

  /** Places nobody but the user sees, in parts of the window. */
  private async dark(): Promise<number[][]> {
    const found: number[][] = [];
    for (const frame of await this.frames()) {
      const { rects, width, height } = record(await this.ask(frame, call('dark')));
      const marks = list(rects);
      if (!marks.length) continue;
      const quad = await this.place(frame);
      if (!quad) continue;
      const window = frame.name ? record(await this.ask({ ...frame, id: (await this.frames())[0]!.id }, '({ width: innerWidth, height: innerHeight })')) : { width, height };
      for (const mark of marks) {
        const a = Hold.point(quad, number(mark['x']), number(mark['y']), number(width), number(height));
        const b = Hold.point(quad, number(mark['x']) + number(mark['width']), number(mark['y']) + number(mark['height']), number(width), number(height));
        found.push([a.x / number(window['width']), a.y / number(window['height']), b.x / number(window['width']), b.y / number(window['height'])]);
      }
    }
    return found;
  }

  async picture(): Promise<string | null> {
    await this.fine();
    await this.order('Overlay.hideHighlight').catch(() => {});
    // the mouse would cover what the employee should read, and is no part of the page
    const { tip } = this;
    if (tip) await this.draw('cover', true);
    // a page nobody sees is drawn only while somebody films it, above all when the office is minimised
    const film = !this.shown || this.lent.hidden();
    if (film) await this.order('Page.startScreencast', { format: 'jpeg', quality: 1, maxWidth: 10, maxHeight: 10 });
    try { return await this.shoot(); } finally { if (tip) void this.draw('cover', false); if (film) await this.order('Page.stopScreencast').catch(() => {}); }
  }
  private async shoot(): Promise<string | null> {
    for (let i = 0; i < 3; i++) {
      const before = await this.dark();
      const taken = await Promise.race([this.line().send('Page.captureScreenshot', { format: 'jpeg', quality: 75 }) as Promise<{ data?: string }>, wait(8000).then(() => null)]);
      this.check();
      if (!taken?.data) return null;
      const after = await this.dark();
      this.check();
      // what must stay unseen moved while the picture was taken
      if (JSON.stringify(before) !== JSON.stringify(after)) continue;
      return paint(taken.data, before);
    }
    return null;
  }

  private static split(selector: string): { name: string; inner: string } {
    const found = /^(frame\d+) >> (.+)$/s.exec(selector);
    return found ? { name: found[1]!, inner: found[2]! } : { name: '', inner: selector };
  }
  private async frameOf(name: string): Promise<{ frame: Frame; all: Frame[] }> {
    const all = await this.frames();
    const frame = all.find((it) => it.name === name);
    if (!frame) throw new Error('This frame is not on the page any more. Look at the page again.');
    return { frame, all };
  }

  async find(selector: string): Promise<Thing> {
    await this.fine();
    const { name, inner } = Hold.split(selector);
    const { frame } = await this.frameOf(name);
    if (this.watched) await this.glide(frame, 'reveal', inner);
    const found = record(await this.ask(frame, call('find', inner)));
    this.check();
    failed(found['fault'], selector);
    const text = (key: string, most: number): string => one(found[key], most);
    const form = found['form'] ? record(found['form']) : null;
    return {
      frame: name, selector: text('selector', 1000), print: typeof found['print'] === 'string' ? found['print'].slice(0, 200_000) : '', tag: text('tag', 40), type: text('type', 40), role: text('role', 40), text: text('text', 500), names: text('names', 400),
      href: typeof found['href'] === 'string' ? found['href'].slice(0, 4000) : '', download: found['download'] === true, field: found['field'] === true, long: found['long'] === true, autocomplete: text('autocomplete', 100), most: number(found['most']), opens: found['opens'] === true,
      form: form && {
        action: typeof form['action'] === 'string' ? form['action'].slice(0, 4000) : '', method: one(form['method'], 20), role: one(form['role'], 40), button: one(form['button'], 120),
        fields: list(form['fields']).slice(0, 60).map((it) => ({ name: one(it['name'], 80), type: one(it['type'], 40), value: seen(typeof it['value'] === 'string' ? it['value'] : '', 1000), ...(it['hidden'] === true && { hidden: true as const }) })),
      },
    };
  }

  async act(thing: Thing, step: Step, sends: boolean): Promise<void> {
    await this.fine();
    const { frame, all } = await this.frameOf(thing.frame);
    const quad = await this.place(frame);
    if (!quad) throw new Error('This part of the page cannot be seen now.');
    const keys = step.kind === 'type' || step.kind === 'enter';
    const { moves } = this;
    const arm = async (): Promise<{ x: number; y: number; rect: Record<string, unknown>; corner(x: number, y: number): { x: number; y: number } }> => {
      const found = record(await this.ask(frame, call('arm', thing.selector, thing.print, keys, sends)));
      failed(found['fault'], thing.selector);
      // where a page enlarged with two fingers stands in the window
      const seen = record(await this.ask(all[0]!, '({ x: visualViewport.offsetLeft, y: visualViewport.offsetTop, by: visualViewport.scale })'));
      this.lens = { x: number(seen['x']), y: number(seen['y']), by: number(seen['by']) || 1 };
      const aside = quad.length ? this.lens : { x: 0, y: 0 };
      const corner = (x: number, y: number): { x: number; y: number } => { const it = Hold.point(quad, x, y, number(found['width']), number(found['height'])); return { x: it.x + aside.x, y: it.y + aside.y }; };
      return { ...corner(number(found['x']), number(found['y'])), rect: record(found['rect']), corner };
    };
    this.sending = sends;
    try {
      for (const other of all) if (other !== frame) await this.ask(other, call('shut', sends));
      if (this.watched) await this.glide(frame, 'reveal', thing.selector);
      let at = await arm();
      const click = step.kind === 'click';
      let from = await this.travel(at, click);
      if (click) await wait(this.went ? RESTS : 60);
      // the mouse over it may have changed something; what is clicked is what was meant, or nothing
      if (click || from) at = await arm().catch(async (error: Error) => {
        if (!click || !from) throw error;
        // something on the way opened or closed: back to where it came from, and then straight to the goal
        await this.move(from);
        await wait(350);
        this.check();
        const again = await arm().catch(() => { throw error; });
        await this.move(again);
        await wait(60);
        return arm();
      });
      // the page moved meanwhile: the mouse follows before anything is pressed
      for (let i = 0; i < 3 && from && this.tip && Math.hypot(this.tip.x - at.x, this.tip.y - at.y) > 0.5; i++) {
        from = await this.travel(at, click);
        at = await arm();
      }
      // one that never rests is not hunted for ever
      if (this.tip && from && Math.hypot(this.tip.x - at.x, this.tip.y - at.y) > 0.5) { this.tip = { x: at.x, y: at.y }; await this.stay(); }
      if (this.shown) void this.mark(at.rect, at.corner);
      if (from) void this.draw('sign', click || step.kind === 'choose' ? 'click' : 'type');
      this.check();
      if (step.kind === 'click') {
        this.ours = { x: at.x, y: at.y, until: Date.now() + 1500 };
        await this.mouse('mousePressed', at, { button: 'left', buttons: 1, clickCount: 1 });
        await this.mouse('mouseReleased', at, { button: 'left', clickCount: 1 });
      } else if (step.kind === 'choose' || (step.kind === 'type' && WHOLE.test(thing.type))) {
        failed(record(await this.ask(frame, call('set', step.text)))['fault'], thing.selector);
      } else {
        const focused = record(await this.ask(frame, call('focus', step.kind === 'type')));
        failed(focused['fault'], thing.selector);
        this.check();
        if (step.kind === 'enter') await this.press('Enter');
        else if (step.text) await this.order('Input.insertText', { text: step.text });
        else if (focused['empty'] !== true) await this.press('Delete');
      }
      if (step.kind === 'type' || step.kind === 'choose') this.written = moves;
      await wait(120);
      if (this.moves === moves) {
        const faults: string[] = [];
        let arrived = 0;
        for (const it of all) { const told = record(await this.ask(it, call('done')).catch(() => null)); if (told['fault']) faults.push(String(told['fault'])); arrived += number(told['arrived']); }
        if (this.moves === moves) {
          if (faults.includes('sends')) this.refuse('sending a form: nobody allowed that');
          else if (faults.length) throw new Error('The page changed this element in the moment before it was used, so the office did nothing. Look at the page again and decide anew.');
          else if (step.kind === 'click' && !arrived) throw new Error('The click did not reach the element, because something else lies there. Look at the page again.');
        }
      }
      await this.rest(6000);
      void this.stay();
    } finally {
      this.sending = false;
      if (sends && this.over === null) for (const it of await this.frames().catch(() => [])) await this.ask(it, call('calm')).catch(() => {});
    }
    this.check();
  }

  private async mark(rect: Record<string, unknown>, corner: (x: number, y: number) => { x: number; y: number }): Promise<void> {
    const a = corner(number(rect['x']), number(rect['y'])), b = corner(number(rect['x']) + number(rect['width']), number(rect['y']) + number(rect['height']));
    const { wired } = this;
    if (!wired?.open()) return;
    const { colour } = this.look, [red, green, blue] = [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16)), own = { r: red, g: green, b: blue };
    const tell = (method: string, params: object = {}): Promise<unknown> => (!wired.open() ? Promise.resolve() : wired.send(method, params).catch(() => {}));
    await tell('Overlay.highlightRect', { x: Math.round(a.x), y: Math.round(a.y), width: Math.max(1, Math.round(b.x - a.x)), height: Math.max(1, Math.round(b.y - a.y)), color: { ...own, a: 0.16 }, outlineColor: { ...own, a: 0.9 } });
    await wait(900);
    await tell('Overlay.hideHighlight');
  }

  private async press(key: string): Promise<void> {
    const codes: Record<string, number> = { Enter: 13, Escape: 27, Tab: 9, Delete: 46, PageUp: 33, PageDown: 34, End: 35, Home: 36, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };
    this.ours = { key, until: Date.now() + 1500 };
    for (const type of ['keyDown', 'keyUp']) await this.order('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: codes[key], ...(type === 'keyDown' && key === 'Enter' && { text: '\r' }) });
  }

  async key(name: string): Promise<void> {
    await this.fine();
    await this.press(name);
    await this.rest(3000);
    this.check();
  }

  async scroll(way: 'down' | 'up'): Promise<void> {
    await this.fine();
    const [main] = await this.frames();
    if (this.watched) {
      const middle = this.tip ?? record(await this.ask(main!, '({ x: innerWidth / 2, y: innerHeight / 2 })'));
      if (await this.travel({ x: number(middle.x), y: number(middle.y) }, false)) void this.draw('sign', way);
      this.check();
    }
    const by = way === 'down' ? 1 : -1;
    if (!(this.watched ? await this.glide(main!, 'scroll', by) : record(await this.ask(main!, call('scroll', by, false)))['moved'] === true)) {
      // the page itself does not move, but something in it may
      const { width, height } = record(await this.ask(main!, '({ width: innerWidth, height: innerHeight })'));
      await this.order('Input.dispatchMouseEvent', { type: 'mouseWheel', x: number(width) / 2, y: number(height) / 2, deltaX: 0, deltaY: (way === 'down' ? 1 : -1) * number(height) * 0.8 });
    }
    await this.rest(2500);
    this.check();
  }

  async wait(text: string, ms: number): Promise<boolean> {
    await this.fine();
    const end = Date.now() + ms;
    do {
      for (const frame of await this.frames()) if (await this.ask(frame, call('has', text)).catch(() => false) === true) return true;
      await wait(300);
      this.check();
    } while (Date.now() < end);
    return false;
  }
}

/** Throws what the employee should hear when the element cannot be used. */
function failed(fault: unknown, selector: string): void {
  if (!fault) return;
  const [kind, ...rest] = String(fault).split(' ');
  const name = `"${one(selector, 200)}"`;
  const said: Record<string, string> = {
    syntax: `${name} is no selector. Take one from the last answer.`, none: `Nothing on the page fits ${name}. Take a selector from the last answer.`, many: `Several elements fit ${name}. Take a selector from the last answer.`,
    hidden: `${name} is on the page but cannot be seen, so a person could not use it either.`, covered: `${name} is covered by "${one(rest.join(' '), 200) || 'something else'}", so a person could not hit it either.`,
    changed: 'This element is not what it was a moment ago, so the office did nothing. Look at the page again and decide anew.', closed: 'This field is disabled or can only be read.', 'no option': 'This list has no such entry.', 'no value': 'This field did not take the text. Dates are written as 2026-12-31, times as 13:45.',
  };
  throw new Error(said[String(fault)] ?? said[kind!] ?? 'The page did not answer.');
}

/** Paints over what must not be seen, and makes the picture small enough. */
function paint(data: string, dark: number[][]): string | null {
  let image = nativeImage.createFromBuffer(Buffer.from(data, 'base64'));
  if (image.isEmpty()) return null;
  if (image.getSize().width > WIDEST) image = image.resize({ width: WIDEST });
  else if (!dark.length) return data;
  if (!dark.length) return image.toJPEG(75).toString('base64');
  const { width, height } = image.getSize();
  const dots = image.toBitmap();
  const line = dots.length / height;
  for (const [left = 0, top = 0, right = 0, bottom = 0] of dark) {
    const from = Math.max(0, Math.floor(left * width) - 2), to = Math.min(width, Math.ceil(right * width) + 2);
    for (let y = Math.max(0, Math.floor(top * height) - 2); y < Math.min(height, Math.ceil(bottom * height) + 2); y++) if (to > from) dots.fill(0x55, y * line + from * 4, y * line + to * 4);
  }
  return nativeImage.createFromBitmap(dots, { width, height }).toJPEG(75).toString('base64');
}

/** Names that stand for a website in our own checks although they lead to this computer. Dead in the finished app, whatever its environment says. */
export const testSites = (packaged: boolean, env: NodeJS.ProcessEnv): string[] => (!packaged && env['BOT_OFFICE_DEBUG'] === '1' ? (env['BOT_OFFICE_TEST_SITES'] ?? '').split(',').map((it) => it.trim().toLowerCase()).filter((it) => it.endsWith('.test')) : []);

/** The browser of the office as the engine sees it. The window comes later than the engine, so it is put in afterwards. */
export class Hands implements WebTabs {
  private browser: Browser | null = null;
  private readonly tests = testSites(app.isPackaged, process.env);
  private looks: (who: Holder) => Look = () => ({ name: '', colour: COLOUR });
  connect(browser: Browser, looks: (who: Holder) => Look): void { this.browser = browser; this.looks = looks; }
  private get here(): Browser {
    if (!this.browser) throw new Error('The browser of the office is not there now.');
    return this.browser;
  }
  private get session(): Session { return this.here.session; }

  async open(who: Holder): Promise<WebTab> { return this.here.lend(who.projectId, null, (lent) => new Hold(lent, who, (host) => this.numbers(host), false, () => this.looks(who))); }
  async take(tabId: string, who: Holder): Promise<WebTab | null> {
    if (!this.here.free(tabId, who.projectId)) return null;
    return this.here.lend(who.projectId, tabId, (lent) => new Hold(lent, who, (host) => this.numbers(host), true, () => this.looks(who)));
  }
  offered(tabId: string, projectId: string): { url: string; title: string; own: boolean } {
    const found = this.here.offered(tabId, projectId);
    if (!found) throw new Problem('tab-gone', 'This tab is not there any more, or it shows no website.');
    if (found.held) throw new Problem('tab-held', 'Somebody already works in this tab.');
    return found;
  }
  async known(site: string): Promise<boolean> { return (await this.session.cookies.get({ domain: site.replace(/:\d+$/, '') })).length > 0; }

  async numbers(host: string): Promise<string[]> {
    if (this.tests.includes(host.toLowerCase())) return ['192.0.2.1'];
    try { return (await this.session.resolveHost(host)).endpoints.map((it) => it.address); } catch {
      // through a proxy a name may be known only at its other end, and there "near" is not here
      const way = await this.session.resolveProxy(`https://${host}/`).catch(() => 'DIRECT');
      return /DIRECT/.test(way) ? [] : ['192.0.2.1'];
    }
  }
}
