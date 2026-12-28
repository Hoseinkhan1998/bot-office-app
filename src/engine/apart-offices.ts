// The step from one office for all projects to one for each. It runs once, inside the transaction of its migration.
import { closeSync, existsSync, fsyncSync, openSync, renameSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { CEO, NOWHERE, PM, type Employee } from '../shared/engine-types';
import { Problem } from '../shared/problem';

/** So long the copy stays after a step that went well. */
export const COPY_STAYS = 30 * 24 * 60 * 60 * 1000;

/** Beside the data itself. */
export const copyName = (file: string): string => file.replace(/(\.\w+)?$/, (end) => `-before-1.8${end}`);

/** A whole, closed copy with everything the write-ahead log still holds. Without it nothing is changed. */
export function copyBefore(db: DatabaseSync, file: string): string {
  const copy = copyName(file), fresh = `${copy}.new`;
  try {
    rmSync(fresh, { force: true });
    db.prepare('VACUUM INTO ?').run(fresh);
    const there = new DatabaseSync(fresh, { readOnly: true });
    try {
      const version = (one: DatabaseSync): unknown => one.prepare('PRAGMA user_version').get()!['user_version'];
      if (version(there) !== version(db)) throw new Error('The copy is not complete.');
    } finally { there.close(); }
    const held = openSync(fresh, 'r+');
    try { fsyncSync(held); } finally { closeSync(held); }
    renameSync(fresh, copy);
    return copy;
  } catch (error) {
    try { rmSync(fresh, { force: true }); } catch { /* it is no use to anybody */ }
    throw new Problem('no-copy', `The data could not be copied before the update, so nothing was changed: ${(error as Error).message}`, { path: copy });
  }
}

/** Takes the copy away once it is old enough. Says when it was made and until when it stays, if it is still there. The step itself is done when this runs. */
export function dropCopy(db: DatabaseSync, file: string, now: number): { at: number; until: number } | null {
  const copy = copyName(file);
  if (!existsSync(copy)) return null;
  const step = db.prepare("SELECT at, data FROM events WHERE type = 'own-offices' ORDER BY seq DESC LIMIT 1").get() as { at: number; data: string } | undefined;
  // a file of this name that the step did not make is not ours
  if (!step || (JSON.parse(step.data) as { copy: string | null }).copy === null) return null;
  const left = { at: step.at, until: step.at + COPY_STAYS };
  if (now < left.until) return left;
  try { rmSync(copy); return null; } catch { return left; /* the next start tries again */ }
}

type Old = Omit<Employee, 'projectId'> & { projects?: string[] | null };

/** Every project gets the whole team of today, as far as it might work there, so that nothing is different on the first day. */
export function apartOffices(db: DatabaseSync, copy: string | null): void {
  db.exec(`CREATE TABLE people (project TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (project, id));
    CREATE TABLE lines (project TEXT NOT NULL, "from" TEXT NOT NULL, "to" TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (project, "from", "to"));
    CREATE TABLE away (id TEXT PRIMARY KEY, data TEXT NOT NULL);`);
  const read = <T>(sql: string): T[] => db.prepare(sql).all().map((row) => JSON.parse(row['data'] as string) as T);
  const kept = (key: string): string | undefined => db.prepare('SELECT data FROM kept WHERE key = ?').get(key)?.['data'] as string | undefined;
  const team = read<Old>('SELECT data FROM employees ORDER BY rowid');
  const routes = db.prepare('SELECT "from", "to", data FROM routes ORDER BY rowid').all() as { from: string; to: string; data: string }[];
  const projects = read<{ id: string }>('SELECT data FROM projects ORDER BY rowid').map((one) => one.id);
  const chats = new Map(read<{ id: string; projectId: string }>('SELECT data FROM conversations').map((one) => [one.id, one.projectId]));

  // whoever left a trace in a project keeps the name there
  const seen = new Set<string>(), busy = new Set<string>();
  for (const { projectId, from, to, status } of read<{ projectId: string; from: string; to: string; status: string }>('SELECT data FROM tasks')) {
    seen.add(`${projectId} ${from}`).add(`${projectId} ${to}`);
    if (['waiting', 'running', 'returned'].includes(status)) busy.add(`${projectId} ${to}`);
  }
  for (const row of db.prepare('SELECT DISTINCT conversation, employee FROM events WHERE conversation IS NOT NULL AND employee IS NOT NULL').all()) seen.add(`${chats.get(row['conversation'] as string)} ${row['employee'] as string}`);
  for (const { conversationId, to } of JSON.parse(kept('queue') ?? '[]') as { conversationId: string; to: string }[]) busy.add(`${chats.get(conversationId)} ${to}`);

  const settings = db.prepare('SELECT data FROM settings').get()?.['data'] as string | undefined;
  const { places = [], ...rest } = JSON.parse(settings ?? '{}') as { places?: { id: string }[] };
  if (settings) db.prepare('UPDATE settings SET data = ?').run(JSON.stringify(rest));
  const sites = kept('sites');

  const here = projects.length ? projects : [NOWHERE];
  const may = (one: Old, project: string): boolean => one.id === PM || !one.projects || project === NOWHERE || one.projects.includes(project);
  const person = db.prepare('INSERT INTO people VALUES (?, ?, ?)'), line = db.prepare('INSERT INTO lines VALUES (?, ?, ?, ?)'), keep = db.prepare('INSERT INTO kept VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET data = excluded.data');
  for (const project of new Set([...here, ...chats.values()])) {
    const known = here.includes(project);
    // whoever might work in no project any more is still there, only without lines
    const lost = (one: Old): boolean => !here.some((other) => may(one, other));
    const stays = new Set(!known ? [] : team.filter((one) => !one.removed && (may(one, project) || lost(one) || busy.has(`${project} ${one.id}`))).map((one) => one.id));
    for (const { projects: _p, ...one } of team) {
      if (!stays.has(one.id) && !(seen.has(`${project} ${one.id}`))) continue;
      person.run(project, one.id, JSON.stringify({ ...one, projectId: project, removed: !stays.has(one.id), approver: stays.has(one.approver) ? one.approver : CEO }));
    }
    if (!known) continue;
    const lined = new Set(team.filter((one) => !one.removed && may(one, project)).map((one) => one.id));
    for (const { from, to, data } of routes) if (lined.has(from) && lined.has(to)) line.run(project, from, to, data);
    const cards = places.filter((one) => stays.has(one.id));
    if (cards.length) keep.run(`cards ${project}`, JSON.stringify(cards));
    if (sites) keep.run(`sites ${project}`, sites);
  }
  db.exec(`DELETE FROM kept WHERE key = 'sites'; DROP TABLE employees; DROP TABLE routes;`);
  db.prepare('INSERT INTO events (at, type, conversation, employee, task, simulated, data) VALUES (?, ?, NULL, NULL, NULL, 0, ?)').run(Date.now(), 'own-offices', JSON.stringify({ copy }));
}

