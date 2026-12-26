// The accounts of the tools: finding a program, signing in, installing, and a report for when something does not work.
import { execFile } from 'node:child_process';
import { lstatSync } from 'node:fs';
import { release } from 'node:os';
import { basename, join } from 'node:path';
import type { CopyOffer, Hookup, Probe, Provider } from '../shared/engine-types';
import { Problem } from '../shared/problem';
import type { Adapter } from './adapters/types';
import { WINGET, type Tool } from './adapters/find';
import type { Program } from './adapters/program';
import { Copies, offerOf, sizeOf, type Fetch } from './copies';
import { fixedDrives, isAside, walk } from './drives';
import { until, type Outcome } from './login';
import { proxyOf, useProxy } from './network';
import { runInWindow } from './process';
import { madeBy, signerOf } from './signature';
import { cleaned, faultIn, withoutName } from './words';

/** Where the office keeps tools of its own, and how it loads them. The last two only a check replaces. */
export interface Own { folder: string; get: Fetch; drives?: string[]; isMakers?: (tool: Tool, path: string) => Promise<boolean> }
interface Kept { kept<T>(key: string): T | undefined; keep(key: string, value: unknown): void }
interface Running { own: boolean; what: Hookup['what']; stop: AbortController; over: Promise<Probe> }

const chosenKey = (provider: Provider): string => `program:${provider}`;
const knownKey = (provider: Provider): string => `signed-in:${provider}`;
const foundKey = (provider: Provider): string => `found:${provider}`;
const lookedKey = (provider: Provider): string => `looked:${provider}`;
const PROXY = 'proxy';
const WANTED: Record<Tool, string> = { claude: 'claude.exe', codex: 'codex.exe', antigravity: 'agy.exe' };
const isArm = (): boolean => process.arch === 'arm64' || /ARMv\d|ARM64/i.test(process.env['PROCESSOR_IDENTIFIER'] ?? '');
/** Named only when it really runs here. */
const nekoray = (): Promise<boolean> => new Promise((done) => execFile(join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'tasklist.exe'), ['/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 10_000 }, (_error, out) => done(/^"neko(?:ray|box)[^"]*\.exe"/im.test(out ?? ''))));
const alias = (): string => join(process.env['LOCALAPPDATA'] ?? '', 'Microsoft', 'WindowsApps', 'winget.exe');
/** It is no usual file but a door to a Store app, which not every way of looking can see. */
const hasWinget = (): boolean => { try { return Boolean(lstatSync(alias())); } catch { return false; } };
const installOf = (tool: Tool): string[] => ['install', '--id', WINGET[tool], '--exact'];

export class Accounts {
  readonly doings: Partial<Record<Provider, Hookup>> = {};
  private readonly running = new Map<Provider, Running>();
  private readonly last = new Map<Provider, Outcome & { what: Hookup['what'] }>();
  private closed = false;
  private readonly copies: Copies | null;
  private readonly isMakers: (tool: Tool, path: string) => Promise<boolean>;
  /** Programs whose maker Windows does not confirm. */
  private readonly strange = new Map<Provider, string>();
  /** One walk through the drives for all who wait for it. */
  private walking: { stop: AbortController; over: Promise<boolean>; hears: Set<(tool: Tool, path: string) => void> } | null = null;

  get proxy(): string { return this.store.kept<string>(PROXY) ?? ''; }
  setProxy(words: string): void {
    const address = words.trim() ? proxyOf(words) : '';
    if (address === null) throw new Problem('bad-proxy', 'An address and a port are needed, such as 127.0.0.1:2081.');
    this.store.keep(PROXY, address);
    useProxy(address || null);
  }

  constructor(
    private readonly adapters: Partial<Record<Provider, Adapter>>,
    private readonly store: Kept,
    /** The window hears every step; the last one brings the state of the account. */
    private readonly tell: (provider: Provider, doing: Hookup | null, probe: Probe | null) => void,
    /** Without it nothing is loaded, and no drive is searched by itself. */
    private readonly mine: Own | null = null,
  ) {
    this.isMakers = mine?.isMakers ?? madeBy;
    this.copies = mine && new Copies(mine.folder, mine.get, this.isMakers);
    useProxy(this.proxy || null);
    for (const [provider, adapter] of Object.entries(adapters) as [Provider, Adapter][]) {
      const { program } = adapter;
      if (!program) continue;
      program.chosen = store.kept<string | null>(chosenKey(provider)) ?? null;
      program.copy = this.copies?.find(program.tool) ?? null;
      program.searched = store.kept<string[]>(foundKey(provider)) ?? [];
    }
  }

  private adapter(provider: Provider): Adapter {
    const adapter = this.adapters[provider];
    if (!adapter) throw new Problem('no-tool', 'This tool is not available.');
    return adapter;
  }

  async probe(provider: Provider, anew = false): Promise<Probe> {
    const adapter = this.adapter(provider);
    if (anew) adapter.program?.forget();
    const probe = await adapter.probe();
    if (this.closed) return probe;
    // that nobody could be asked does not mean that the account is gone
    if (probe.unchecked) probe.signedIn = this.store.kept<boolean>(knownKey(provider)) ?? false;
    else if (probe.installed && !probe.problem) this.store.keep(knownKey(provider), probe.signedIn);
    if (!probe.installed && adapter.program) {
      if (this.strange.has(provider)) probe.strange = this.strange.get(provider)!;
      const looked = this.store.kept<boolean>(lookedKey(provider));
      if (looked) probe.searched = true;
      // by itself only once; the button does it again
      else if (looked === undefined && probe.missing !== 'unfit' && this.copies && !this.running.has(provider)) void this.search(provider).catch(() => {});
    }
    if ((probe.unchecked ?? probe.offline)?.fault.match(/network|proxy|time/) && (!probe.through || probe.through === 'unfit') && (await nekoray())) probe.vpn = 'nekoray';
    if (!probe.installed && adapter.program && hasWinget()) probe.installer = `winget ${installOf(adapter.program.tool).join(' ')}`;
    return probe;
  }

  private say(provider: Provider, doing: Hookup | null, probe: Probe | null = null): void {
    if (doing) this.doings[provider] = doing; else delete this.doings[provider];
    this.tell(provider, doing, probe);
  }

  private begin(provider: Provider, what: Hookup['what'], own: boolean, work: (stop: AbortSignal, step: (step: Hookup['step']) => void) => Promise<Outcome>): Promise<Probe> {
    const stop = new AbortController();
    const step = (one: Hookup['step']): void => this.say(provider, { what, step: one, words: '', fault: null });
    const over = (async () => {
      let doing: Hookup | null = null;
      try {
        const outcome = await work(stop.signal, step);
        this.last.set(provider, { ...outcome, what });
        // whoever pressed "cancel" knows it
        if (outcome.step === 'failed' || outcome.step === 'late') doing = { what, step: outcome.step, words: outcome.words, fault: outcome.fault };
        return await this.probe(provider);
      } catch (error) {
        const words = cleaned((error as Error).message);
        doing = { what, step: 'failed', words, fault: faultIn(words) };
        this.last.set(provider, { step: 'failed', words, fault: doing.fault, code: null, what });
        return await this.probe(provider);
      } finally {
        this.running.delete(provider);
        if (!this.closed) this.say(provider, doing, null);
      }
    })();
    this.running.set(provider, { own, what, stop, over });
    return over.then((probe) => { if (!this.closed) this.tell(provider, this.doings[provider] ?? null, probe); return probe; });
  }

  /** One sign-in at a time. The tool's own window takes the place of a hidden one; anything else joins what runs. */
  async connect(provider: Provider, own = false): Promise<Probe> {
    const adapter = this.adapter(provider);
    const now = this.running.get(provider);
    if (now) {
      if (now.what !== 'login' || now.own || !own) return now.over;
      now.stop.abort();
      await now.over;
      const other = this.running.get(provider);
      if (other) return other.over;
    }
    return this.begin(provider, 'login', own, (signal, step) => adapter.connect({ own, signal, step: (one) => { if (one !== 'done') step(one); } }));
  }

  /** Whatever the user asks for goes before a look through the drives. */
  private async first(provider: Provider): Promise<Running | undefined> {
    const now = this.running.get(provider);
    if (now?.what !== 'search') return now;
    now.stop.abort();
    await now.over;
    return this.running.get(provider);
  }

  /** Looks through the drives, together with whoever else is missing. The first good find is used at once. */
  search(provider: Provider): Promise<Probe> {
    const now = this.running.get(provider);
    if (now) return now.over;
    const program = this.adapter(provider).program;
    if (!program) throw new Problem('no-tool', 'This tool is not available.');
    this.strange.delete(provider);
    return this.begin(provider, 'search', false, async (signal, step) => {
      step('searching');
      const aside: string[] = [];
      let good: string | null = null, line: Promise<void> = Promise.resolve(), stop = (): void => {};
      const done = new Promise<void>((end) => { stop = end; });
      // Windows must confirm the maker before anything is started; a script has no signature, so it is only shown
      const look = async (path: string): Promise<void> => {
        if (good || signal.aborted) return;
        if (!(await this.isMakers(program.tool, path))) { if (!this.strange.has(provider)) this.strange.set(provider, path); return; }
        if ((await program.try(path, 'searched')).how === 'fine') { good = path; stop(); }
      };
      const hear = (tool: Tool, path: string): void => { if (tool === program.tool) { if (isAside(path)) aside.push(path); else line = line.then(() => look(path)).catch(() => {}); } };
      const walk = this.walk(hear);
      const cancelled = new Promise<void>((end) => signal.addEventListener('abort', () => end()));
      const whole = await Promise.race([walk.over, done.then(() => true), cancelled.then(() => false)]);
      walk.hears.delete(hear);
      if (!walk.hears.size) walk.stop.abort();
      if (signal.aborted) { this.store.keep(lookedKey(provider), false); return { step: 'cancelled', words: '', fault: null, code: null }; }
      await line;
      for (const path of aside) { if (good) break; await look(path).catch(() => {}); }
      this.store.keep(lookedKey(provider), true);
      if (good) { program.searched = [good]; this.store.keep(foundKey(provider), [good]); this.strange.delete(provider); }
      program.forget();
      return good || whole ? { step: 'done', words: '', fault: null, code: null } : { step: 'late', words: '', fault: null, code: null };
    });
  }
  private walk(hear: (tool: Tool, path: string) => void): NonNullable<Accounts['walking']> {
    if (this.walking && !this.walking.stop.signal.aborted) { this.walking.hears.add(hear); return this.walking; }
    const hears = new Set([hear]), stop = new AbortController();
    const seen: [Tool, string][] = [];
    const add = hears.add.bind(hears);
    // who comes later hears of what was found before
    hears.add = (one) => { for (const [tool, path] of seen) one(tool, path); return add(one); };
    const over = (this.mine?.drives ? Promise.resolve(this.mine.drives) : fixedDrives()).then((drives) => walk(drives, (tool, path) => { seen.push([tool, path]); for (const one of hears) one(tool, path); }, stop.signal)).finally(() => { if (this.walking === mine) this.walking = null; });
    const mine = { stop, over, hears };
    this.walking = mine;
    return mine;
  }
  trust(provider: Provider): Promise<Probe> {
    const path = this.strange.get(provider);
    if (!path) throw new Problem('no-tool', 'Nothing was found.');
    return this.choose(provider, path);
  }

  private get own(): Copies { if (!this.copies) throw new Problem('no-offer', 'Nothing is loaded here.'); return this.copies; }
  private tool(provider: Provider): Program {
    const { program } = this.adapter(provider);
    if (!program) throw new Problem('no-tool', 'This tool is not available.');
    return program;
  }
  /** What a copy of our own would be, before anything is loaded. */
  async offer(provider: Provider): Promise<CopyOffer> {
    const { tool } = this.tool(provider);
    try {
      const offer = await offerOf(tool, isArm(), this.own.get);
      return { version: offer.version, bytes: await sizeOf(tool, offer, this.own.get), from: new URL(offer.url).hostname };
    } catch (error) { throw new Problem('no-offer', cleaned((error as Error).message)); }
  }
  async copy(provider: Provider): Promise<Probe> {
    const program = this.tool(provider), copies = this.own;
    const now = await this.first(provider);
    if (now) return now.over;
    return this.begin(provider, 'copy', false, async (signal, step) => {
      const say = (percent: number | null): void => this.say(provider, { what: 'copy', step: 'loading', words: '', fault: null, percent });
      say(null);
      try { await copies.load(program.tool, isArm(), signal, (part) => { if (part === 100) step('checking'); else say(part); }); }
      catch (error) { if (signal.aborted) return { step: 'cancelled', words: '', fault: null, code: null }; throw error; }
      program.copy = copies.find(program.tool);
      // whoever asks for a copy wants it used
      program.chosen = null;
      this.store.keep(chosenKey(provider), null);
      program.forget();
      return (await program.find())?.kind === 'copy' ? { step: 'done', words: '', fault: null, code: null } : { step: 'failed', words: '', fault: null, code: null };
    });
  }
  async dropCopy(provider: Provider): Promise<Probe> {
    const program = this.tool(provider);
    program.copy = null;
    program.forget();
    this.own.clean(program.tool, null);
    return this.probe(provider, true);
  }

  async cancel(provider: Provider): Promise<void> {
    const now = this.running.get(provider);
    if (!now) { this.say(provider, null); return; }
    now.stop.abort();
    await now.over;
  }

  /** The maker's own way, in a window where the user sees and answers everything. */
  async install(provider: Provider): Promise<Probe> {
    const program = this.adapter(provider).program;
    if (!program || !hasWinget()) throw new Problem('no-winget', 'WinGet is not on this computer.');
    const now = await this.first(provider);
    if (now) return now.over;
    return this.begin(provider, 'install', true, async (signal, step) => {
      step('window');
      const { env } = await program.way();
      const window = runInWindow('Install', alias(), installOf(program.tool), env, { free: true });
      if ((await until(window, signal, null)) === 'cancelled') return { step: 'cancelled', words: '', fault: null, code: null };
      step('checking');
      const code = await window.ended;
      program.forget();
      return (await program.find()) ? { step: 'done', words: '', fault: null, code } : { step: 'failed', words: '', fault: null, code };
    });
  }

  /** Counts only when it answers like this tool. */
  async choose(provider: Provider, path: string): Promise<Probe> {
    const program = this.adapter(provider).program;
    if (!program) throw new Problem('no-tool', 'This tool is not available.');
    await this.first(provider);
    const trial = await program.try(path, 'chosen');
    if (trial.how === 'broken' || trial.how === 'no-node') {
      const maker = this.mine?.isMakers ? null : await signerOf(path);
      throw new Problem('wrong-program', `This file does not answer like this tool.${maker ? ` It is signed by ${maker}.` : ''}`, { file: basename(path), maker: maker ?? '', wanted: WANTED[program.tool] });
    }
    if (trial.how !== 'fine') throw new Problem('old-program', 'This program cannot do what the office needs.');
    return this.point(provider, path);
  }
  forget(provider: Provider): Promise<Probe> { return this.point(provider, null); }
  private point(provider: Provider, path: string | null): Promise<Probe> {
    const program = this.adapter(provider).program;
    if (program) program.chosen = path;
    this.store.keep(chosenKey(provider), path);
    return this.probe(provider, true);
  }

  async close(): Promise<void> {
    this.closed = true;
    const all = [...this.running.values()];
    for (const one of all) one.stop.abort();
    await Promise.all(all.map((one) => one.over.catch(() => {})));
  }

  /** Only what helps to find a fault. It goes nowhere by itself. */
  async report(app: string): Promise<string> {
    const parts = [`Bot Office ${app}`, `Windows ${release()} ${process.arch}`];
    for (const [provider, adapter] of Object.entries(this.adapters) as [Provider, Adapter][]) {
      const { program } = adapter;
      if (!program) continue;
      const probe = await this.probe(provider, true);
      const found = await program.find();
      const way = await program.way();
      const { places = [] } = program.search ?? {};
      parts.push('', `== ${provider}`,
        `used: ${found ? `${found.path} (${found.kind}, ${found.version})` : `none (${probe.missing ?? '?'})`}`,
        `state: ${!probe.installed ? 'not installed' : probe.unchecked ? `could not be checked (${probe.unchecked.fault})` : probe.signedIn ? 'signed in' : 'not signed in'}`,
        `exit codes: ${Object.entries(program.codes).map(([what, code]) => `${what} ${code}`).join(', ') || 'none'}`,
        `proxy: ${way.proxy ? `yes, ${way.through === 'field' ? 'written into the app' : way.through === 'own' ? 'from a variable' : way.through === 'unfit' ? 'from Windows, but this tool cannot use its kind' : 'from Windows'}, ${placeOf(way.proxy)}` : 'no'}`);
      const words = probe.unchecked?.words || probe.offline?.words || probe.problem;
      if (words) parts.push(`it said: ${cleaned(words).replaceAll('\n', ' / ')}`);
      const last = this.last.get(provider);
      if (last) parts.push(`last ${last.what}: ${last.step}${last.code === null ? '' : `, exit code ${last.code}`}${last.fault ? `, ${last.fault}` : ''}${last.words ? `, it said: ${cleaned(last.words).replaceAll('\n', ' / ')}` : ''}`);
      for (const { path, kind, version, how } of program.trials) parts.push(`tried: ${path} (${kind}) ${version ?? 'no version'}, ${how === 'fine' ? 'works' : how === 'unfit' ? 'cannot do what the office needs' : how === 'no-node' ? 'needs Node' : 'does not answer'}`);
      for (const { kind, where, found: there } of places) parts.push(`looked: [${kind}] ${where}: ${there.length ? `${there.length} found` : 'nothing'}`);
    }
    return withoutName(parts.join('\r\n')).replace(/[^\s"'<>:=(]+@(?!\*|openai[\\/]|anthropic-ai[\\/])[^\s"'<>)\\/]+\.[a-z]{2,}/gi, '…').replace(/\bhttps?:\/\/\S+/gi, '…');
  }
}

/** Host and port only when it is this computer; a name or password in it never. */
function placeOf(proxy: string): string {
  try {
    const { protocol, hostname, port } = new URL(/^[a-z\d]+:\/\//i.test(proxy) ? proxy : `http://${proxy}`);
    const kind = protocol.replace(':', '');
    return /^(?:localhost|127\.[\d.]+|\[::1\])$/i.test(hostname) ? `${kind} ${hostname}:${port || '(usual port)'}` : `${kind}, on another computer`;
  } catch { return 'not readable'; }
}
