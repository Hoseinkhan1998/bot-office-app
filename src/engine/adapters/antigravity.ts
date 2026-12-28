import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, normalize } from 'node:path';
import type { Identity, ModelInfo, Probe, Quota, Step } from '../../shared/engine-types';
import { signIn, type Outcome, type Watch } from '../login';
import { RpcProcess } from '../process';
import { faultIn } from '../words';
import type { Ask } from '../rules';
import { askVersion, describe, forkBy, limits, LIST, list, reasonOf, record, remember, runUpdater, Speech, text, told, unknown, updaterOf, version } from './common';
import { Program, type Status } from './program';
import { AgentError, type Adapter, type AgentEvent, type EndReason, type OpenOptions, type Session } from './types';

/** Where the maker's own installer looks for the newest version. */
const RELEASES = 'https://antigravity-cli-auto-updater-974169037036.us-central1.run.app/manifests';

export class AntigravityAdapter implements Adapter {
  readonly provider = 'antigravity';
  readonly keepsToken = true;

  /**
   * `home` is a settings folder of our own. With the user's folder every agent inherits the user's skills, plugins, servers and
   * looser permission settings, and `--include-default-customizations=false` does not change that. The sign-in is kept by the tool
   * elsewhere, so it still works and we never touch it.
   */
  /** As the tool says itself when it starts. */
  private images = false;
  private forks = false;

  constructor(private readonly home: string) {}

  // it says only a number as its version, so its help has to show that this is the right program
  readonly program = new Program('antigravity', (out) => (/^\d+\.\d+\.\d+/.test(out.trim()) ? version(out) : null), async (run) => {
    const { out } = await run(['--help']);
    const has = (word: string): boolean => new RegExp(`^\\s+${word}\\s`, 'm').test(out);
    // without `acp` there is nobody to talk to, and nobody who asks before a command
    return /\bagy\b/.test(out) && has('acp') ? { login: has('login'), usage: has('usage') } : null;
  });

  private async start(folder: string, onRequest: ConstructorParameters<typeof RpcProcess>[3], onNote: ConstructorParameters<typeof RpcProcess>[4], onCrash: (message: string) => void): Promise<RpcProcess> {
    const own = join(this.home, 'antigravity-cli');
    mkdirSync(own, { recursive: true });
    writeFileSync(join(own, 'settings.json'), JSON.stringify({ toolPermission: 'request-review', agentMode: '', allowNonWorkspaceAccess: false }));
    const line = await this.program.line(['acp', '--gemini-dir', this.home]);
    const rpc = new RpcProcess(line.exe, line.args, folder, onRequest, onNote, onCrash, line.env);
    try {
      const hello = await rpc.call<Record<string, unknown>>('initialize', { protocolVersion: 1, clientCapabilities: {} }, 30_000);
      this.images = record(record(hello['agentCapabilities'])['promptCapabilities'])['image'] === true;
      this.forks = Boolean(record(record(hello['agentCapabilities'])['sessionCapabilities'])['fork']);
      return rpc;
    } catch (error) {
      await rpc.close();
      throw error;
    }
  }

  async probe(): Promise<Probe> {
    const probe: Probe = { provider: 'antigravity', installed: false, version: null, signedIn: false, quota: [], problem: null };
    try {
      if (!(await describe(this.program, probe))) return probe;
      told(probe, await this.status());
      if (!(await this.program.able()).usage) probe.without = ['quota'];
      else if (probe.signedIn) {
        // it takes no folder of settings, and with the user's own it would start their personal servers. The sign-in is kept by Windows, not there.
        mkdirSync(this.home, { recursive: true });
        probe.quota = quotaOf((await this.program.run(['usage'], undefined, { USERPROFILE: this.home, HOME: this.home })).out);
      }
    } catch (error) {
      limits(probe, error as Error);
    }
    return probe;
  }

  /** It asks Google, and ends with 1 for "not signed in" as well as for "could not ask". */
  private async status(): Promise<Status> {
    if (!(await this.program.able()).login) return this.asked();
    const { code, out, late } = await this.program.run(['login', '--status']);
    if (code === 0) return { state: 'in', fault: null, words: '' };
    return agyStatus(out, late);
  }

  /** Older ones have no command for it: a new session answers only when somebody is signed in. */
  private async asked(): Promise<Status> {
    const folder = join(this.home, 'empty');
    mkdirSync(folder, { recursive: true });
    try {
      const rpc = await this.start(folder, async (method) => { throw new Error(`${method} is not supported`); }, () => {}, () => {});
      try {
        const { configOptions } = await rpc.call<{ configOptions: unknown }>('session/new', { cwd: folder, mcpServers: [] }, 60_000);
        // without its models it could not reach its service
        return option(configOptions, 'model').current ? { state: 'in', fault: null, words: '' } : unknown('', false);
      } finally { await rpc.close(); }
    } catch (error) {
      const said = (error as Error).message;
      return !faultIn(said) && /auth|sign|log ?in|credential/i.test(said) ? { state: 'out', fault: null, words: '' } : unknown(said, false);
    }
  }

  readonly models = remember(600_000, async () => {
    const folder = join(this.home, 'empty');
    mkdirSync(folder, { recursive: true });
    const rpc = await this.start(folder, async (method) => { throw new Error(`${method} is not supported`); }, () => {}, () => {});
    try {
      const { configOptions } = await rpc.call<{ configOptions: unknown }>('session/new', { cwd: folder, mcpServers: [] }, 60_000);
      const model = option(configOptions, 'model');
      const found: ModelInfo[] = [];
      let sessionOptions: unknown = configOptions;
      const { sessionId } = await rpc.call<{ sessionId: string }>('session/new', { cwd: folder, mcpServers: [] }, 60_000);
      for (const value of model.values) {
        // the efforts on offer depend on the model, so each one is selected once to ask
        sessionOptions = (await rpc.call<{ configOptions: unknown }>('session/set_config_option', { sessionId, configId: 'model', value: value.id }, 20_000)).configOptions;
        const effort = option(sessionOptions, 'thought_level');
        found.push({ id: value.id, name: value.name, efforts: effort.values.map((level) => level.id), defaultEffort: effort.current, isDefault: value.id === model.current, images: this.images });
      }
      return found;
    } finally {
      await rpc.close();
    }
  });

  async connect(watch: Watch): Promise<Outcome> {
    return signIn(this.program, 'Antigravity', (await this.program.able()).login ? ['login'] : null, () => this.status(), watch);
  }

  async identity(): Promise<Identity> {
    if (!(await this.program.able()).login) return { address: null, plan: null };
    return { address: /Signed in as (\S+@\S+)/.exec((await this.program.run(['login', '--status'])).out)?.[1] ?? null, plan: null };
  }

  newest(): Promise<string | null> {
    return askVersion(`${RELEASES}/windows_${process.arch === 'arm64' ? 'arm64' : 'amd64'}.json`, (release) => release['version']);
  }

  // what WinGet put there belongs to WinGet, which would not know of a file that changed by itself
  async updater(): Promise<{ command: string; byHand: boolean } | null> {
    await this.program.find();
    return updaterOf(this.program.owner, 'antigravity', { command: 'agy update', byHand: false });
  }

  async update(): Promise<void> {
    await runUpdater(await this.program.line(['update'], true));
    this.program.forget();
    this.models.forget();
  }

  async open(options: OpenOptions): Promise<Session> {
    const emit = options.onEvent;
    let ready = false;
    const reader = new AgyReader(emit, options.folder);
    let commands: string[] | null = null;

    const onRequest = async (method: string, params: Record<string, unknown>): Promise<unknown> => {
      if (method !== 'session/request_permission') throw new Error(`${method} is not supported`);
      const call = record(params['toolCall']);
      const input = record(call['rawInput'] ?? call['args']);
      const ask = askOf(call, options.folder);
      const office = text(call['name']) === 'call_mcp_tool' && text(input['ServerName']) === 'office';
      const allowed = office || ((options.hands || ask.kind === 'read' || ask.kind === 'web') && (await options.onAsk(ask)) === true);
      const wanted = allowed ? 'allow_once' : 'reject_once';
      const choice = list(params['options']).find((item) => item['kind'] === wanted);
      return { outcome: choice ? { outcome: 'selected', optionId: choice['optionId'] } : { outcome: 'cancelled' } };
    };

    const onNote = (method: string, params: Record<string, unknown>): void => {
      const update = record(params['update']);
      const kind = update['sessionUpdate'];
      if (method !== 'session/update') return;
      if (kind === 'available_commands_update') commands = list(update['availableCommands']).map((command) => text(command['name']));
      // loading an old conversation replays it; only new events count
      if (!ready) return;
      reader.read(update);
    };

    let busy = false;
    const end = (reason: EndReason, why = ''): void => {
      if (!busy) return;
      busy = false;
      const answer = reader.answer(reason === 'completed');
      if (answer) emit({ type: 'message', text: answer });
      emit({ type: 'ended', reason, message: why, resetsAt: null });
    };

    const rpc = await this.start(options.folder, onRequest, onNote, (why) => end('crashed', why));
    try {
      const params = {
        cwd: options.folder,
        mcpServers: [{ type: 'http', name: 'office', url: options.office.url, headers: [{ name: 'Authorization', value: `Bearer ${options.office.token}` }] }],
        _meta: { antigravity: { systemPrompt: { append: options.instructions } } },
      };
      // it copies a session as it is and knows no point inside it
      const forked = options.fork && forkBy(options.fork, { point: false, whole: this.forks });
      const opened = options.fork
        ? await rpc.call<Record<string, unknown>>('session/fork', { ...params, sessionId: options.fork.id }, 90_000)
        : options.resume
        ? await rpc.call<Record<string, unknown>>('session/load', { ...params, sessionId: options.resume }, 90_000)
        : await rpc.call<Record<string, unknown>>('session/new', params, 90_000);
      const sessionId = options.resume ?? text(opened['sessionId']);
      const set = async (configId: string, value: string | null): Promise<void> => {
        if (!value) return;
        const answer = await rpc.call<{ configOptions: unknown }>('session/set_config_option', { sessionId, configId, value }, 20_000);
        config = answer.configOptions ?? config;
        if (option(config, configId).current !== value) throw new AgentError('failed', `Antigravity did not accept ${configId} "${value}".`);
      };
      let config: unknown = opened['configOptions'];
      // signed in, but without its list of models: it could not reach its service, and would only answer with an error
      if (!record(list(config).find((item) => item['id'] === 'model'))['id']) throw new AgentError('network', 'Antigravity could not load its models.');
      await set('model', options.model);
      await set('thought_level', options.effort);
      await set('mode', 'default');
      for (let i = 0; i < 30 && !commands; i++) await new Promise((done) => setTimeout(done, 100));
      const personal = this.personalNames();
      const leaked = (commands ?? []).filter((name) => personal.has(name));
      if (!commands || leaked.length) throw new AgentError('failed', `Antigravity could not be started without personal skills (${leaked.join(', ') || 'no list'}).`);
      emit({ type: 'settings', model: option(config, 'model').current ?? '', effort: option(config, 'thought_level').current });
      ready = true;
      return {
        id: sessionId,
        ...(forked && { forked }),
        tools: ['read, edit and run commands in the project', 'web search', 'office tools', ...(commands as string[]).map((name) => `built-in: /${name}`)],
        send: (input, images = []) => {
          busy = true;
          reader.message = '';
          rpc.call<Record<string, unknown>>('session/prompt', { sessionId, prompt: [{ type: 'text', text: input }, ...images.map((image) => ({ type: 'image', mimeType: image.mime, data: image.data }))] }).then((result) => {
            const usage = record(result['usage']);
            if (busy) emit({ type: 'usage', input: Number(usage['inputTokens'] ?? 0) + Number(usage['cachedReadTokens'] ?? 0), cached: Number(usage['cachedReadTokens'] ?? 0), output: Number(usage['outputTokens'] ?? 0), total: Number(usage['totalTokens'] ?? 0) });
            const why = text(result['stopReason']);
            // it writes its own errors as an answer: a warning sign and no work done
            const broken = why === 'end_turn' && !usage['totalTokens'] ? /^\s*⚠\s*([\s\S]+)/.exec(reader.message)?.[1]?.trim() : undefined;
            if (broken) { reader.message = ''; return end(reasonOf(broken), broken); }
            end(why === 'end_turn' ? 'completed' : why === 'cancelled' ? 'stopped' : 'failed', why === 'end_turn' ? '' : why);
          }, (error: Error) => end(reasonOf(error.message), error.message));
        },
        stop: async () => rpc.note('session/cancel', { sessionId }),
        close: () => { busy = false; return rpc.close(); },
      };
    } catch (error) {
      await rpc.close();
      if (error instanceof AgentError) throw error;
      throw new AgentError(reasonOf((error as Error).message), (error as Error).message);
    }
  }

  /** Names of the user's own skills that do not also ship with the tool. */
  private personalNames(): Set<string> {
    const user = homedir();
    const folders = (path: string): string[] => (existsSync(path) ? readdirSync(path, { withFileTypes: true }).filter((entry) => !entry.isFile()).map((entry) => entry.name) : []);
    const names = new Set(['.agents/skills', '.gemini/skills', '.gemini/antigravity-cli/skills', '.gemini/config/skills'].flatMap((path) => folders(join(user, path))));
    for (const name of folders(join(this.home, 'antigravity-cli', 'builtin', 'skills'))) names.delete(name);
    return names;
  }
}

/** Turns its updates into our events. Apart from the process so that recorded updates can test it. */
export class AgyReader {
  /** What was written since the last step. */
  message = '';
  private readonly speech: Speech;
  private readonly started = new Set<string>();
  constructor(private readonly emit: (event: AgentEvent) => void, private readonly folder: string) { this.speech = new Speech(emit); }

  answer(finished: boolean): string {
    this.speech.said(this.message.trim());
    this.message = '';
    return this.speech.answer(finished);
  }

  read(update: Record<string, unknown>): void {
    const kind = update['sessionUpdate'];
    const said = text(record(update['content'])['text']);
    if (kind === 'agent_message_chunk') {
      this.message += said;
      this.emit({ type: 'delta', text: said });
    } else if (kind === 'agent_thought_chunk') this.emit({ type: 'thinking', text: said });
    else if (kind === 'tool_call' || kind === 'tool_call_update') {
      const id = text(update['toolCallId']);
      const status = text(update['status']);
      const finished = status === 'completed' || status === 'failed';
      const first = !this.started.has(id);
      if (!finished && !first) return;
      this.started.add(id);
      const name = text(update['name']);
      const input = record(update['rawInput'] ?? update['args']);
      if (first) {
        this.speech.said(this.message.trim());
        this.message = '';
        this.speech.works(name === 'update_steps' ? LIST : text(input['ToolName']));
      }
      // its own list of steps is the list
      if (name === 'update_steps') {
        const steps = list(input['steps']).map((one): Step => ({ text: text(one['title']), state: one['status'] === 'done' ? 'done' : one['status'] === 'in_progress' ? 'now' : 'open' }));
        if (first && steps.length) this.emit({ type: 'steps', steps });
        return;
      }
      const ask = askOf(update, this.folder);
      const code = record(update['rawOutput'])['exit_code'];
      const act = text(update['kind']);
      this.emit({
        type: 'tool', phase: finished ? 'end' : 'start', id,
        kind: name === 'call_mcp_tool' ? (input['ServerName'] === 'office' ? 'office' : 'other')
          : act === 'execute' ? 'command' : act === 'edit' || act === 'delete' || act === 'move' ? 'edit' : act === 'read' ? 'read' : act === 'search' || act === 'fetch' ? 'web' : 'other',
        title: name === 'call_mcp_tool' ? text(input['ToolName']) : ask.what || name,
        paths: ask.paths, exitCode: typeof code === 'number' ? code : null,
        ran: status === 'completed',
      });
    }
  }
}

export function agyStatus(out: string, late: boolean): Status {
  // Google answered and does not know this sign-in any more: that is a real "no"
  if (/invalid_grant|revoked|expired/i.test(out)) return { state: 'out', fault: null, words: '' };
  return late || /could not verify|\b(?:Post|Get) "/i.test(out) || faultIn(out) ? unknown(out, late) : { state: 'out', fault: null, words: '' };
}

function option(options: unknown, id: string): { current: string | null; values: { id: string; name: string }[] } {
  const found = list(options).find((item) => item['id'] === id) ?? {};
  return { current: text(found['currentValue']) || null, values: list(found['options']).map((item) => ({ id: text(item['value']), name: text(item['name']) })) };
}

/** `/D:/folder/file` is how some updates write a Windows path. */
const plain = (path: string): string => {
  const clean = path.replace(/^file:\/\/\//, '').replace(/^\/(?=[a-z]:)/i, '');
  return clean && normalize(clean);
};

function askOf(call: Record<string, unknown>, folder: string): Ask {
  const input = record(call['rawInput'] ?? call['args']);
  const kind = text(call['kind']);
  if (kind === 'execute') return { kind: 'command', what: text(input['CommandLine']) || text(call['title']), paths: [], folder: plain(text(input['Cwd'])) || folder, unsandboxed: false };
  const paths = [...new Set([...list(call['locations']).map((place) => plain(text(place['path']))), plain(text(input['Path']))].filter(Boolean))];
  const editing = kind === 'edit' || kind === 'delete' || kind === 'move';
  if (kind === 'fetch' || kind === 'search') return { kind: 'web', what: text(call['title']), paths: [], folder, unsandboxed: false };
  return { kind: editing ? 'edit' : kind === 'read' ? 'read' : 'other', what: paths.join('\n') || text(call['title']), paths, folder, unsandboxed: false };
}

function quotaOf(out: string): Quota[] {
  return out.split('\n').map((line) => line.split('\t')).flatMap(([group, name, left, resets]) => {
    const percent = /(\d+)%/.exec(left ?? '');
    return group && name && percent ? [{ name: `${group}: ${name.replace(/ Remaining$/, '')}`, usedPercent: 100 - Number(percent[1]), resetsAt: Date.parse(resets ?? '') || null }] : [];
  });
}
