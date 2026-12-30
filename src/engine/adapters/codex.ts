import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Identity, ModelInfo, Probe, Quota, Step } from '../../shared/engine-types';
import { signIn, type Outcome, type Watch } from '../login';
import { RpcProcess } from '../process';
import { askVersion, describe, findExe, forkBy, limits, list, reasonOf, record, remember, runUpdater, Speech, text, told, unknown, updaterOf, version } from './common';
import { ownTemp, prepare, PREPARE_MOST } from './prepare';
import { Program, type Run, type Status } from './program';
import { AgentError, type Adapter, type AgentEvent, type EndReason, type OpenOptions, type Session } from './types';

/** Abilities that belong to the user's own setup or go around our approvals. */
const UNWANTED = [
  'apps', 'plugins', 'remote_plugin', 'browser_use', 'browser_use_external', 'browser_use_full_cdp_access', 'browser_annotation_api',
  'computer_use', 'in_app_browser', 'in_app_local_automation', 'image_generation', 'hooks', 'goals', 'memories', 'tool_suggest',
  'skill_mcp_dependency_install', 'multi_agent_v2', 'codex_hooks', 'plugin_hooks', 'js_repl',
];
const SETTINGS = [
  // the user's "elevated" sandbox does not start on this machine; this one does, and it is still a sandbox
  'windows.sandbox="unelevated"', 'notify=[]', 'agents.enabled=false', 'skills.include_instructions=false', 'skills.bundled.enabled=false',
  'sandbox_workspace_write.network_access=false', 'sandbox_workspace_write.writable_roots=[]',
];

/** Settings that older versions do not know, and the ability each of them closes there. */
const INSTEAD: Record<string, string> = { 'agents.enabled=false': 'multi_agent' };
export interface CodexCan { settings: string[]; closed: string[]; /** Whether a talk can be forked, and also in its middle. */ forks: { point: boolean; whole: boolean; /** Can leave the old turns out of its answer. */ brief: boolean } }
/** Tries every setting on the version itself. One that protects the user may only be missing when its ability can be closed otherwise. */
export async function codexCan(run: Run): Promise<CodexCan | null> {
  const features = await run(['features', 'list']);
  if (features.code !== 0) return null;
  // it must tell which servers a session starts, or nobody could see that a personal one got through
  const place = mkdtempSync(join(tmpdir(), 'bot-office-'));
  // a field it does not know would be ignored without a word, so only its own description counts
  let forks = { point: false, whole: false, brief: false };
  try {
    await run(['app-server', 'generate-json-schema', '--out', place]);
    if (!readFileSync(join(place, 'ServerNotification.json'), 'utf8').includes('mcpServer/startupStatus/updated')) return null;
    const wish = readdirSync(place, { recursive: true, encoding: 'utf8' }).find((file) => /(?:^|[\\/])ThreadForkParams\.json$/.test(file));
    if (wish) { const words = readFileSync(join(place, wish), 'utf8'); forks = { point: /"lastTurnId"/.test(words), whole: true, brief: /"excludeTurns"/.test(words) }; }
  } catch { return null; } finally { rmSync(place, { recursive: true, force: true }); }
  const takes = async (settings: string[]): Promise<boolean> => (await run(['features', 'list', ...settings.flatMap((one) => ['-c', one])])).code === 0;
  if (await takes(SETTINGS)) return { settings: SETTINGS, closed: [], forks };
  const settings: string[] = [], closed: string[] = [];
  for (const one of SETTINGS) {
    if (await takes([one])) { settings.push(one); continue; }
    const ability = INSTEAD[one];
    if (!ability) return null;
    if (new RegExp(`^${ability}\\s`, 'm').test(features.out)) closed.push(ability);
  }
  return (await takes(settings)) ? { settings, closed, forks } : null;
}

export class CodexAdapter implements Adapter {
  readonly provider = 'codex';

  readonly program = new Program('codex', (out) => (/^codex(?:-cli)?\s+\d/m.test(out) ? version(out) : null), codexCan);

  /** Flags that close everything personal, made from what this version really has. */
  private readonly flags = remember(60_000, async () => {
    const { settings, closed } = await this.program.able();
    const features = await this.program.run(['features', 'list']);
    if (features.code !== 0) throw new AgentError('failed', 'Codex did not list its features, so personal tools could not be turned off.');
    const on = new Set([...features.out.matchAll(/^(\S+)\s.*\btrue\s*$/gm)].map((match) => match[1]!));
    const flags = [...settings.flatMap((setting) => ['-c', setting]), ...[...UNWANTED, ...closed].filter((name) => on.has(name)).flatMap((name) => ['--disable', name])];
    const servers = await this.program.run(['mcp', 'list', '--json', ...flags]);
    let names: string[];
    try {
      const from = servers.out.indexOf('[');
      names = list(JSON.parse(servers.out.slice(from, servers.out.lastIndexOf(']') + 1))).filter((server) => server['enabled']).map((server) => text(server['name']));
    } catch {
      throw new AgentError('failed', 'Codex did not list its MCP servers, so personal ones could not be turned off.');
    }
    if (names.some((name) => !/^[\w-]+$/.test(name) || name === 'office')) throw new AgentError('failed', `A personal Codex server cannot be turned off safely: ${names.join(', ')}`);
    return [...flags, ...names.flatMap((name) => ['-c', `mcp_servers.${name}.enabled=false`])];
  });

  private async start(folder: string, onRequest: ConstructorParameters<typeof RpcProcess>[3], onNote: ConstructorParameters<typeof RpcProcess>[4], onCrash: (message: string) => void): Promise<RpcProcess> {
    const line = await this.program.line(['app-server', ...(await this.flags())]);
    const rpc = new RpcProcess(line.exe, line.args, folder, onRequest, onNote, onCrash, { ...line.env, ...ownTemp() });
    try {
      await rpc.call('initialize', { clientInfo: { name: 'bot-office', title: 'Bot Office', version: '0.0.0' } }, 20_000);
      rpc.note('initialized', {});
      return rpc;
    } catch (error) {
      await rpc.close();
      throw error;
    }
  }

  private async ask<T>(use: (rpc: RpcProcess) => Promise<T>): Promise<T> {
    const rpc = await this.start(homedir(), async (method) => { throw new Error(`${method} is not supported`); }, () => {}, () => {});
    try { return await use(rpc); } finally { await rpc.close(); }
  }

  async probe(): Promise<Probe> {
    const probe: Probe = { provider: 'codex', installed: false, version: null, signedIn: false, quota: [], problem: null };
    try {
      if (!(await describe(this.program, probe))) return probe;
      const personal = join(process.env['CODEX_HOME'] || join(homedir(), '.codex'), 'AGENTS.md');
      if (existsSync(personal)) probe.personalFile = '~/.codex/AGENTS.md';
      told(probe, await this.status());
      if (probe.signedIn) probe.quota = await this.ask(async (rpc) => quotaOf(record((await rpc.call<Record<string, unknown>>('account/rateLimits/read', null, 20_000))['rateLimits'])));
    } catch (error) {
      limits(probe, error as Error);
    }
    return probe;
  }

  /** Reads what is kept on this computer, so it says the same with and without a network. */
  private async status(): Promise<Status> {
    const { code, out, late } = await this.program.run(['login', 'status']);
    if (code === 0) return { state: 'in', fault: null, words: '' };
    return /not logged in/i.test(out) ? { state: 'out', fault: null, words: '' } : unknown(out, late);
  }

  readonly models = remember(600_000, () => this.ask(async (rpc) => {
    const { data } = await rpc.call<{ data: unknown }>('model/list', {}, 20_000);
    return list(data).filter((model) => !model['hidden']).map((model): ModelInfo => ({
      id: text(model['id']),
      name: text(model['displayName']),
      efforts: list(model['supportedReasoningEfforts']).map((effort) => text(effort['reasoningEffort'])),
      defaultEffort: text(model['defaultReasoningEffort']) || null,
      isDefault: model['isDefault'] === true,
      images: !Array.isArray(model['inputModalities']) || model['inputModalities'].includes('image'),
    }));
  }));

  connect(watch: Watch): Promise<Outcome> {
    return signIn(this.program, 'Codex', ['login'], () => this.status(), watch);
  }

  async identity(): Promise<Identity> {
    const account = record((await this.ask((rpc) => rpc.call<Record<string, unknown>>('account/read', {}, 20_000)))['account']);
    return { address: text(account['email']) || null, plan: text(account['planType']) || null };
  }

  newest(): Promise<string | null> {
    return askVersion('https://registry.npmjs.org/-/package/@openai/codex/dist-tags', (tags) => tags['latest']);
  }

  /** Only the starter that npm installs tells the program how it came here, so an update goes through it. */
  private async starter(): Promise<{ exe: string; args: string[] } | null> {
    const { exe } = await this.program.line([], true);
    if (!/[\\/]node_modules[\\/]/.test(exe)) return { exe, args: ['update'] };
    const script = exe.replace(/([\\/]node_modules[\\/]@openai[\\/]codex)[\\/].*$/, '$1/bin/codex.js');
    const node = findExe('node', []);
    return node && existsSync(script) ? { exe: node, args: [script, 'update'] } : null;
  }

  async updater(): Promise<{ command: string; byHand: boolean } | null> {
    await this.program.find();
    if (!this.program.owner) return null;
    return updaterOf(this.program.owner, 'codex', (await this.starter()) ? { command: 'codex update', byHand: false } : { command: 'npm install -g @openai/codex@latest', byHand: true });
  }

  async update(): Promise<void> {
    const starter = await this.starter();
    if (starter) await runUpdater({ ...starter, env: (await this.program.line([], true)).env });
    this.program.forget();
    this.models.forget();
    this.flags.forget();
  }

  async open(options: OpenOptions): Promise<Session> {
    const emit = options.onEvent;
    const changed = new Map<string, string[]>();
    const asked = new Set<string>();
    let turn: string | null = null;
    let busy = false;
    const reader = new CodexReader(emit);
    /** Set while the session is summed up; that is a turn of the tool and none of ours. */
    let shrinking: ((why: string | null) => void) | null = null;
    const end = (reason: EndReason, why = '', resetsAt: number | null = null): void => {
      if (!busy) return;
      busy = false;
      turn = null;
      const message = reader.speech.answer(reason === 'completed');
      if (message) emit({ type: 'message', text: message });
      emit({ type: 'ended', reason, message: why, resetsAt });
    };

    const onRequest = async (method: string, params: Record<string, unknown>): Promise<unknown> => {
      const item = text(params['itemId']);
      if (method === 'item/commandExecution/requestApproval') {
        // a second question about the same command means: run it again without the sandbox
        const again = asked.has(item);
        asked.add(item);
        const actions = list(params['commandActions']);
        const looks = !again && actions.length > 0 && actions.every((action) => action['type'] !== 'unknown');
        const answer = (options.hands || looks) && (await options.onAsk({
          kind: looks ? 'read' : 'command', what: text(params['command']), paths: [], folder: text(params['cwd']) || options.folder,
          unsandboxed: again || Boolean(params['reason']) || Boolean(params['networkApprovalContext']), why: text(params['reason']),
        }));
        // a refusal carries no words, so they are said into the running turn
        if (typeof answer === 'string' && turn && session) rpc.call('turn/steer', { threadId: session.id, expectedTurnId: turn, input: [{ type: 'text', text: answer }] }, 10_000).catch(() => {});
        return { decision: answer === true ? 'accept' : 'decline' };
      }
      if (method === 'item/fileChange/requestApproval') {
        const paths = changed.get(item) ?? [];
        const allowed = options.hands && paths.length > 0 && (await options.onAsk({
          kind: 'edit', what: paths.join('\n'), folder: options.folder, unsandboxed: false, why: text(params['reason']),
          // a wider root counts as one more path, so it is refused when it leaves the project
          paths: params['grantRoot'] ? [...paths, text(params['grantRoot'])] : paths,
        })) === true;
        return { decision: allowed ? 'accept' : 'decline' };
      }
      if (method === 'mcpServer/elicitation/request') {
        const ours = params['serverName'] === 'office' && params['mode'] !== 'url';
        return { action: ours ? 'accept' : 'decline', content: ours ? {} : null };
      }
      if (method === 'item/permissions/requestApproval') return { permissions: {}, scope: 'turn' };
      if (method === 'item/tool/requestUserInput') return { answers: {} };
      throw new Error(`${method} is not supported`);
    };

    /** Servers this session has started, in the tool's own words. */
    const servers = new Map<string, string>();
    const onNote = (method: string, params: Record<string, unknown>): void => {
      if (method === 'mcpServer/startupStatus/updated') servers.set(text(params['name']), text(params['status']));
      if (method === 'account/rateLimits/updated') return emit({ type: 'quota', quota: quotaOf(record(params['rateLimits'])) });
      if (params['threadId'] !== undefined && session && params['threadId'] !== session.id) return;
      const item = record(params['item']);
      switch (method) {
        case 'turn/started': turn = text(record(params['turn'])['id']); break;
        case 'item/started': case 'item/completed': {
          if (item['type'] === 'fileChange') changed.set(text(item['id']), list(item['changes']).map((change) => text(change['path'])));
          reader.read(method, params);
          break;
        }
        case 'thread/tokenUsage/updated': {
          const last = record(record(params['tokenUsage'])['last']);
          const size = Number(record(params['tokenUsage'])['modelContextWindow'] ?? 0);
          if (size > 0) emit({ type: 'memory', used: Number(last['totalTokens'] ?? 0), size });
          if (shrinking) break;
          emit({ type: 'usage', input: Number(last['inputTokens'] ?? 0), cached: Number(last['cachedInputTokens'] ?? 0), output: Number(last['outputTokens'] ?? 0), total: Number(last['totalTokens'] ?? 0) });
          break;
        }
        case 'thread/settings/updated': {
          const settings = record(params['threadSettings']);
          if (settings['model']) emit({ type: 'settings', model: text(settings['model']), effort: text(settings['effort']) || null });
          break;
        }
        case 'model/rerouted': emit({ type: 'settings', model: text(params['toModel']), effort: null }); break;
        case 'error': {
          const error = record(params['error']);
          if (params['willRetry'] && codexReason(error) === 'network') emit({ type: 'offline', message: text(error['additionalDetails']) || text(error['message']) });
          break;
        }
        case 'turn/completed': {
          if (shrinking) { const error = record(record(params['turn'])['error']); shrinking(record(params['turn'])['status'] === 'completed' ? null : text(error['message']) || 'It was not summed up.'); break; }
          const finished = record(params['turn']);
          const error = record(finished['error']);
          if (busy && text(finished['id'])) emit({ type: 'point', id: text(finished['id']) });
          if (finished['status'] === 'completed') end('completed');
          else if (finished['status'] === 'interrupted') end('stopped');
          else end(codexReason(error), text(error['message']));
          break;
        }
        default: reader.read(method, params);
      }
    };

    let session: (Session & { tools: string[] }) | null = null;
    const forked = options.fork && forkBy(options.fork, (await this.program.able()).forks);
    const rpc = await this.start(options.folder, onRequest, onNote, (why) => { shrinking?.(why); end('crashed', why); });
    // a stop also reaches a tool that is still getting ready
    const leave = (): void => void rpc.close();
    options.signal?.addEventListener('abort', leave, { once: true });
    try {
      if (options.signal?.aborted) throw new AgentError('stopped', '');
      const account = await rpc.call<Record<string, unknown>>('account/read', {}, 20_000);
      if (!account['account'] && account['requiresOpenaiAuth']) throw new AgentError('signed-out', 'Codex is not signed in.');
      // older versions do not know the setting that leaves skills out of the instructions, so each one is switched off by its path
      const { data } = await rpc.call<{ data: unknown }>('skills/list', { cwds: [options.folder] }, 20_000);
      const skills = list(data).flatMap((place) => list(place['skills'])).map((skill) => ({ path: text(skill['path']), enabled: false })).filter((skill) => skill.path);
      const start = {
        cwd: options.folder,
        ...(options.model && { model: options.model }),
        // without hands the read-only sandbox is the wall: looking at files is free, and leaving the sandbox is always refused
        approvalPolicy: options.hands ? 'untrusted' : 'on-request',
        sandbox: options.sandbox === 'read-only' ? 'read-only' : 'workspace-write',
        developerInstructions: options.instructions,
        config: {
          ...(options.effort && { model_reasoning_effort: options.effort }),
          ...(skills.length && { 'skills.config': skills }),
          // the dotted key matters: a nested `mcp_servers` switches the user's disabled servers back on
          'mcp_servers.office': { url: options.office.url, http_headers: { Authorization: `Bearer ${options.office.token}` } },
        },
      };
      const opened = options.fork
        ? await rpc.call<Record<string, unknown>>('thread/fork', { ...start, threadId: options.fork.id, ...(forked === 'point' && { lastTurnId: options.fork.point }), ...((await this.program.able()).forks.brief && { excludeTurns: true }) }, 60_000)
        : options.resume
        ? await rpc.call<Record<string, unknown>>('thread/resume', { ...start, threadId: options.resume, excludeTurns: true }, 60_000)
        : await rpc.call<Record<string, unknown>>('thread/start', start, 60_000);
      const policy = record(opened['sandbox']);
      if (policy['type'] === 'dangerFullAccess') throw new AgentError('sandbox', 'Codex started without its sandbox, so it was not used.');
      await prepare({ folder: options.folder, first: () => checkSandbox(rpc, options.folder, policy), tell: (on) => emit({ type: 'preparing', on }), signal: options.signal });
      const thread = text(record(opened['thread'])['id']);
      const off = [...(await this.flags()).join(' ').matchAll(/mcp_servers\.([\w-]+)\.enabled=false/g)].map((match) => match[1]!);
      const tools = await checkServers(rpc, thread, off, servers);
      emit({ type: 'settings', model: text(opened['model']), effort: text(opened['reasoningEffort']) || null });
      session = {
        id: thread,
        tools,
        ...(forked && { forked }),
        send: (input, images = []) => {
          busy = true;
          rpc.call<Record<string, unknown>>('turn/start', { threadId: thread, input: [{ type: 'text', text: input }, ...images.map((image) => ({ type: 'image', url: `data:${image.mime};base64,${image.data}` }))], ...(options.effort && { effort: options.effort }), summary: 'auto' }, 60_000)
            .catch((error: Error) => end(reasonOf(error.message), error.message));
        },
        steer: async (input, images = []) => {
          if (!busy || !turn) return false;
          return rpc.call('turn/steer', { threadId: thread, expectedTurnId: turn, input: [{ type: 'text', text: input }, ...images.map((image) => ({ type: 'image', url: `data:${image.mime};base64,${image.data}` }))] }, 10_000).then(() => true, () => false);
        },
        compact: async () => {
          await new Promise<void>((done, fail) => {
            const timer = setTimeout(() => shrinking?.('Codex did not answer.'), 180_000);
            shrinking = (why) => { clearTimeout(timer); shrinking = null; turn = null; if (why) fail(new Error(why)); else done(); };
            rpc.call('thread/compact/start', { threadId: thread }, 30_000).catch((error: Error) => shrinking?.(error.message));
          });
        },
        stop: async () => {
          for (let i = 0; i < 20 && busy && !turn; i++) await new Promise((done) => setTimeout(done, 100));
          if (busy && turn) await rpc.call('turn/interrupt', { threadId: thread, turnId: turn }, 5000);
        },
        close: () => { busy = false; return rpc.close(); },
      };
      return session;
    } catch (error) {
      await rpc.close();
      if (options.signal?.aborted) throw new AgentError('stopped', '');
      if (error instanceof AgentError) throw error;
      throw new AgentError(reasonOf((error as Error).message), (error as Error).message);
    } finally { options.signal?.removeEventListener('abort', leave); }
  }
}

const AGAIN = 'It can be tried again, and next time may go well. Somebody with another tool can do the work meanwhile.';
/** Proves that the sandbox can start; otherwise every command would fail later in a confusing way. Slow is not broken: see `prepare`. */
async function checkSandbox(rpc: RpcProcess, folder: string, sandboxPolicy: Record<string, unknown>): Promise<void> {
  const from = Date.now();
  const problem = await rpc
    .call<{ exitCode: number; stderr: string }>('command/exec', { command: ['cmd.exe', '/d', '/c', 'exit 0'], cwd: folder, sandboxPolicy, timeoutMs: PREPARE_MOST }, PREPARE_MOST + 5000)
    .then((result) => (result.exitCode === 0 ? null : result.stderr.trim() || `code ${result.exitCode}`), (error: Error) => error.message);
  if (!problem) return;
  if (Date.now() - from >= PREPARE_MOST) throw new AgentError('sandbox', `Codex was still preparing this project after ${PREPARE_MOST / 60_000} minutes, so it was ended. ${AGAIN}`);
  throw new AgentError('sandbox', `Codex answered: ${problem.slice(0, 300)}. ${AGAIN}`);
}

/** Only our own server may be alive. Anything else means a personal tool got through. */
async function checkServers(rpc: RpcProcess, threadId: string, off: string[], started: Map<string, string>): Promise<string[]> {
  for (let i = 0; ; i++) {
    const { data } = await rpc.call<{ data: unknown }>('mcpServerStatus/list', { threadId }, 20_000);
    // older versions do not say that a server is off; one that we switched off and that brings nothing is
    const servers = list(data).filter((server) => server['runtimeStatus'] !== 'disabled' && !(server['runtimeStatus'] === undefined && off.includes(text(server['name'])) && !Object.keys(record(server['tools'])).length));
    const strange = [...new Set([...servers.map((server) => text(server['name'])), ...started.keys()])].filter((name) => name !== 'office');
    if (strange.length) throw new AgentError('failed', `Codex still had personal tools (${strange.join(', ')}), so it was not started.`);
    const names = Object.keys(record(servers[0]?.['tools']));
    // older versions list only what stands in the user's own settings, and tell about the session by themselves
    if (!servers.length && started.get('office') === 'ready') names.push('tools');
    if (names.length) return ['read, edit and run commands in the project', 'web search', ...names.map((name) => `office: ${name}`)];
    if (i >= 20) throw new AgentError('failed', 'Codex did not connect to the office tools.');
    await new Promise((done) => setTimeout(done, 300));
  }
}

function toolEvent(item: Record<string, unknown>, done: boolean): AgentEvent | null {
  const base = { type: 'tool', phase: done ? 'end' : 'start', id: text(item['id']), paths: [] as string[], exitCode: null, ran: item['status'] === 'completed' } as const;
  switch (item['type']) {
    case 'commandExecution': {
      const reads = list(item['commandActions']);
      const looked = reads.map((action) => text(action['type'] === 'read' ? action['path'] || action['name'] : action['query'] || action['path'])).filter(Boolean);
      const exitCode = typeof item['exitCode'] === 'number' ? item['exitCode'] : null;
      return { ...base, kind: reads.length > 0 && reads.every((action) => action['type'] !== 'unknown') ? 'read' : 'command', title: text(item['command']), exitCode, ran: exitCode !== null, ...(looked.length && { names: looked, ...(reads.every((action) => action['type'] !== 'read') && { searched: true }) }), ...(exitCode && /spawn(Sync)? \S* ?EPERM/.test(text(item['aggregatedOutput'])) && { sandboxed: true }) };
    }
    case 'fileChange': {
      const paths = list(item['changes']).map((change) => text(change['path']));
      return { ...base, kind: 'edit', title: paths.join(', '), paths };
    }
    case 'mcpToolCall': return { ...base, kind: item['server'] === 'office' ? 'office' : 'other', title: text(item['tool']) };
    case 'webSearch': return { ...base, kind: 'web', title: text(item['query']), ran: true };
    case 'collabAgentToolCall': case 'dynamicToolCall': return { ...base, kind: 'other', title: text(item['tool']) };
    default: return null;
  }
}

/** What is said, thought, planned and done, in our words. Apart from the process so that recorded notes can test it. */
export class CodexReader {
  readonly speech: Speech;
  constructor(private readonly emit: (event: AgentEvent) => void) { this.speech = new Speech(emit); }

  read(method: string, params: Record<string, unknown>): void {
    switch (method) {
      case 'item/agentMessage/delta': return this.emit({ type: 'delta', text: text(params['delta']) });
      case 'item/reasoning/summaryTextDelta': case 'item/reasoning/textDelta': return this.emit({ type: 'thinking', text: text(params['delta']) });
      case 'item/reasoning/summaryPartAdded': return this.emit({ type: 'thinking', text: '\n\n' });
      case 'turn/plan/updated': { const steps = planOf(params['plan']); return steps.length ? this.emit({ type: 'steps', steps }) : undefined; }
      case 'item/started': case 'item/completed': {
        const done = method === 'item/completed';
        const item = record(params['item']);
        if (item['type'] === 'agentMessage' && done) this.speech.said(text(item['text']), item['phase'] === 'commentary');
        const event = toolEvent(item, done);
        if (event?.type === 'tool' && !done) this.speech.works(event.title);
        if (event) this.emit(event);
      }
    }
  }
}

/** Its own plan, in our words. */
function planOf(plan: unknown): Step[] {
  return list(plan).map((one) => ({ text: text(one['step']), state: one['status'] === 'completed' ? 'done' as const : one['status'] === 'inProgress' ? 'now' as const : 'open' as const }));
}

function codexReason(error: Record<string, unknown>): EndReason {
  const info = error['codexErrorInfo'];
  const name = typeof info === 'string' ? info : Object.keys(record(info))[0] ?? '';
  if (/LimitExceeded$/.test(name)) return 'limit';
  if (name === 'unauthorized') return 'signed-out';
  if (name === 'sandboxError') return 'sandbox';
  const reason = reasonOf(text(error['message']));
  return /^(http|response)/.test(name) && reason !== 'too-old' ? 'network' : reason;
}

function quotaOf(limits: Record<string, unknown>): Quota[] {
  return ['primary', 'secondary'].map((key) => record(limits[key])).filter((window) => window['usedPercent'] !== undefined).map((window) => {
    const minutes = Number(window['windowDurationMins'] ?? 0);
    return {
      name: minutes >= 10_000 ? 'week' : minutes ? `${Math.round(minutes / 60)} hours` : 'limit',
      usedPercent: Number(window['usedPercent']),
      resetsAt: window['resetsAt'] ? Number(window['resetsAt']) * 1000 : null,
    };
  });
}
