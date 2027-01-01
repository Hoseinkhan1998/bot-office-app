// The user's Chrome behind the same hands as the browser of the office. What may be done is decided in the engine and in
// `Hold`; the extension passes it on to tabs of its own and looks at every step once more.
import { randomUUID } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Holder, WebTab } from '../../engine/web';
import { siteOf } from '../../engine/sites';
import { TALK, type FromChrome } from '../../shared/chrome-link';
import { CHROME_TAB, type ChromeEvent, type ChromeState } from '../../shared/chrome-types';
import { Problem } from '../../shared/problem';
import { isLocal, isNear } from '../../shared/address';
import { Hold, type Lent } from '../browser/hands';
import type { Look } from '../browser/pointer';
import type { Line } from '../browser/line';
import { giveWay } from './way';
import { BROKEN, Link, type Keeper } from './link';

/** So long somebody new may come. */
const INVITED = 10 * 60_000;
const COLOUR = 'cyan';

interface Page { name: string; url: string; title: string; loading: boolean; shown: boolean; low: boolean; fault: string; hold: Hold | null; heard: ((method: string, params: unknown) => void) | null; dead: boolean; crashed: boolean }

const list = (folder: string, inner = ''): string[] => readdirSync(join(folder, inner), { withFileTypes: true }).flatMap((one) => (one.isDirectory() ? list(folder, join(inner, one.name)) : [join(inner, one.name)]));
/** Whether two folders hold the same files with the same content. */
export function same(one: string, other: string): boolean {
  if (!existsSync(other)) return false;
  const [a, b] = [list(one).sort(), list(other).sort()];
  return a.join('\n') === b.join('\n') && a.every((file) => statSync(join(one, file)).size === statSync(join(other, file)).size && readFileSync(join(one, file)).equals(readFileSync(join(other, file))));
}

export interface Around {
  /** Where the extension lies in the app, and where Chrome loads it from. That place never changes. */
  source: string;
  folder: string;
  keeper: Keeper;
  numbers(host: string): Promise<string[]>;
  nameOf(who: { projectId: string; employeeId: string }): string;
  /** The name and the colour its mouse wears. */
  looksOf(who: { projectId: string; employeeId: string }): Look;
  language(): string;
  /** Somebody pressed "Stop everything" in Chrome. */
  stop(employees: { projectId: string; employeeId: string; conversationId: string }[]): void;
  tell(event: ChromeEvent): void;
}

export class Chrome {
  private readonly link: Link;
  private readonly pages = new Map<string, Page>();
  private readonly offers = new Map<string, { url: string; title: string }>();
  private version = '';
  private talk = TALK;
  /** How often it was told to start anew, and when last. */
  private told = 0;
  private toldAt = 0;
  private timer: NodeJS.Timeout | null = null;
  private readonly wanted: string;

  constructor(private readonly around: Around, ports?: readonly number[]) {
    this.wanted = existsSync(join(around.source, 'manifest.json')) ? (JSON.parse(readFileSync(join(around.source, 'manifest.json'), 'utf8')) as { version: string }).version : '';
    this.link = new Link(around.keeper, {
      changed: () => this.changed(),
      joined: (version, talk) => { this.version = version; this.talk = talk; this.offers.clear(); this.renew(); },
      left: () => this.left(), language: () => around.language(),
      says: (message) => this.says(message),
    }, ports);
  }

  /** At the start of the app: newer files go to their place, and the door opens when somebody may come. */
  async start(): Promise<void> {
    if (!this.link.paired) return;
    this.lay();
    await this.link.start();
  }
  private lay(): void {
    const { source, folder } = this.around;
    if (this.pages.size || same(source, folder)) return;
    rmSync(folder, { recursive: true, force: true });
    mkdirSync(folder, { recursive: true });
    cpSync(source, folder, { recursive: true });
  }
  private get old(): boolean { return this.link.connected && (this.version !== this.wanted || this.talk !== TALK); }
  /** An extension Chrome loaded from a folder does not renew itself. It is told when nobody works. An extension that was still
      putting a tab away did not listen, so it is told again with a later sign of life, but not for ever. */
  private renew(): void {
    if (!this.old || this.pages.size || this.told >= 3 || Date.now() - this.toldAt < 30_000) return;
    this.told++;
    this.toldAt = Date.now();
    this.link.send({ tell: 'reload' });
  }

  get ready(): boolean { return this.link.connected && this.talk === TALK; }
  state(): ChromeState {
    const state = this.link.number ? 'asks' : this.link.connected ? 'on' : this.link.waiting ? 'waits' : this.link.paired ? 'away' : 'off';
    return { state, number: this.link.number, folder: this.around.folder, old: this.old, tabs: [...this.pages.values()].filter((one) => one.hold).map((one) => ({ id: CHROME_TAB + one.name, url: one.url, title: one.title, held: { ...one.hold!.grip } })) };
  }
  private changed(): void {
    this.timer ??= setTimeout(() => {
      this.timer = null;
      const state = this.state();
      this.around.tell({ type: 'state', state });
      this.people();
    }, 60);
  }
  private people(): void { if (this.link.connected) this.link.send({ tell: 'people', language: this.around.language(), people: this.state().tabs.map((one) => ({ tab: one.id.slice(CHROME_TAB.length), name: this.around.nameOf(one.held), state: one.held.state === 'works' && one.held.wants ? 'asks' : one.held.state, doing: one.held.doing })) }); }

  async setUp(): Promise<void> {
    if (!this.link.connected) this.lay();
    try { await this.link.invite(INVITED); } catch { throw new Problem('chrome-port', 'The ports the office uses for Chrome are taken by another program.'); }
  }
  answer(yes: boolean): void { this.link.answer(yes); }
  forget(): void { for (const page of [...this.pages.values()]) this.gone(page, 'The CEO ended the connection to Chrome.'); this.link.forget(); }
  close(): void { for (const page of [...this.pages.values()]) page.hold?.end(); this.link.close(); if (this.timer) clearTimeout(this.timer); }

  // ------------------------------------------------------------- what Chrome says

  private left(): void { for (const page of [...this.pages.values()]) this.gone(page, `${BROKEN} The page is gone.`); this.offers.clear(); }
  private gone(page: Page, why: string): void {
    page.dead = true;
    this.pages.delete(page.name);
    const { hold } = page;
    page.hold = null;
    hold?.closed(why);
    this.changed();
    this.renew();
  }

  private says(message: FromChrome): void {
    if ('may' in message) return void this.may(message);
    if ('stop' in message) return this.around.stop([...this.pages.values()].flatMap((one) => (one.hold ? [one.hold.grip] : [])));
    // for a tab nobody has any more the small window only learns how things are now
    if ('hold' in message) { const { hold } = message, id = CHROME_TAB + String(message.tab); if (!this.of(id)?.hold) this.people(); else if (hold === 'pause' || hold === 'take' || hold === 'give') this.holdTab(id, hold); return; }
    if ('offer' in message) return this.offer(message);
    if ('tell' in message) { if (message.tell === 'bye') this.link.forget(); else { this.people(); this.renew(); } return; }
    if (!('news' in message)) return;
    const page = this.pages.get(message.tab);
    if (!page) return;
    const { hold } = page;
    const text = (value: unknown, most: number): string => (typeof value === 'string' ? value.slice(0, most) : '');
    switch (message.news) {
      case 'page':
        Object.assign(page, { url: text(message.url, 8000), title: text(message.title, 300), loading: message.loading === true, low: message.low === true, fault: text(message.fault, 200) });
        if (page.shown !== (message.shown === true)) { page.shown = message.shown === true; hold?.show(page.shown); }
        return this.changed();
      case 'moved': return hold?.moved();
      case 'answered': return hold?.answered(Number(message.status));
      case 'popup': hold?.popup(text(message.url, 4000)); return;
      case 'refused': return hold?.refuse(text(message.what, 200));
      case 'touched': return hold?.touched({ ...(typeof message.x === 'number' && { x: message.x }), ...(typeof message.y === 'number' && { y: message.y }), ...(typeof message.key === 'string' && { key: message.key }) });
      case 'heard': return page.heard?.(text(message.method, 100), message.params);
      case 'gone': return this.gone(page, 'The tab in Chrome is closed, or the CEO took it away from the office. Do not open the site again unless your task cannot be done without it.');
    }
  }
  private async may({ may, tab, url, main, frame, method }: Extract<FromChrome, { main: boolean }>): Promise<void> {
    const hold = this.pages.get(tab)?.hold;
    const yes = hold && typeof url === 'string' ? await hold.passes(url, main === true, frame === true, String(method)).catch(() => false) : false;
    this.link.send({ may, yes });
  }
  private offer({ offer, url, title }: { offer: string; url: string; title: string }): void {
    let host = '';
    try { host = new URL(url).hostname; } catch { return; }
    if (typeof offer !== 'string' || offer.length > 60 || !siteOf(url) || isLocal(host) || isNear(host)) return;
    if (this.offers.size > 20) this.offers.delete(this.offers.keys().next().value!);
    const one = { url: url.slice(0, 4000), title: String(title).slice(0, 200) };
    this.offers.set(offer, one);
    this.around.tell({ type: 'offered', tab: { id: CHROME_TAB + offer, ...one } });
  }

  // ------------------------------------------------------------- tabs

  offered(id: string): { url: string; title: string; own: boolean } {
    const name = id.slice(CHROME_TAB.length);
    const page = this.pages.get(name);
    const one = this.offers.get(name) ?? page;
    if (!one || !this.ready) throw new Problem('tab-gone', 'This tab is not there any more, or it shows no website.');
    if (page) throw new Problem('tab-held', 'Somebody already works in this tab.');
    return { url: one.url, title: one.title, own: false };
  }

  private async lend(who: Holder, name: string, given: boolean): Promise<WebTab | null> {
    if (!this.ready) throw new Error('Chrome is not connected to the office now.');
    const page: Page = { name, url: '', title: '', loading: false, shown: false, low: false, fault: '', hold: null, heard: null, dead: false, crashed: false };
    this.pages.set(name, page);
    const ask = (wish: object): Promise<unknown> => this.link.ask({ ...wish, tab: name } as never);
    let begun = false;
    const line: Line = {
      alive: () => !page.dead, crashed: () => page.crashed, loading: () => page.loading, open: () => !page.dead && !page.crashed && begun,
      begin: async (heard) => { page.heard = heard; begun = true; },
      release: () => { begun = false; page.heard = null; },
      send: async (method, params = {}) => (await ask({ do: 'order', method, params }) ?? {}) as Record<string, unknown>,
      kill: async () => { await ask({ do: 'kill' }); page.crashed = true; begun = false; page.url = ''; },
      mute: (on) => void ask({ do: 'mute', on }).catch(() => {}),
      back: async () => (await ask({ do: 'back' })) === true,
      // the extension never goes back to an empty page
      forget: () => {},
    };
    const lent: Lent = {
      id: CHROME_TAB + name, line: () => line, address: () => (/^https?:/i.test(page.url) ? page.url : ''), title: () => page.title,
      fault: () => (page.fault ? `The page could not be opened: ${page.fault}.` : ''),
      load: (url) => { page.fault = ''; page.crashed = false; page.loading = true; void ask({ do: 'go', url }).catch((error: Error) => { page.fault = error.message; page.loading = false; }); },
      changed: () => this.changed(), hidden: () => false, lowered: () => page.low, come: () => ask({ do: 'come' }),
      // Chrome shows them to the user itself
      question: () => null,
      turned: async (user) => { try { await ask({ do: 'turn', user }); } catch (error) { if (!user) this.gone(page, 'Chrome could not guard this tab again, so the office let go of it.'); throw error; } },
      end: (keep) => { this.pages.delete(name); page.hold = null; this.changed(); /* only when its guard is gone and the tab is put away, or a new start would leave it behind */ void ask({ do: 'end', keep }).catch(() => {}).then(() => this.renew()); },
    };
    page.hold = new Hold(lent, who, (host) => this.around.numbers(host), given, () => this.around.looksOf(who));
    try {
      const fine = await ask({ do: given ? 'take' : 'new', group: `Bot Office · ${this.around.nameOf(who)}`, colour: COLOUR });
      if (fine !== true || page.dead) { this.pages.delete(name); return null; }
    } catch (error) { this.pages.delete(name); throw error; }
    this.offers.delete(name);
    this.changed();
    return page.hold;
  }
  async open(who: Holder): Promise<WebTab> {
    const tab = await this.lend(who, randomUUID(), false);
    if (!tab) throw new Error('Chrome opened no tab.');
    return tab;
  }
  take(id: string, who: Holder): Promise<WebTab | null> {
    const name = id.slice(CHROME_TAB.length);
    return !this.offers.has(name) || this.pages.has(name) ? Promise.resolve(null) : this.lend(who, name, true);
  }

  private of(id: string): Page | undefined { return this.pages.get(id.slice(CHROME_TAB.length)); }
  holdTab(id: string, how: 'pause' | 'take' | 'give'): void { const hold = this.of(id)?.hold; if (!hold) throw new Problem('page-back', 'Nobody works with this page any more.'); if (how === 'pause') hold.pause(); else if (how === 'take') hold.take(); else void hold.give('ceo'); }
  async show(id: string): Promise<void> { const page = this.of(id); if (!page) throw new Problem('tab-gone', 'This tab is not there any more.'); await giveWay(); await this.link.ask({ do: 'front', tab: page.name } as never); }
}
