import type { Outcome } from '../login';
import { randomUUID } from 'node:crypto';
import type { Attachment, Identity, ModelInfo, Probe } from '../../shared/engine-types';
import { withoutWish } from '../naming';
import { forkBy } from './common';
import { prepare } from './prepare';
import { AgentError, type Adapter, type EndReason, type OpenOptions, type Session } from './types';

/** What a script can do. Office tools go through the real local server, with the real token. */
export interface FakeAgent {
  /** The message that started this turn. */
  text: string;
  instructions: string;
  /** The office asked for a name of the chat along with it. */
  nameless: boolean;
  /** Cannot reach its service and tries again by itself. */
  offline(why: string): void;
  images: Attachment[];
  /** Messages of this conversation so far, also from before a restart. */
  history: string[];
  tool(name: string, args?: object): Promise<{ ok: boolean; text: string; data: Record<string, unknown>; picture: string | null }>;
  tools(): Promise<string[]>;
  /** Asks like a real tool; resolves true when it was allowed and "ran". */
  command(what: string, options?: { exitCode?: number; folder?: string; unsandboxed?: boolean; sandboxed?: boolean; why?: string }): Promise<boolean>;
  edit(path: string, write: () => void): Promise<boolean>;
  /** Reads a file with the tool's own reading tool, which nobody has to allow. */
  read(path: string, during?: () => void): void;
  /** Asks whether it may read there, as tools do for places outside their folder. */
  look(path: string): Promise<boolean>;
  /** A thought in words, as tools send it. */
  think(text: string): void;
  /** Said on the way, before going on. */
  remark(text: string): void;
  /** Shows or changes the list of steps: the first `done` are ticked and the next one is under way. */
  steps(texts: string[], done: number): Promise<void>;
  say(text: string): void;
  /** An answer that is written piece by piece. */
  write(pieces: string[]): void;
  end(reason: EndReason, message?: string, resetsAt?: number): void;
  /** What was said into this turn after it began. */
  heard: string[];
  /** Resolves when the turn is stopped. */
  stopped: Promise<void>;
}
export type FakeScript = (agent: FakeAgent, who: { model: string; folder: string }) => Promise<void>;

/** Scripted agents for tests and pictures. The engine labels everything they do as simulated. */
export class FakeAdapter implements Adapter {
  readonly provider = 'fake';
  readonly opened: OpenOptions[] = [];
  /** Agents alive now; must be 0 after the engine closes. */
  live = 0;
  /** A tool that ignores a polite stop. */
  deaf = false;
  /** Takes so long, in ms, to make a project ready for its first use. */
  prepares = 0;
  /** A tool that takes no words into a running turn. */
  stubborn = false;
  /** A tool that says how full its session is and can sum it up. */
  remembers = true;
  /** How it can fork a talk. */
  forks = { point: true, whole: true };
  /** A fork that fails late: while it opens, or on the first words said into it. */
  forkDies: 'opening' | 'speaking' | null = null;
  version = '0.0.0';
  /** A version that is out and not here yet. */
  latest: string | null = null;
  account: Identity = { address: null, plan: null };
  private readonly histories = new Map<string, string[]>();

  constructor(private readonly script: FakeScript) {}

  async probe(): Promise<Probe> {
    return { provider: 'fake', installed: true, version: this.version, signedIn: true, quota: [], problem: null };
  }

  async models(): Promise<ModelInfo[]> {
    return ['fake', 'pm', 'dev', 'review', 'help'].map((id) => ({ id, name: `Simulated ${id}`, efforts: ['low', 'high'], defaultEffort: 'low', isDefault: id === 'fake', images: id !== 'dev' }));
  }

  async connect(): Promise<Outcome> { return { step: 'done', words: '', fault: null, code: 0 }; }
  async identity(): Promise<Identity> { return this.account; }
  async newest(): Promise<string | null> { return this.latest; }
  async updater(): Promise<{ command: string; byHand: boolean }> { return { command: 'fake update', byHand: false }; }
  async update(): Promise<void> { this.version = this.latest ?? this.version; }

  async open(options: OpenOptions): Promise<Session> {
    const id = options.resume ?? randomUUID();
    const { fork } = options;
    const forked = fork && forkBy(fork, this.forks);
    const known = fork && this.histories.get(fork.id);
    if (fork && !known) throw new AgentError('failed', 'There is no such session.');
    // the point of a turn is how many messages there were
    const history = known ? known.slice(0, forked === 'point' ? Number(fork.point) : undefined) : this.histories.get(id) ?? [];
    this.histories.set(id, history);
    this.opened.push(options);
    if (this.prepares && options.sandbox === 'project') {
      const { prepares } = this;
      await prepare({ folder: options.folder, quiet: 50, tell: (on) => options.onEvent({ type: 'preparing', on }), signal: options.signal, first: () => new Promise((done) => setTimeout(done, prepares)) });
    }
    this.live++;
    if (fork && this.forkDies === 'opening') {
      await new Promise((done) => setTimeout(done, 50));
      this.live--;
      throw new AgentError('failed', 'No message found with this name.');
    }
    let turn = 0;
    let busy = false;
    let release = (): void => {};
    let calls = 0;
    let heard: string[] = [];
    const emit = options.onEvent;
    const rpc = async (method: string, params: object): Promise<Record<string, unknown>> => {
      const response = await fetch(options.office.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${options.office.token}` },
        body: JSON.stringify({ jsonrpc: '2.0', id: ++calls, method, params }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return ((await response.json()) as { result: Record<string, unknown> }).result;
    };
    const end = (mine: number, reason: EndReason, message = '', resetsAt: number | null = null): void => {
      if (!busy || mine !== turn) return;
      busy = false;
      if (reason === 'completed') emit({ type: 'point', id: String(history.length) });
      emit({ type: 'ended', reason, message, resetsAt });
    };
    emit({ type: 'settings', model: options.model, effort: options.effort });
    return {
      id,
      ...(forked && { forked }),
      tools: ['simulated'],
      send: (sent, images = []) => {
        const text = withoutWish(sent), nameless = text !== sent;
        const mine = ++turn;
        busy = true;
        heard = [];
        history.push(text);
        const act = async (kind: 'command' | 'edit', what: string, paths: string[], exitCode: number | null, folder: string, unsandboxed: boolean, run: () => void, sandboxed = false, why = ''): Promise<boolean> => {
          const tool = { type: 'tool', id: `${mine}-${++calls}`, kind, title: what, paths } as const;
          emit({ ...tool, phase: 'start', exitCode: null, ran: false });
          const allowed = (await options.onAsk({ kind, what, paths, folder, unsandboxed, why })) === true;
          if (!busy || mine !== turn) return false;
          if (allowed) run();
          emit({ ...tool, phase: 'end', exitCode: allowed ? exitCode : null, ran: allowed, ...(sandboxed && { sandboxed }) });
          return allowed;
        };
        const agent: FakeAgent = {
          text, nameless, images, history, instructions: options.instructions,
          tools: async () => ((await rpc('tools/list', {}))['tools'] as { name: string }[]).map((tool) => tool.name),
          tool: async (name, args = {}) => {
            const result = await rpc('tools/call', { name, arguments: args });
            const content = result['content'] as { type: string; text: string; data?: string }[];
            const answer = content[0]!.text;
            let data: Record<string, unknown> = {};
            try { data = JSON.parse(answer) as Record<string, unknown>; } catch { /* plain words */ }
            return { ok: result['isError'] !== true, text: answer, data, picture: content.find((part) => part.type === 'image')?.data ?? null };
          },
          command: (what, { exitCode = 0, folder = options.folder, unsandboxed = false, sandboxed = false, why = '' } = {}) => act('command', what, [], exitCode, folder, unsandboxed, () => {}, sandboxed, why),
          edit: (path, write) => act('edit', path, [path], null, options.folder, false, write),
          read: (path, during) => {
            const tool = { type: 'tool' as const, id: `${mine}-${++calls}`, kind: 'read' as const, title: path, paths: [path], exitCode: null };
            emit({ ...tool, phase: 'start', ran: false });
            during?.();
            emit({ ...tool, phase: 'end', ran: true });
          },
          look: async (path) => (await options.onAsk({ kind: 'read', what: path, paths: [path], folder: options.folder, unsandboxed: false })) === true,
          heard,
          offline: (why) => emit({ type: 'offline', message: why }),
          think: (words) => emit({ type: 'thinking', text: words }),
          remark: (words) => { emit({ type: 'delta', text: words }); emit({ type: 'remark', text: words }); },
          steps: async (texts, done) => { await rpc('tools/call', { name: 'set_steps', arguments: { steps: texts.map((one, i) => ({ text: one, state: i < done ? 'done' : i === done ? 'now' : 'open' })) } }); },
          say: (words) => { emit({ type: 'delta', text: words }); emit({ type: 'message', text: words }); },
          write: (pieces) => { for (const one of pieces) emit({ type: 'delta', text: one }); emit({ type: 'message', text: pieces.join('') }); },
          end: (reason, message, resetsAt) => end(mine, reason, message, resetsAt ?? null),
          stopped: new Promise<void>((done) => { release = done; }),
        };
        emit({ type: 'thinking' });
        if (fork && turn === 1 && this.forkDies === 'speaking') { setTimeout(() => end(mine, 'crashed', 'The tool ended by itself.'), 50); return; }
        this.script(agent, { model: options.model, folder: options.folder }).then(
          () => { emit({ type: 'usage', input: 10, cached: 0, output: 5, total: 15 }); if (this.remembers) emit({ type: 'memory', used: Math.min(180_000, 24_000 * history.length), size: 200_000 }); end(mine, 'completed'); },
          (error: Error) => end(mine, 'failed', error.message),
        );
      },
      ...(!this.stubborn && { steer: async (text: string) => { if (!busy) return false; history.push(text); heard.push(text); return true; } }),
      ...(this.remembers && { compact: async () => { emit({ type: 'memory', used: 9_000, size: 200_000 }); } }),
      stop: async () => { if (!this.deaf) { release(); end(turn, 'stopped'); } },
      close: async () => { if (busy || turn >= 0) { busy = false; turn = -1; release(); this.live--; } },
    };
  }
}
