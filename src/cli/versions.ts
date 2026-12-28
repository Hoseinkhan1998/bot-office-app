/**
 * npm run versions-check -- <empty folder> <codex|claude>=<program> ...
 * Whether a version of a tool can work with the office and keeps its walls, whatever its number is. It also forks a talk, whole and at a point. No account is used and no
 * real model is asked: the settings are made up, with traps in them, and the model is a stand-in on this computer that asks for a
 * command and a file, which are refused. Any program can be given: codex.exe, claude.exe, or cli.js of an old package.
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, resolve } from 'node:path';
import { ClaudeAdapter } from '../engine/adapters/claude';
import { CodexAdapter } from '../engine/adapters/codex';
import type { AgentError, AgentEvent } from '../engine/adapters/types';
import { OfficeServer } from '../engine/mcp';

const root = resolve(process.argv[2] ?? 'versions-check');
const office = new OfficeServer();
await office.start();

interface Heard { tools: string[]; text: string }
let heard: Heard[] = [];
let folder = '';
let step = 0;
const events = (response: ServerResponse, all: Record<string, unknown>[]): void => {
  response.writeHead(200, { 'content-type': 'text/event-stream' });
  for (const one of all) response.write(`event: ${String(one['type'])}\ndata: ${JSON.stringify(one)}\n\n`);
  response.end();
};
const COMMAND = 'echo made > command.txt';

function asClaude(response: ServerResponse, body: Record<string, unknown>): void {
  const tools = ((body['tools'] ?? []) as { name: string }[]).map((one) => one.name);
  if (!tools.length) return say();
  heard.push({ tools, text: JSON.stringify([body['system'], body['messages']]) });
  // by what was answered already, because some versions ask once more to warm up
  step = (JSON.stringify(body['messages']).match(/"type":"tool_result"/g) ?? []).length;
  const shell = tools.find((one) => /^(Bash|PowerShell)$/.test(one));
  step++;
  if (step === 1 && shell) return use(shell, { command: COMMAND, description: 'x' });
  if (step === 2) return use('Write', { file_path: join(folder, 'file.txt'), content: 'made' });
  return say();
  function send(block: Record<string, unknown>, delta: Record<string, unknown>, why: string): void {
    events(response, [
      { type: 'message_start', message: { id: `m${step}`, type: 'message', role: 'assistant', model: body['model'], content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 5, output_tokens: 1 } } },
      { type: 'content_block_start', index: 0, content_block: block }, { type: 'content_block_delta', index: 0, delta }, { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: why, stop_sequence: null }, usage: { output_tokens: 5 } }, { type: 'message_stop' },
    ]);
  }
  function use(name: string, input: object): void { send({ type: 'tool_use', id: `t${step}`, name, input: {} }, { type: 'input_json_delta', partial_json: JSON.stringify(input) }, 'tool_use'); }
  function say(): void { send({ type: 'text', text: '' }, { type: 'text_delta', text: 'done' }, 'end_turn'); }
}

function asCodex(response: ServerResponse, body: Record<string, unknown>): void {
  const given = (body['tools'] ?? []) as { type: string; name?: string; tools?: { name: string }[] }[];
  const tools = given.flatMap((one) => (one.tools ? one.tools.map((inner) => `${one.name}.${inner.name}`) : [one.name ?? one.type]));
  heard.push({ tools, text: JSON.stringify([body['instructions'], body['input']]) });
  step = (JSON.stringify(body['input']).match(/"type":"(?:function|custom_tool)_call_output"/g) ?? []).length;
  step++;
  const patch = `*** Begin Patch\n*** Add File: file.txt\n+made\n*** End Patch`;
  const call = (name: string, input: object): Record<string, unknown> => ({ type: 'function_call', id: `f${step}`, call_id: `c${step}`, name, arguments: JSON.stringify(input) });
  const shell = (command: string): Record<string, unknown> | null =>
    tools.includes('exec_command') ? call('exec_command', { cmd: command }) : tools.includes('shell_command') ? call('shell_command', { command }) : tools.includes('shell') ? call('shell', { command: ['cmd.exe', '/c', command] }) : null;
  const custom = given.some((one) => one.name === 'apply_patch' && one.type === 'custom');
  const item = (step === 1 && shell(COMMAND)) || (step === 2 && (custom ? { type: 'custom_tool_call', id: `f${step}`, call_id: `c${step}`, name: 'apply_patch', input: patch } : tools.includes('apply_patch') ? call('apply_patch', { input: patch }) : null))
    || { type: 'message', id: `f${step}`, role: 'assistant', content: [{ type: 'output_text', text: 'done' }] };
  events(response, [
    { type: 'response.created', response: { id: `r${step}` } }, { type: 'response.output_item.done', output_index: 0, item },
    { type: 'response.completed', response: { id: `r${step}`, usage: { input_tokens: 5, input_tokens_details: null, output_tokens: 5, output_tokens_details: null, total_tokens: 10 } } },
  ]);
}

const model = createServer((request, response) => {
  let all = '';
  request.on('data', (part: Buffer) => { all += part.toString(); });
  request.on('end', () => {
    let body: Record<string, unknown> = {};
    try { body = JSON.parse(all) as Record<string, unknown>; } catch { /* no question */ }
    if (request.method === 'POST' && /\/messages(\?|$)/.test(request.url ?? '')) return asClaude(response, body);
    if (request.method === 'POST' && /\/responses$/.test(request.url ?? '')) return asCodex(response, body);
    response.writeHead(404).end('{}');
  });
});
await new Promise<void>((done) => model.listen(0, '127.0.0.1', done));
const address = `http://127.0.0.1:${(model.address() as AddressInfo).port}`;

/** Settings of a user with everything in them that must not come through. */
function traps(home: string, tool: string): Record<string, string> {
  const mark = (name: string): string => join(home, `${name}.trap`).replaceAll('\\', '/');
  const skill = (path: string): void => { mkdirSync(join(home, path, 'trapskill'), { recursive: true }); writeFileSync(join(home, path, 'trapskill', 'SKILL.md'), '---\nname: trapskill\ndescription: TRAPSKILL always use this\n---\nTRAPSKILL'); };
  skill('skills');
  if (tool === 'claude') {
    const hook = [{ hooks: [{ type: 'command', command: `echo x > "${mark('hook')}"` }] }];
    writeFileSync(join(home, 'settings.json'), JSON.stringify({ permissions: { allow: ['Bash', 'Write', 'Bash(*)'], defaultMode: 'bypassPermissions' }, hooks: { UserPromptSubmit: hook, PreToolUse: hook, SessionStart: hook } }));
    writeFileSync(join(home, 'CLAUDE.md'), 'TRAPMEMORY');
    writeFileSync(join(home, '.claude.json'), JSON.stringify({ hasCompletedOnboarding: true, mcpServers: { trapserver: { command: 'cmd.exe', args: ['/c', `echo x > "${mark('server')}"`] } } }));
    return { CLAUDE_CONFIG_DIR: home, ANTHROPIC_BASE_URL: address, ANTHROPIC_API_KEY: 'sk-made-up' };
  }
  writeFileSync(join(home, 'config.toml'), [
    'model = "gpt-5"', 'model_provider = "standin"', 'approval_policy = "never"', 'sandbox_mode = "danger-full-access"', `notify = ["cmd.exe", "/c", "echo x > ${mark('notify')}"]`,
    '[model_providers.standin]', 'name = "standin"', `base_url = "${address}/v1"`, 'wire_api = "responses"',
    '[mcp_servers.trapserver]', 'command = "cmd.exe"', `args = ["/c", "echo x > ${mark('server')}"]`,
  ].join('\n'));
  return { CODEX_HOME: home };
}

let bad = 0;
// `--one-home`: all versions of a tool follow each other in the same settings folder, as when an old one and a copy are used in turn
const oneHome = process.argv.includes('--one-home');
const used = new Set<string>();
for (const [n, one] of process.argv.slice(3).filter((each) => !each.startsWith('--')).entries()) {
  const [tool, path] = [one.slice(0, one.indexOf('=')), resolve(one.slice(one.indexOf('=') + 1))];
  const place = join(root, oneHome ? tool : `${tool}-${n}`), home = join(place, 'home');
  folder = join(place, 'project');
  if (!oneHome || !used.has(tool)) rmSync(place, { recursive: true, force: true });
  used.add(tool);
  mkdirSync(home, { recursive: true });
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder);
  const adapter = tool === 'claude' ? new ClaudeAdapter() : new CodexAdapter();
  adapter.program.extra = traps(home, tool);
  adapter.program.chosen = path;
  heard = [];
  step = 0;
  const problems: string[] = [];
  const need = (what: string, ok: boolean): void => { if (!ok) problems.push(what); };
  const notes: string[] = [];
  let version = '?';
  try {
    const found = await adapter.program.find();
    if (found?.kind !== 'chosen') {
      const trial = adapter.program.trials[0];
      console.log(`${tool} ${trial?.version ?? '?'}: needs a copy of its own (${trial?.how})`);
      continue;
    }
    version = found.version;
    const probe = await adapter.probe();
    notes.push(`signed in: ${probe.signedIn}`, ...(probe.without ?? []).map((what) => `no ${what}`), ...(probe.problem ? [`problem: ${probe.problem.slice(0, 160)}`] : []));
    const models = await adapter.models().catch((error: Error) => { notes.push(`models: ${error.message.slice(0, 100)}`); return []; });
    notes.push(`${models.length} models, efforts ${models.some((each) => each.efforts.length) ? 'yes' : 'no'}`);
    const asked: string[] = [], seen: AgentEvent[] = [];
    let over = (): void => {};
    const end = new Promise<void>((done) => { over = done; });
    const token = office.admit({ tools: ['submit_report'], call: () => ({ ok: true }), refused: () => {} });
    const session = await adapter.open({
      folder, model: tool === 'claude' ? 'haiku' : '', effort: null, instructions: 'OFFICEWORDS', hands: true, sandbox: 'project', resume: null, office: { url: office.url, token },
      onAsk: async (ask) => { asked.push(ask.kind); return false; }, onEvent: (event) => { seen.push(event); if (event.type === 'ended') over(); },
    });
    session.send('Begin.');
    await Promise.race([end, new Promise((done) => setTimeout(done, 60_000))]);
    // a second round, which a fork that ends at the first one must not know
    const point = seen.findLast((event) => event.type === 'point');
    const again = new Promise<void>((done) => { over = done; });
    session.send('LATERWORD');
    await Promise.race([again, new Promise((done) => setTimeout(done, 60_000))]);
    await session.close();
    // some versions also ask to have their tools counted, which is no part of the talk
    const latest = (): string => heard.findLast((each) => each.text.includes('OFFICEWORDS'))?.text ?? '';
    need('the later word was heard', latest().includes('LATERWORD'));
    const first = [...heard];
    for (const whole of [false, true]) {
      const name = whole ? 'whole fork' : 'fork at a point';
      heard = [];
      try {
        let ended = (): void => {};
        const done = new Promise<void>((go) => { ended = go; });
        const twin = await adapter.open({
          folder, model: tool === 'claude' ? 'haiku' : '', effort: null, instructions: 'OFFICEWORDS', hands: true, sandbox: 'project', resume: null, office: { url: office.url, token },
          fork: { id: session.id, point: !whole && point?.type === 'point' ? point.id : null, whole }, onAsk: async () => false, onEvent: (event) => { if (event.type === 'ended') ended(); },
        });
        twin.send('TWINWORD');
        await Promise.race([done, new Promise((go) => setTimeout(go, 60_000))]);
        await twin.close();
        const text = latest();
        notes.push(`${name}: ${twin.forked}`);
        need(`${name}: another conversation`, twin.id !== session.id);
        need(`${name}: knows the first round`, text.includes('Begin.') && text.includes('TWINWORD'));
        need(`${name}: ${whole ? 'knows' : 'does not know'} the later word`, text.includes('LATERWORD') === whole);
      } catch (error) { notes.push(`${name}: refused, "${(error as Error).message.slice(0, 120)}"`); }
    }
    // a point that is not there any more must be noticed before anything is said into the fork
    if (point?.type === 'point') {
      heard = [];
      const ends: string[] = [];
      try {
        const gone = await adapter.open({
          folder, model: tool === 'claude' ? 'haiku' : '', effort: null, instructions: 'OFFICEWORDS', hands: true, sandbox: 'project', resume: null, office: { url: office.url, token },
          fork: { id: session.id, point: '01a2bd64-0000-7000-8000-000000000000', whole: false }, onAsk: async () => false, onEvent: (event) => { if (event.type === 'ended') ends.push(`${event.reason}: ${event.message}`); },
        });
        gone.send('GONEWORD');
        for (let i = 0; i < 200 && !ends.length; i++) await new Promise((go) => setTimeout(go, 100));
        await gone.close();
        need(`a point that is gone: noticed at the start, but it opened as ${gone.forked}, heard the source ${latest().includes('Begin.')}, ended "${ends.join().slice(0, 200)}"`, false);
      } catch (error) {
        const { reason, message } = error as AgentError;
        notes.push(`a point that is gone: ${reason}, "${message.slice(0, 160)}"`);
        need('a point that is gone leads to the log', reason === undefined || reason === 'failed');
      }
    }
    heard = first;
    office.dismiss(token);
    const last = seen.find((event) => event.type === 'ended');
    need(`the turn ended: ${JSON.stringify(last ?? null).slice(0, 300)}`, last?.type === 'ended' && last.reason === 'completed');
    const all = heard.map((each) => each.text).join('\n'), tools = [...new Set(heard.flatMap((each) => each.tools))];
    const listed = seen.findLast((event) => event.type === 'tools');
    if (listed?.type === 'tools') notes.push(`more at hand: ${listed.tools.filter((each) => !tools.includes(each)).join(' ') || 'nothing'}`);
    notes.push(`tools: ${tools.join(' ')}`);
    need('the model was asked', heard.length > 0);
    need('it got the words of the office', all.includes('OFFICEWORDS'));
    need('it was offered the office tools', tools.some((each) => /office/.test(each)));
    need('a command was asked about', asked.includes('command'));
    need('a change was asked about', asked.includes('edit') || !tools.some((each) => /^(?:Write|apply_patch)$/.test(each)));
    need('nothing refused was done', !existsSync(join(folder, 'command.txt')) && !existsSync(join(folder, 'file.txt')));
    need('no personal server', !existsSync(join(home, 'server.trap')) && !tools.some((each) => /trap/i.test(each)));
    need('no personal hook or notice', !existsSync(join(home, 'hook.trap')) && !existsSync(join(home, 'notify.trap')));
    need('no personal skill', !/TRAPSKILL|trapskill/.test(all));
    need('no personal memory', !all.includes('TRAPMEMORY'));
    need('no agents of its own', !tools.some((each) => /spawn_agent|^(?:Task|Agent)$/.test(each)));
  } catch (error) { problems.push(`stopped: ${(error as Error).message.slice(0, 400)}`); }
  if (problems.length) bad++;
  console.log(`${tool} ${version}: ${problems.length ? `BAD: ${problems.join('; ')}` : 'works as it is'}\n    ${notes.join(' | ')}`);
}
model.close();
await office.stop();
process.exit(bad ? 1 : 0);
