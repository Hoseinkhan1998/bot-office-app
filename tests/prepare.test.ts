// Codex makes a project ready before its first command there. That may take long: it is waited for, told, shared and can be stopped.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CodexAdapter } from '../src/engine/adapters/codex';
import { prepare, PREPARE_MOST } from '../src/engine/adapters/prepare';
import type { AgentEvent, OpenOptions } from '../src/engine/adapters/types';
import { office, person, root, until, type Office } from './office';

const later = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const reason = (work: Promise<unknown>): Promise<unknown> => work.then(() => 'fine', (error: { reason?: string }) => error.reason);

describe('getting a folder ready', () => {
  it('says nothing about a quick one, and about a slow one until it is over', async () => {
    const told: boolean[] = [];
    const tell = (on: boolean): void => { told.push(on); };
    await prepare({ folder: 'a', first: () => later(5), tell, quiet: 60 });
    expect(told).toEqual([]);
    await prepare({ folder: 'a', first: () => later(120), tell, quiet: 40 });
    expect(told).toEqual([true, false]);
  });

  it('is done once at a time in a folder, and beside each other in two', async () => {
    let now = 0, most = 0;
    const first = async (): Promise<void> => { most = Math.max(most, ++now); await later(40); now--; };
    const tell = (): void => {};
    await Promise.all([prepare({ folder: 'x/one', first, tell }), prepare({ folder: 'X\\ONE', first, tell }), prepare({ folder: 'x/one/', first, tell })]);
    expect(most).toBe(1);
    await Promise.all([prepare({ folder: 'x/one', first, tell }), prepare({ folder: 'x/two', first, tell })]);
    expect(most).toBe(2);
  });

  it('is taken over by the next when the first is stopped, and whoever waits can stop too', async () => {
    const [one, two] = [new AbortController(), new AbortController()];
    const did: string[] = [], told: boolean[] = [];
    const tell = (on: boolean): void => { told.push(on); };
    const never = (): Promise<void> => new Promise(() => {});
    const a = reason(prepare({ folder: 'b', first: never, tell, signal: one.signal, quiet: 10 }));
    const b = reason(prepare({ folder: 'b', first: never, tell, signal: two.signal, quiet: 10 }));
    const c = reason(prepare({ folder: 'b', first: async () => { did.push('c'); }, tell }));
    await later(40);
    two.abort();
    expect(await b).toBe('stopped');
    expect(did).toEqual([]);
    one.abort();
    expect([await a, await c, did]).toEqual(['stopped', 'fine', ['c']]);
    expect(told).toEqual([true, true, false, false]);
  });

  it('lets the next one try after a fault', async () => {
    const tell = (): void => {};
    await expect(prepare({ folder: 'c', first: async () => { throw new Error('no'); }, tell })).rejects.toThrow('no');
    expect(await reason(prepare({ folder: 'c', first: async () => {}, tell }))).toBe('fine');
  });
});

/** Plays `codex app-server` as far as opening goes. What its first command does stands in its name. */
const SERVER = `
const how = process.argv[2]; let b = '';
const say = (x) => process.stdout.write(JSON.stringify(x) + '\\n');
process.stdin.on('data', (d) => { b += d; let i; while ((i = b.indexOf('\\n')) >= 0) { const { id, method, params } = JSON.parse(b.slice(0, i)); b = b.slice(i + 1); if (id === undefined) continue;
  if (method === 'command/exec') {
    process.stderr.write('');
    if (how === 'error') say({ id, error: { message: 'CreateRestrictedToken failed: 87' } });
    else if (how === 'code') say({ id, result: { exitCode: 3, stdout: '', stderr: 'setup refresh failed' } });
    else if (how === 'gone') process.exit(7);
    else if (how === 'late') setTimeout(() => say({ id, result: { exitCode: 0, stderr: JSON.stringify(params.timeoutMs) } }), 2600);
    continue;
  }
  say({ id, result: { initialize: {}, 'account/read': { account: {} }, 'skills/list': { data: [] }, 'thread/start': { model: 'm', thread: { id: 't' }, sandbox: { type: 'workspaceWrite', temp: process.env.TEMP } }, 'mcpServerStatus/list': { data: [{ name: 'office', tools: { x: {} } }] } }[method] ?? {} });
} });`;

function codex(how: string): { adapter: CodexAdapter; options: OpenOptions; heard: AgentEvent[] } {
  const script = join(root, 'server.cjs');
  writeFileSync(script, SERVER);
  const adapter = new CodexAdapter(), heard: AgentEvent[] = [];
  const { program } = adapter;
  program.line = async () => ({ exe: process.execPath, args: [script, how], env: {} }) as never;
  program.able = async () => ({ settings: [], closed: [], forks: { point: true, whole: true, brief: true } });
  program.run = async (args: string[]) => ({ code: 0, out: args[0] === 'mcp' ? '[]' : '', late: false });
  return { adapter, heard, options: { folder: join(root, 'project'), model: '', effort: null, instructions: '', hands: true, sandbox: 'project', resume: null, office: { url: 'http://127.0.0.1:1', token: 'x' }, onEvent: (event) => heard.push(event), onAsk: async () => false } };
}
const preparing = (heard: AgentEvent[]): boolean[] => heard.flatMap((one) => (one.type === 'preparing' ? [one.on] : []));

describe('Codex', () => {
  it('that answers late is used, and tells meanwhile what it does', async () => {
    const { adapter, options, heard } = codex('late');
    const session = await adapter.open(options);
    expect(session.id).toBe('t');
    expect(preparing(heard)).toEqual([true, false]);
    await session.close();
    expect(PREPARE_MOST).toBeGreaterThanOrEqual(10 * 60_000);
  });

  it.each([['error', /CreateRestrictedToken failed: 87/], ['code', /setup refresh failed/], ['gone', /ended by itself \(code 7\)/]])('that really fails (%s) is a fault at once, with its own words and a way on', async (how, words) => {
    const { adapter, options } = codex(how);
    const from = Date.now();
    const error = await adapter.open(options).then(() => null, (one: Error & { reason: string }) => one);
    expect(Date.now() - from).toBeLessThan(5000);
    expect(error).toMatchObject({ reason: 'sandbox' });
    expect(error!.message).toMatch(words);
    expect(error!.message).toMatch(/tried again.*another tool/);
    expect(error!.message).not.toMatch(/does not start on this computer/);
  });

  it('stops at once while it gets ready, and leaves no program behind', async () => {
    const { adapter, options, heard } = codex('never');
    const stop = new AbortController();
    const end = reason(adapter.open({ ...options, signal: stop.signal }));
    await until(() => preparing(heard).length === 1);
    const from = Date.now();
    stop.abort();
    expect(await end).toBe('stopped');
    expect(Date.now() - from).toBeLessThan(3500);
    expect(preparing(heard)).toEqual([true, false]);
  });
});

describe('the office', () => {
  const at = async (prepares: number, heard: string[]): Promise<Office> => {
    const o = await office({ PM: () => {}, Dev: (agent) => { heard.push(agent.text); agent.say('done'); } });
    o.adapter.prepares = prepares;
    return o;
  };
  const ended = (o: Office) => o.log.filter((one) => one.type === 'turn-ended').map((one) => one.data['reason']);

  it('shows it, and does not take it for silence', async () => {
    const heard: string[] = [];
    const o = await at(900, heard);
    o.engine.send(o.chat, o.ids['Dev']!, 'go');
    await until(() => Boolean(o.engine.state().works[0]?.preparing));
    expect(o.engine.state().works[0]!.preparing).toBe(o.clock.now);
    // more than the ten minutes of silence, in steps that are no sleep of the computer
    for (let i = 0; i < 14; i++) { o.clock.now += 55_000; await later(30); }
    expect(ended(o)).toEqual([]);
    await until(() => ended(o).length === 1);
    expect([ended(o), heard]).toEqual([['completed'], ['go']]);
    expect(o.engine.state().works).toEqual([]);
  });

  it('stops it at once, and the next message begins anew', async () => {
    const heard: string[] = [];
    const o = await at(60_000, heard);
    o.engine.send(o.chat, o.ids['Dev']!, 'go');
    await until(() => Boolean(o.engine.state().works[0]?.preparing));
    const from = Date.now();
    await o.engine.stopEmployee({ projectId: o.home, id: o.ids['Dev']! });
    expect(Date.now() - from).toBeLessThan(1000);
    expect(ended(o)).toEqual(['stopped']);
    expect(o.adapter.live).toBe(0);
    o.adapter.prepares = 0;
    o.engine.send(o.chat, o.ids['Dev']!, 'again');
    await until(() => heard.length === 1);
  });

  it('takes a word that is said meanwhile along, and does not begin again for it', async () => {
    const heard: string[] = [];
    const o = await at(700, heard);
    o.engine.send(o.chat, o.ids['Dev']!, 'go');
    await until(() => Boolean(o.engine.state().works[0]?.preparing));
    o.engine.send(o.chat, o.ids['Dev']!, 'and blue');
    await o.engine.sendNow(o.engine.state().queue[0]!.id);
    await until(() => heard.length === 1);
    expect(heard[0]).toMatch(/^go\n\n[\s\S]*and blue/);
    expect(o.adapter.opened).toHaveLength(1);
  });

  it('two people in one folder both get to work', async () => {
    const heard: string[] = [];
    const o = await at(200, heard);
    const other = o.engine.saveEmployee(o.home, person('Dev', 'ask')).id;
    for (const id of [o.ids['Dev']!, other]) o.engine.send(o.chat, id, 'look');
    await until(() => heard.length === 2);
  });
});
