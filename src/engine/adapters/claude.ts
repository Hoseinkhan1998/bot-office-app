import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import type { Attachment, Identity, ModelInfo, Probe, Quota } from '../../shared/engine-types';
import { signIn, type Outcome, type Watch } from '../login';
import { LineProcess } from '../process';
import type { Ask } from '../rules';
import { askVersion, describe, forkBy, limits, list, reasonOf, record, remember, runUpdater, Speech, text, told, unknown, updaterOf, version } from './common';
import { Program, type Status } from './program';
import { AgentError, type Adapter, type AgentEvent, type EndReason, type OpenOptions, type Session } from './types';

const LOOK = ['Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch'];
/** How long after a result the answer to something said into the turn may take to begin. */
const LATE = 4000;
const HANDS = ['Bash', 'PowerShell', 'Edit', 'Write', 'NotebookEdit'];

/**
 * Speaks Claude Code's own line protocol instead of using the Agent SDK. The message shapes come from the SDK's published types.
 * Without a login only starting, models, isolation and the office connection could be run for real.
 */
export class ClaudeAdapter implements Adapter {
  readonly provider = 'claude';

  readonly program = new Program('claude', (out) => (/\(Claude Code\)/.test(out) ? version(out) : null), async (run) => {
    const can = claudeCan((await run(['--help'])).out);
    // it does not stand in the help; asked wrongly, the tool names its choices or says that it has no such option, and no model hears of it
    return can && { ...can, thoughts: /choices are[^\n]*\bsummarized\b/i.test((await run(['-p', '--thinking-display', 'nonsense'])).out),
      // some versions notice this one only after their start, which runs the hooks of the user unless they are left out
      point: can.whole && /--resume-session-at requires --resume/i.test((await run(['-p', '--setting-sources', '', '--strict-mcp-config', '--disable-slash-commands', '--resume-session-at', 'nonsense'])).out) };
  });

  async probe(): Promise<Probe> {
    const probe: Probe = { provider: 'claude', installed: false, version: null, signedIn: false, quota: [], problem: null };
    try {
      if (!(await describe(this.program, probe))) return probe;
      if (!(await this.program.able()).thoughts) probe.without = ['thinking'];
      told(probe, await this.status());
      if (probe.signedIn) {
        const usage = await this.asked(async (control) => { await control({ subtype: 'initialize' }); return control({ subtype: 'get_usage' }).catch((error: Error) => { if (unasked(error)) return null; throw error; }); });
        if (usage) probe.quota = usageOf(usage); else probe.without = [...(probe.without ?? []), 'quota'];
      }
    } catch (error) {
      limits(probe, error as Error);
    }
    return probe;
  }

  /** Says the same with and without a network. */
  private async account(): Promise<Record<string, unknown> & { said: string; late: boolean }> {
    const { out, late } = await this.program.run(['auth', 'status']);
    let found: Record<string, unknown> = {};
    try { found = record(JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1))); } catch { /* no answer is no "no" */ }
    return { ...found, said: out, late };
  }
  private async status(): Promise<Status> {
    const account = await this.account();
    if (typeof account['loggedIn'] === 'boolean') return { state: account['loggedIn'] ? 'in' : 'out', fault: null, words: '' };
    return unknown(account.said, account.late);
  }

  /** A short talk with the tool itself; no message goes to a model. */
  private async asked<T>(use: (control: (request: object) => Promise<Record<string, unknown>>) => Promise<T>): Promise<T> {
    const link = await this.link(['--tools', '', ...((await this.program.able()).fleeting ? ['--no-session-persistence'] : [])], homedir(), {}, () => {}, async () => ({}), () => {});
    try { return await use(link.control); } finally { await link.lines.close(); }
  }

  readonly models = remember(600_000, () => this.asked(async (control) => {
    const { models } = await control({ subtype: 'initialize' });
    return list(models).map((model): ModelInfo => {
      const efforts = (model['supportedEffortLevels'] ?? []) as string[];
      return { id: text(model['value']), name: text(model['displayName']), efforts, defaultEffort: null, isDefault: model['value'] === 'default', images: true };
    });
  }));

  async identity(): Promise<Identity> {
    const status = await this.account();
    return { address: text(status['email']) || null, plan: text(status['subscriptionType']) || null };
  }

  newest(): Promise<string | null> {
    return askVersion('https://registry.npmjs.org/-/package/@anthropic-ai/claude-code/dist-tags', (tags) => tags['latest']);
  }

  // it knows itself how it was installed and also updates through npm
  async updater(): Promise<{ command: string; byHand: boolean } | null> {
    await this.program.find();
    return updaterOf(this.program.owner, 'claude', { command: 'claude update', byHand: false });
  }

  async update(): Promise<void> {
    await runUpdater(await this.program.line(['update'], true));
    this.program.forget();
    this.models.forget();
  }

  connect(watch: Watch): Promise<Outcome> {
    return signIn(this.program, 'Claude Code', ['auth', 'login'], () => this.status(), watch);
  }

  private async link(
    args: string[], folder: string, env: Record<string, string>,
    onMessage: (message: Record<string, unknown>) => void,
    onRequest: (request: Record<string, unknown>) => Promise<Record<string, unknown>>,
    onCrash: (message: string) => void,
  ) {
    const waiting = new Map<string, { done: (value: Record<string, unknown>) => void; fail: (error: Error) => void }>();
    const able = await this.program.able();
    const line = await this.program.line([
      '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', ...(able.pieces ? ['--include-partial-messages'] : []),
      '--permission-prompt-tool', 'stdio', '--permission-mode', able.asks,
      // nothing of the user's own setup: no settings, servers, skills or browser
      '--setting-sources', '', '--strict-mcp-config', '--disable-slash-commands', ...(able.chrome ? ['--no-chrome'] : []), ...(able.deny ? ['--disallowedTools', 'RemoteTrigger'] : []), ...args,
    ]);
    const lines: LineProcess = new LineProcess(line.exe, line.args, folder, { ...line.env, ...env }, (message) => {
      if (message['type'] === 'control_response') {
        const response = record(message['response']);
        const caller = waiting.get(text(response['request_id']));
        waiting.delete(text(response['request_id']));
        if (response['subtype'] === 'error') caller?.fail(new Error(text(response['error'])));
        else caller?.done(record(response['response']));
      } else if (message['type'] === 'control_request') {
        const reply = (response: object): void => lines.write({ type: 'control_response', response: { request_id: message['request_id'], ...response } });
        onRequest(record(message['request'])).then(
          (response) => reply({ subtype: 'success', response }),
          (error: Error) => reply({ subtype: 'error', error: error.message }),
        );
      } else onMessage(message);
    }, (why) => {
      for (const caller of waiting.values()) caller.fail(new Error(why));
      waiting.clear();
      onCrash(why);
    });
    const control = (request: object, ms = 30_000): Promise<Record<string, unknown>> => new Promise((done, fail) => {
      const id = randomUUID();
      const timer = setTimeout(() => { waiting.delete(id); fail(new Error('Claude Code did not answer.')); }, ms);
      waiting.set(id, { done: (value) => { clearTimeout(timer); done(value); }, fail: (error) => { clearTimeout(timer); fail(error); } });
      lines.write({ type: 'control_request', request_id: id, request });
    });
    return { lines, control };
  }

  async open(options: OpenOptions): Promise<Session> {
    if ((await this.status()).state === 'out') throw new AgentError('signed-out', 'Claude Code is not signed in.');
    return this.openUnchecked(options);
  }

  /** Separate from `open` so that isolation can be checked while signed out. */
  async openUnchecked(options: OpenOptions): Promise<Session> {
    const id = options.resume ?? randomUUID();
    const forked = options.fork && forkBy(options.fork, await this.program.able());
    const tools: string[] = [];
    const reader = new ClaudeReader((event) => {
      if (event.type === 'ended') {
        busy = false;
        // asked before the engine hears of the end, because it may close the tool then
        if (event.reason === 'completed') return void control({ subtype: 'get_context_usage' }, 3000).then((now) => { const full = memoryOf(now); if (full) options.onEvent(full); }, () => {}).finally(() => options.onEvent(event));
      }
      options.onEvent(event);
    }, tools);
    let busy = false;
    const able = await this.program.able();
    const allowed = options.hands ? [...LOOK, ...HANDS] : LOOK;
    const { lines, control } = await this.link([
      '--tools', allowed.join(','),
      ...(options.model ? ['--model', options.model] : []),
      ...(options.effort && able.effort ? ['--effort', options.effort] : []),
      ...(able.thoughts ? ['--thinking-display', 'summarized'] : []),
      ...(options.fork ? ['--resume', options.fork.id, '--fork-session', '--session-id', id, ...(forked === 'point' ? ['--resume-session-at', options.fork.point!] : [])] : options.resume ? ['--resume', id] : ['--session-id', id]),
      // the token travels in the environment, so it does not show in the process list
      '--mcp-config', JSON.stringify({ mcpServers: { office: { type: 'http', url: options.office.url, headers: { Authorization: 'Bearer ${BOT_OFFICE_TOKEN}' } } } }),
    ], options.folder, { BOT_OFFICE_TOKEN: options.office.token }, (message) => {
      if (busy) reader.read(message);
    }, async (request) => {
      if (request['subtype'] !== 'can_use_tool') throw new Error(`${text(request['subtype'])} is not supported`);
      const input = record(request['input']);
      const answer = text(request['tool_name']).startsWith('mcp__office__') || (await options.onAsk(claudeAsk(request, options.folder)));
      return answer === true
        ? { behavior: 'allow', updatedInput: input, toolUseID: request['tool_use_id'] }
        : { behavior: 'deny', message: answer || 'The office refused this. Do not look for another way. Mention it in your report.', toolUseID: request['tool_use_id'] };
    }, (why) => { if (busy) reader.end('crashed', why); });
    try {
      await control({ subtype: 'initialize', appendSystemPrompt: options.instructions, settings: { autoMemoryEnabled: false } });
      // older versions begin the first turn without waiting for the office tools
      for (let i = 0; i < 60; i++) {
        const { mcpServers } = await control({ subtype: 'mcp_status' }).catch((error: Error): Record<string, unknown> => { if (unasked(error)) return {}; throw error; });
        if (list(mcpServers).find((server) => server['name'] === 'office')?.['status'] !== 'pending') break;
        await new Promise((done) => setTimeout(done, 250));
      }
      // what will really be sent, after limits of the account and the model
      const settings: Record<string, unknown> = await control({ subtype: 'get_settings' }).catch((error: Error) => { if (unasked(error)) return {}; throw error; });
      const applied = record(settings['applied']);
      if (options.effort && applied['effort'] !== undefined && applied['effort'] !== options.effort) throw new Error(`Claude Code did not accept effort "${options.effort}".`);
      reader.effort = text(applied['effort']) || null;
    } catch (error) {
      await lines.close();
      throw new AgentError(reasonOf((error as Error).message), (error as Error).message);
    }
    return {
      id,
      tools,
      ...(forked && { forked }),
      send: (input, images = []) => {
        busy = true;
        lines.write(messageOf(input, images));
      },
      // read between two steps of the running turn, or as a turn of its own when the last step was already done
      steer: async (input, images = []) => {
        if (!busy) return false;
        reader.steered();
        lines.write(messageOf(input, images));
        return true;
      },
      stop: async () => { reader.stopping = true; await control({ subtype: 'interrupt' }, 5000); },
      close: () => { busy = false; return lines.close(); },
    };
  }
}

const messageOf = (text: string, images: Attachment[]): object => ({ type: 'user', message: { role: 'user', content: images.length ? [{ type: 'text', text }, ...images.map((image) => ({ type: 'image', source: { type: 'base64', media_type: image.mime, data: image.data } }))] : text } });

/** The answer to `get_context_usage`. */
export function memoryOf(answer: Record<string, unknown>): Extract<AgentEvent, { type: 'memory' }> | null {
  const used = Number(answer['totalTokens']), size = Number(answer['maxTokens'] ?? answer['rawMaxTokens']);
  return used >= 0 && size > 0 ? { type: 'memory', used, size } : null;
}

/** The answer to `get_usage`; windows that do not count for this account are null. */
export function usageOf(answer: Record<string, unknown>): Quota[] {
  if (answer['rate_limits_available'] === false) return [];
  const limits = record(answer['rate_limits']);
  return ([['five_hour', '5 hours'], ['seven_day', 'Weekly'], ['seven_day_opus', 'Weekly (Opus)'], ['seven_day_sonnet', 'Weekly (Sonnet)']] as const).flatMap(([key, name]) => {
    const { utilization, resets_at: resets } = record(limits[key]);
    const at = Date.parse(text(resets));
    return typeof utilization === 'number' ? [{ name, usedPercent: Math.round(utilization), resetsAt: Number.isNaN(at) ? null : at }] : [];
  });
}

export function claudeAsk(request: Record<string, unknown>, folder: string): Ask {
  const name = text(request['tool_name']);
  const input = record(request['input']);
  const blocked = text(request['blocked_path']);
  if (name === 'Bash' || name === 'PowerShell') return { kind: 'command', what: text(input['command']), paths: blocked ? [blocked] : [], folder, unsandboxed: input['dangerouslyDisableSandbox'] === true, ...(input['description'] ? { why: text(input['description']) } : {}) };
  if (name === 'WebSearch' || name === 'WebFetch') return { kind: 'web', what: text(input['url']) || text(input['query']), paths: [], folder, unsandboxed: false };
  const path = text(input['file_path']) || text(input['notebook_path']) || text(input['path']) || blocked;
  return { kind: ['Edit', 'Write', 'NotebookEdit'].includes(name) ? 'edit' : LOOK.includes(name) ? 'read' : 'other', what: path || name, paths: path ? [path] : [], folder, unsandboxed: false };
}

/** Turns Claude Code's messages into our events. Apart from the process so that recorded messages can test it. */
export class ClaudeReader {
  stopping = false;
  /** Asked for at start, because the first message does not carry it. */
  effort: string | null = null;
  private readonly running = new Map<string, Extract<AgentEvent, { type: 'tool' }>>();
  private limit: { resetsAt: number | null } | null = null;
  private problem = '';
  /** Its own name for the last thing the model said in this turn. */
  private point = '';
  private told = '';
  private thinking = false;
  /** Something was said into this turn, so after its result another one may follow. */
  private more = false;
  private waiting: NodeJS.Timeout | null = null;
  private readonly speech: Speech;

  constructor(private readonly emit: (event: AgentEvent) => void, private readonly tools: string[]) { this.speech = new Speech(emit); }

  steered(): void { this.more = true; }

  /** The turn is over, unless the tool now begins to answer what was said into it. */
  private settle(): void {
    if (!this.more) return this.end('completed', '');
    this.more = false;
    this.waiting = setTimeout(() => this.end('completed', ''), LATE);
  }

  end(reason: EndReason, message: string): void {
    if (this.waiting) clearTimeout(this.waiting);
    this.waiting = null;
    this.more = false;
    // what was said before a stop stays to be seen
    this.speech.works();
    // after a stop the last thing may be a tool that never got its answer
    if (this.point && reason === 'completed') this.emit({ type: 'point', id: this.point });
    this.emit({ type: 'ended', reason, message, resetsAt: reason === 'limit' ? (this.limit?.resetsAt ?? null) : null });
    this.stopping = false;
    this.point = '';
    this.problem = '';
    this.limit = null;
    this.running.clear();
  }

  read(message: Record<string, unknown>): void {
    if (this.waiting && ['system', 'stream_event', 'assistant'].includes(text(message['type']))) { clearTimeout(this.waiting); this.waiting = null; }
    switch (message['type']) {
      case 'system':
        if (message['subtype'] === 'init') this.init(message);
        // without a status there was no answer at all, so it is the way there that fails
        else if (message['subtype'] === 'api_retry' && message['error_status'] === null) this.emit({ type: 'offline', message: `Attempt ${Number(message['attempt'])} of ${Number(message['max_retries'])} got no answer.` });
        break;
      case 'stream_event': {
        const event = record(message['event']);
        const delta = record(event['delta']);
        if (message['parent_tool_use_id']) break;
        if (event['type'] === 'content_block_stop' && this.thinking) { this.thinking = false; this.emit({ type: 'thinking', text: '\n\n' }); }
        if (delta['type'] === 'text_delta') this.emit({ type: 'delta', text: text(delta['text']) });
        else if (delta['type'] === 'thinking_delta') { this.thinking ||= Boolean(delta['thinking']); this.emit({ type: 'thinking', text: text(delta['thinking']) }); }
        break;
      }
      case 'assistant': {
        if (message['error']) this.problem = text(message['error']);
        if (!message['parent_tool_use_id'] && message['uuid']) this.point = text(message['uuid']);
        for (const block of list(record(message['message'])['content'])) {
          if (block['type'] === 'text' && !message['parent_tool_use_id'] && !message['error']) this.speech.said(text(block['text']));
          if (block['type'] !== 'tool_use') continue;
          const name = text(block['name']);
          this.speech.works(name.replace('mcp__office__', ''));
          const ask = claudeAsk({ tool_name: name, input: block['input'] }, '');
          const event: Extract<AgentEvent, { type: 'tool' }> = {
            type: 'tool', phase: 'start', id: text(block['id']), paths: ask.paths, exitCode: null, ran: false, ...(['Grep', 'Glob'].includes(name) && { searched: true, names: [text(record(block['input'])['pattern'])].filter(Boolean) }),
            kind: name.startsWith('mcp__office__') ? 'office' : ask.kind,
            title: name.startsWith('mcp__office__') ? name.slice('mcp__office__'.length) : ask.what,
          };
          this.running.set(event.id, event);
          this.emit(event);
        }
        break;
      }
      case 'user': {
        const content = record(message['message'])['content'];
        for (const block of list(content)) {
          const event = block['type'] === 'tool_result' ? this.running.get(text(block['tool_use_id'])) : undefined;
          if (!event) continue;
          this.running.delete(event.id);
          const out = typeof block['content'] === 'string' ? block['content'] : list(block['content']).map((part) => text(part['text'])).join('\n');
          const code = /Exit code:? (\d+)/i.exec(out)?.[1];
          const failed = block['is_error'] === true;
          const ran = !failed || (event.kind === 'command' && code !== undefined);
          this.emit({ ...event, phase: 'end', ran, exitCode: event.kind === 'command' && ran ? Number(code ?? 0) : null });
        }
        break;
      }
      case 'rate_limit_event': {
        const info = record(message['rate_limit_info']);
        const resetsAt = info['resetsAt'] ? Number(info['resetsAt']) * 1000 : null;
        if (info['status'] === 'rejected') this.limit = { resetsAt };
        if (typeof info['utilization'] === 'number') this.emit({ type: 'quota', quota: [{ name: text(info['rateLimitType']) || 'limit', usedPercent: Math.round(info['utilization'] * 100), resetsAt }] });
        break;
      }
      case 'result': {
        const usage = record(message['usage']);
        const n = (key: string): number => Number(usage[key] ?? 0);
        const input = n('input_tokens') + n('cache_read_input_tokens') + n('cache_creation_input_tokens');
        this.emit({ type: 'usage', input, cached: n('cache_read_input_tokens'), output: n('output_tokens'), total: input + n('output_tokens') });
        const out = text(message['result']) || ((message['errors'] ?? []) as string[]).join('; ');
        // "success" alone proves nothing: a signed-out Claude also ends with it
        if (this.stopping) this.end('stopped', '');
        else if (message['subtype'] === 'success' && message['is_error'] !== true) {
          // the result has only the last piece of what was said
          const said = this.speech.answer(true);
          if (said || out) this.emit({ type: 'message', text: said.includes(out) ? said : out });
          this.settle();
        } else this.end(this.limit || this.problem === 'rate_limit' || this.problem === 'billing_error' ? 'limit' : this.problem === 'authentication_failed' ? 'signed-out' : reasonOf(out), out);
        break;
      }
    }
  }

  private init(message: Record<string, unknown>): void {
    const names = (message['tools'] ?? []) as string[];
    // older ones still name what ships with them, but nobody can start it: there is no tool and no command for it
    const skills = names.includes('Skill') || ((message['slash_commands'] ?? []) as string[]).length > 0;
    const strange = [
      ...list(message['mcp_servers']).map((server) => text(server['name'])).filter((name) => name !== 'office'),
      ...names.filter((name) => name.startsWith('mcp__') && !name.startsWith('mcp__office__')),
      ...(skills ? ((message['skills'] ?? []) as string[]) : []),
      ...list(message['plugins']).filter((plugin) => plugin['path'] !== 'builtin').map((plugin) => text(plugin['name'])),
    ];
    this.tools.splice(0, this.tools.length, ...names);
    if (strange.length) return this.end('failed', `Claude Code still had personal tools (${strange.join(', ')}), so it was not used.`);
    if (!names.some((name) => name.startsWith('mcp__office__'))) return this.end('failed', 'Claude Code did not connect to the office tools.');
    const known = this.tools.join();
    if (known !== this.told) this.emit({ type: 'tools', tools: names });
    this.told = known;
    this.emit({ type: 'settings', model: text(message['model']), effort: this.effort });
  }
}

/** What this version can do, read from its own help. */
export interface ClaudeCan { /** The name of the way in which it asks before everything. */ asks: 'manual' | 'default'; pieces: boolean; chrome: boolean; /** Can be told to leave a tool out: one starts work in the cloud under the user's account, whatever `--tools` says. */ deny: boolean; fleeting: boolean; effort: boolean; /** Can fork a session: all of it, or up to an answer. */ whole: boolean; point: boolean; /** Sends its thoughts in words when it is asked to. */ thoughts: boolean }
/** Without one of these it could reach personal servers, settings or skills, or act without asking. */
const GUARDS = ['input-format', 'output-format', 'permission-mode', 'setting-sources', 'mcp-config', 'strict-mcp-config', 'disable-slash-commands', 'tools', 'session-id', 'resume'];
export function claudeCan(help: string): ClaudeCan | null {
  const has = (flag: string): boolean => new RegExp(`(?:^|\\s)--${flag}(?![\\w-])`).test(help);
  const modes = /--permission-mode[\s\S]*?choices:([\s\S]*?)\)/.exec(help)?.[1] ?? '';
  const asks = /"manual"/.test(modes) ? 'manual' : /"default"/.test(modes) ? 'default' : null;
  // from before `auth` came, it also leaves questions of ours without an answer, such as whether the office tools are ready
  if (!asks || !/^\s+auth\b/m.test(help) || !GUARDS.every(has) || (has('chrome') && !has('no-chrome'))) return null;
  return { asks, pieces: has('include-partial-messages'), chrome: has('no-chrome'), deny: has('disallowedTools'), fleeting: has('no-session-persistence'), effort: has('effort'), whole: has('fork-session'), point: false, thoughts: false };
}
/** It does not know the question, which is no fault. */
const unasked = (error: Error): boolean => /unsupported control request/i.test(error.message);
