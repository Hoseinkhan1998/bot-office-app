// The door for our extension in Chrome: a WebSocket on this computer that says nothing to anybody else. Nothing here knows
// Electron, so the tests can stand at both ends.
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { equal, FRESH, fresh, half, meet, MOST_BEFORE, MOST_BYTES, ORIGIN, PATH, PORTS, promise, proof, TALK, type Ask, type FromApp, type FromChrome, type Half } from '../../shared/chrome-link';

/** Strangers at the door at the same time, and how long each has. */
const MOST_STRANGERS = 4;
const PATIENCE = 10_000;
/** So many wrong tries, and the door stays shut for a while. */
const MOST_WRONG = 10;
const SHUT = 60_000;
const LATE = 40_000;
/** Somebody who says nothing for so long is gone; the other side speaks every twenty seconds. */
const SILENT = 50_000;

export const BROKEN = 'The connection to Chrome broke, so it is not certain that your last step was done. Do not simply repeat it.';

export interface Keeper {
  /** The secret of the pairing, or null. */
  read(): string | null;
  /** Throws when it cannot be kept safely. */
  write(secret: string | null): void;
}
export interface Heard {
  /** Something changed in what the window shows. */
  changed(): void;
  joined(version: string, talk: number): void;
  left(): void;
  /** That of the user, so that the first question over there is in it too. */
  language(): string;
  says(message: FromChrome): void;
}
type Wish = Ask extends infer One ? One extends { n: number } ? Omit<One, 'n'> : never : never;

const record = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {});

export class Link {
  private server: Server | null = null;
  private readonly sockets = new WebSocketServer({ noServer: true, maxPayload: MOST_BYTES, perMessageDeflate: false });
  private friend: WebSocket | null = null;
  private strangers = new Set<WebSocket>();
  private wrong: number[] = [];
  private readonly used = new Map<string, number>();
  private count = 0;
  private readonly open = new Map<number, { done(value: unknown): void; fail(error: Error): void; timer: NodeJS.Timeout }>();
  /** Until when somebody new may knock. */
  private until = 0;
  /** Somebody new, whose number the user compares. */
  private asking: { number: string; yes(): void; no(): void } | null = null;
  private starting: Promise<void> = Promise.resolve();

  constructor(private readonly keeper: Keeper, private readonly heard: Heard, private readonly ports: readonly number[] = PORTS, private readonly now: () => number = Date.now) {}

  get number(): string | null { return this.asking?.number ?? null; }
  get connected(): boolean { return this.friend !== null; }
  get paired(): boolean { return this.keeper.read() !== null; }
  get waiting(): boolean { return this.now() < this.until; }
  get port(): number | null { return (this.server?.address() as AddressInfo | null)?.port ?? null; }

  /** The door is only there when somebody may come. */
  start(): Promise<void> { return (this.starting = this.starting.then(() => (this.server || !(this.paired || this.waiting) ? undefined : this.listen()))); }

  /** Lets somebody new come for the next minutes. */
  async invite(ms: number): Promise<void> {
    this.until = this.now() + ms;
    await this.start();
    setTimeout(() => { if (!this.waiting) { this.asking?.no(); this.rest(); this.heard.changed(); } }, ms + 50).unref();
    this.heard.changed();
  }

  private async listen(): Promise<void> {
    for (const port of this.ports) {
      const server = createServer({ requestTimeout: PATIENCE, headersTimeout: PATIENCE, maxHeaderSize: 8192, requireHostHeader: false }, (request) => request.socket.destroy());
      // Node would answer these by itself
      for (const name of ['checkContinue', 'checkExpectation', 'connect']) server.on(name, (request: IncomingMessage) => request.socket.destroy());
      server.on('clientError', (_error, socket) => socket.destroy());
      server.on('upgrade', (request, socket, head) => this.knock(request, socket, head));
      const fine = await new Promise<boolean>((done) => { server.once('error', () => done(false)); server.listen({ port, host: '127.0.0.1', exclusive: true }, () => done(true)); });
      if (!fine) continue;
      server.on('error', () => {});
      this.server = server;
      return;
    }
    throw new Error('None of the ports for Chrome is free on this computer.');
  }

  /** Whoever is not our extension gets no answer at all, not even a wrong one. */
  private knock(request: IncomingMessage, socket: Duplex, head: Buffer): void {
    socket.on('error', () => {});
    const now = this.now();
    this.wrong = this.wrong.filter((at) => now - at < SHUT);
    if (request.headers.origin !== ORIGIN || request.url !== PATH || request.headers.host !== `127.0.0.1:${this.port}` || this.strangers.size >= MOST_STRANGERS || this.wrong.length >= MOST_WRONG) { socket.destroy(); return; }
    this.sockets.handleUpgrade(request, socket, head, (it) => this.meet(it));
  }

  private meet(it: WebSocket): void {
    this.strangers.add(it);
    const timer = setTimeout(() => it.terminate(), PATIENCE);
    let step: (said: Record<string, unknown>) => Promise<void>;
    const say = (message: object): void => { if (it.readyState === it.OPEN) it.send(JSON.stringify(message)); };
    const over = (): void => { clearTimeout(timer); this.strangers.delete(it); };
    const first = async (said: Record<string, unknown>): Promise<void> => {
      if ('pair' in said) return this.pair(it, said, say, timer, (next) => { step = next; });
      const secret = this.keeper.read();
      const { hello, at } = said;
      if (!secret || typeof hello !== 'string' || typeof at !== 'number' || Math.abs(this.now() - at) > FRESH || this.used.has(hello) || !equal(said['proof'], await proof(secret, 'hello', hello, String(at)))) throw new Error('stranger');
      for (const [old, when] of this.used) if (this.now() - when > 2 * FRESH) this.used.delete(old);
      this.used.set(hello, this.now());
      const mine = fresh();
      step = async (last) => {
        if (!equal(last['proof'], await proof(secret, 'chrome', mine, hello)) || this.keeper.read() !== secret) throw new Error('stranger');
        over();
        this.welcome(it, String(last['version'] ?? '').slice(0, 20), Number(last['talk']));
      };
      say({ hello: mine, proof: await proof(secret, 'app', hello, mine), talk: TALK });
    };
    step = first;
    let line = Promise.resolve();
    const hear = (data: Buffer, binary: boolean): void => {
      line = line.then(async () => {
        if (!this.strangers.has(it)) return;
        if (binary || data.length > MOST_BEFORE) throw new Error('too much');
        await step(record(JSON.parse(data.toString('utf8'))));
      }).catch(() => { this.wrong.push(this.now()); it.terminate(); });
    };
    it.on('message', hear);
    it.on('error', () => {});
    it.on('close', over);
  }

  // ------------------------------------------------------------- the first time

  private async pair(it: WebSocket, said: Record<string, unknown>, say: (message: object) => void, timer: NodeJS.Timeout, then: (next: (said: Record<string, unknown>) => Promise<void>) => void): Promise<void> {
    const promised = said['pair'];
    if (!this.waiting || this.asking || typeof promised !== 'string' || promised.length > 100) throw new Error('not now');
    const mine: Half = await half();
    then(async (shown) => {
      const theirs = { open: String(shown['open'] ?? ''), salt: String(shown['salt'] ?? '') };
      if (!this.waiting || this.asking || theirs.open === mine.open || !equal(promised, await promise(theirs.open, theirs.salt))) throw new Error('not what was promised');
      const { secret, number } = await meet(mine, theirs, true);
      // from here on a person decides, and a person needs longer
      clearTimeout(timer);
      let [here, there] = [false, false];
      const end = (): void => { if (this.asking === asking) { this.asking = null; this.heard.changed(); } };
      const both = (): void => {
        if (!here || !there) return;
        this.until = 0;
        this.keeper.write(secret);
        end();
        say({ kept: true });
        // it comes again by the ordinary way
        setTimeout(() => it.close(), 300);
        this.heard.changed();
      };
      const asking = {
        number,
        yes: () => { if (here) return; here = true; void proof(secret, 'yes', 'app').then((one) => { say({ yes: one }); both(); }).catch(() => it.terminate()); },
        no: () => { end(); it.terminate(); },
      };
      this.asking = asking;
      it.on('close', end);
      this.heard.changed();
      then(async (last) => {
        if (!equal(last['yes'], await proof(secret, 'yes', 'chrome'))) throw new Error('stranger');
        there = true;
        both();
      });
    });
    say({ open: mine.open, salt: mine.salt, language: this.heard.language() });
  }
  /** The user compared the two numbers. */
  answer(same: boolean): void { if (same) this.asking?.yes(); else this.asking?.no(); }

  // ------------------------------------------------------------- the friend

  private welcome(it: WebSocket, version: string, talk: number): void {
    // a browser that started again comes back before the old line is known to be dead
    this.drop();
    this.friend = it;
    it.removeAllListeners('message');
    let last = this.now();
    const watch = setInterval(() => { if (this.now() - last > SILENT) it.terminate(); }, 5000);
    it.on('message', (data: Buffer, binary: boolean) => {
      last = this.now();
      if (this.friend !== it) return;
      let said: Record<string, unknown>;
      try { if (binary) throw new Error('binary'); said = record(JSON.parse(data.toString('utf8'))); } catch { it.terminate(); return; }
      if (said['tell'] === 'alive') this.send({ tell: 'alive' });
      if (typeof said['n'] !== 'number') return this.heard.says(said as unknown as FromChrome);
      const waits = this.open.get(said['n']);
      // an answer nobody waits for is dropped
      if (!waits) return;
      this.open.delete(said['n']);
      clearTimeout(waits.timer);
      if (typeof said['no'] === 'string') waits.fail(new Error(said['no'].slice(0, 500))); else waits.done(said['fine']);
    });
    it.on('close', () => { clearInterval(watch); if (this.friend === it) this.drop(); });
    it.send(JSON.stringify({ welcome: true }));
    this.heard.joined(version, talk);
    this.heard.changed();
  }

  private drop(): void {
    const { friend } = this;
    if (!friend) return;
    this.friend = null;
    const waiting = [...this.open.values()];
    this.open.clear();
    // what was asked is never asked again by itself: nobody knows whether it was done
    for (const one of waiting) { clearTimeout(one.timer); one.fail(new Error(BROKEN)); }
    friend.terminate();
    this.heard.left();
    this.heard.changed();
  }

  send(message: FromApp): void { if (this.friend?.readyState === 1) this.friend.send(JSON.stringify(message)); }
  ask(wish: Wish): Promise<unknown> {
    if (!this.friend) return Promise.reject(new Error('Chrome is not connected to the office now.'));
    const n = ++this.count;
    return new Promise((done, fail) => {
      const timer = setTimeout(() => { this.open.delete(n); fail(new Error('Chrome did not answer in time.')); }, LATE);
      this.open.set(n, { done, fail, timer });
      this.send({ ...wish, n } as Ask);
    });
  }

  /** Nobody may come any more who is not known. */
  private rest(): void { if (!this.paired && !this.waiting) this.close(); }
  /** The pairing is over, on this side and, when it is there, on the other. */
  forget(): void {
    this.send({ tell: 'bye' });
    this.keeper.write(null);
    this.until = 0;
    this.asking?.no();
    const { friend } = this;
    if (friend) { setTimeout(() => { if (this.friend === friend) this.drop(); this.rest(); }, 100); } else this.rest();
    this.heard.changed();
  }
  close(): void {
    this.drop();
    for (const one of this.strangers) one.terminate();
    this.server?.close();
    this.server?.closeAllConnections();
    this.server = null;
  }
}
