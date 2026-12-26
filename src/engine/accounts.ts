// The accounts of the tools: finding a program, signing in, installing, and a report for when something does not work.
import { lstatSync } from 'node:fs';
import { release } from 'node:os';
import { join } from 'node:path';
import type { Hookup, Probe, Provider } from '../shared/engine-types';
import { Problem } from '../shared/problem';
import type { Adapter } from './adapters/types';
import { WINGET, type Tool } from './adapters/find';
import { until, type Outcome } from './login';
import { runInWindow } from './process';
import { cleaned, faultIn, withoutName } from './words';

interface Kept { kept<T>(key: string): T | undefined; keep(key: string, value: unknown): void }
interface Running { own: boolean; what: Hookup['what']; stop: AbortController; over: Promise<Probe> }

const chosenKey = (provider: Provider): string => `program:${provider}`;
const knownKey = (provider: Provider): string => `signed-in:${provider}`;
const alias = (): string => join(process.env['LOCALAPPDATA'] ?? '', 'Microsoft', 'WindowsApps', 'winget.exe');
/** It is no usual file but a door to a Store app, which not every way of looking can see. */
const hasWinget = (): boolean => { try { return Boolean(lstatSync(alias())); } catch { return false; } };
const installOf = (tool: Tool): string[] => ['install', '--id', WINGET[tool], '--exact'];

export class Accounts {
  readonly doings: Partial<Record<Provider, Hookup>> = {};
  private readonly running = new Map<Provider, Running>();
  private readonly last = new Map<Provider, Outcome & { what: Hookup['what'] }>();
  private closed = false;

  constructor(
    private readonly adapters: Partial<Record<Provider, Adapter>>,
    private readonly store: Kept,
    /** The window hears every step; the last one brings the state of the account. */
    private readonly tell: (provider: Provider, doing: Hookup | null, probe: Probe | null) => void,
  ) {
    for (const [provider, adapter] of Object.entries(adapters) as [Provider, Adapter][]) if (adapter.program) adapter.program.chosen = store.kept<string | null>(chosenKey(provider)) ?? null;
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
    const now = this.running.get(provider);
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
    const trial = await program.try(path, 'chosen');
    if (trial.how === 'broken') throw new Problem('wrong-program', 'This file does not answer like this tool.');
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
        `proxy: ${way.proxy ? `yes, ${way.through === 'own' ? 'from a variable' : way.through === 'unfit' ? 'from Windows, but this tool cannot use its kind' : 'from Windows'}, ${placeOf(way.proxy)}` : 'no'}`);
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
