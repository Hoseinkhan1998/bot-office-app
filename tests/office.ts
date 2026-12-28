// A small office with scripted people, shared by the engine's tests.
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach } from 'vitest';
import { FakeAdapter, type FakeAgent } from '../src/engine/adapters/fake';
import { Engine, type EngineOptions } from '../src/engine/engine';
import type { Approval, Employee, EmployeeInput, EngineEvent, Level, Task, TaskKind, Team, Who } from '../src/shared/engine-types';

export type Role = (agent: FakeAgent) => Promise<void> | void;
export interface Office {
  engine: Engine; adapter: FakeAdapter; folder: string; file: string; /** Its project. */ home: string; chat: string; log: EngineEvent[]; clock: { now: number };
  roles: Record<string, Role>; ids: Record<string, string>; extra: Partial<EngineOptions>;
}

export let root = '';
const open: Office[] = [];
/**
 * `rmSync` does not try again when a folder is in use, whatever `maxRetries` says (Node 22), so one glance of a virus scanner
 * was enough to fail a test. What is held for longer is written down with everybody who could hold it, and fails.
 */
async function empty(folder: string): Promise<void> {
  const from = performance.now();
  let who = '';
  for (;;) {
    try { rmSync(folder, { recursive: true, force: true }); break; } catch (error) {
      const waited = performance.now() - from;
      if (waited > 1000 && !who && process.platform === 'win32') who = execFileSync('powershell.exe', ['-NoProfile', '-Command', 'Get-CimInstance Win32_Process | Where-Object { $_.CreationDate -gt (Get-Date).AddMinutes(-3) } | ForEach-Object { "$($_.ProcessId) of $($_.ParentProcessId) $($_.Name)" }'], { encoding: 'utf8' });
      if (waited > 10_000) throw new Error(`${(error as Error).message}\nStarted in the last minutes:\n${who}`);
      await new Promise((done) => setTimeout(done, 20));
    }
  }
  if (who) appendFileSync('out/busy.txt', `${folder} was held for ${Math.round(performance.now() - from)} ms\n${who}\n`);
}
beforeEach(() => {
  // not under Temp: the engine refuses projects there
  root = resolve('out/tests', `${process.pid}-${Math.random().toString(36).slice(2)}`);
  mkdirSync(join(root, 'project'), { recursive: true });
});
afterEach(async () => {
  for (const office of open.splice(0)) await office.engine.close();
  await empty(root);
});

export const person = (name: string, level: Level = 'ask', extra: Partial<EmployeeInput> = {}): EmployeeInput =>
  ({ name, title: name, job: '', provider: 'fake', model: name === 'PM' ? 'pm' : 'fake', effort: null, level, approver: 'ceo', extra: name, ...extra });

export async function office(roles: Record<string, Role>, levels: Record<string, Level> = {}, old?: Office, extra: Partial<EngineOptions> = old?.extra ?? {}): Promise<Office> {
  const adapter = old?.adapter ?? new FakeAdapter(async (agent) => {
    const name = /You are (\w+),/.exec(agent.instructions)?.[1] ?? 'Approver';
    await current.roles[name]?.(agent);
  });
  const clock = old?.clock ?? { now: 1_000_000 };
  const file = join(root, 'office.sqlite');
  const engine = await Engine.start({ file, adapters: { fake: adapter }, now: () => clock.now, tick: 20, ...extra });
  const current: Office = { engine, adapter, folder: join(root, 'project'), file, home: old?.home ?? '', chat: old?.chat ?? '', log: [], clock, roles, ids: old?.ids ?? {}, extra };
  engine.subscribe((event) => current.log.push(event));
  if (!old) {
    current.home = engine.addProject(current.folder).id;
    engine.saveEmployee(current.home, { ...person('PM', 'read'), id: 'pm' });
    for (const name of Object.keys(roles)) {
      if (name !== 'PM' && name !== 'Approver') current.ids[name] = engine.saveEmployee(current.home, person(name, levels[name])).id;
    }
    engine.setRoutes(current.home, Object.values(current.ids).map((to) => ({ from: 'pm', to })));
    current.chat = engine.newConversation(current.home, '').id;
  }
  open.push(current);
  return current;
}

/** The limit only ends what never comes. The whole run beside other work is many times slower than one file alone. */
export async function until(what: () => boolean, ms = 60_000): Promise<void> {
  const start = Date.now();
  while (!what()) {
    if (Date.now() - start > ms) throw new Error(`Timed out waiting for: ${what.toString()}`);
    await new Promise((done) => setTimeout(done, 5));
  }
}
/** The people, lines and sites of the project of the office. */
export const team = (o: Office, projectId = o.home): Team => o.engine.state().teams[projectId]!;
export const who = (o: Office, id: string, projectId = o.home): Who => ({ projectId, id });
export const named = (o: Office, name: string, projectId = o.home): Employee => team(o, projectId).employees.find((one) => one.name === name)!;
/** What the form sends for somebody who is there. */
export const formOf = (o: Office, name: string, projectId = o.home): EmployeeInput => { const { activity: _a, taskId: _t, removed: _r, projectId: _p, ...input } = named(o, name, projectId) as Team['employees'][number]; return input; };
/** A second project with a copy of the same team. */
export const beside = (o: Office, folder: string): string => { mkdirSync(folder, { recursive: true }); return o.engine.addProject(folder, { from: o.home, alone: false, free: true }).id; };
export const quiet = (o: Office) => until(() => Object.values(o.engine.state().teams).flatMap((one) => one.employees).every((employee) => employee.activity !== 'thinking' && !employee.taskId) && o.adapter.live <= 1);
export const task = (o: Office, id = 'T1'): Task => o.engine.tasks().find((item) => item.id === id)!;
export const give = (agent: FakeAgent, to: string, kind: TaskKind = 'code', extra: object = {}) =>
  agent.tool('assign_task', { to, title: 'work', brief: 'do it', acceptance_criteria: ['works'], why: 'fits', kind, ...extra });
export const done = (agent: FakeAgent, extra: object = {}) => agent.tool('submit_report', { status: 'done', verdict: 'pass', summary: 'finished', ...extra });
/** A PM that hands out work on the first message and accepts whatever comes back. */
export const simplePm = (first: Role): Role => async (agent) => {
  if (agent.history.length === 1) return first(agent);
  for (const [, id] of agent.text.matchAll(/^(T\d+) ".*: reported/gm)) await agent.tool('review_result', { task_id: id, decision: 'accept' });
  agent.say('final answer');
};
export const pending = (o: Office) => o.engine.state().approvals.filter((approval) => approval.status === 'pending');
/** Every request there ever was, also answered ones; the window gets only those that wait. */
export const asked = (file: string): Approval[] => {
  const db = new DatabaseSync(file, { readOnly: true });
  try { return db.prepare('SELECT data FROM approvals ORDER BY rowid').all().map((row) => JSON.parse(row['data'] as string) as Approval); } finally { db.close(); }
};
