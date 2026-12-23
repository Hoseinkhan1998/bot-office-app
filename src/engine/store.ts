import { DatabaseSync } from 'node:sqlite';
import type { Approval, Conversation, Employee, EngineEvent, Project, Question, Route, Settings, Task } from '../shared/engine-types';

/** Each entry runs once, in order. Never edit a released one; add another. */
const MIGRATIONS = [
  `CREATE TABLE employees (id TEXT PRIMARY KEY, data TEXT NOT NULL);
   CREATE TABLE routes ("from" TEXT NOT NULL, "to" TEXT NOT NULL, PRIMARY KEY ("from", "to"));
   CREATE TABLE projects (id TEXT PRIMARY KEY, data TEXT NOT NULL);
   CREATE TABLE conversations (id TEXT PRIMARY KEY, data TEXT NOT NULL);
   CREATE TABLE tasks (id TEXT PRIMARY KEY, data TEXT NOT NULL);
   CREATE TABLE approvals (id TEXT PRIMARY KEY, data TEXT NOT NULL);
   CREATE TABLE questions (id TEXT PRIMARY KEY, data TEXT NOT NULL);
   CREATE TABLE sessions (key TEXT PRIMARY KEY, provider TEXT NOT NULL, native TEXT NOT NULL);
   CREATE TABLE settings (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL);
   CREATE TABLE events (
     seq INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, type TEXT NOT NULL,
     conversation TEXT, employee TEXT, task TEXT, simulated INTEGER NOT NULL, data TEXT NOT NULL);
   CREATE INDEX events_conversation ON events (conversation, seq);
   CREATE INDEX events_task ON events (task, seq);
   CREATE TRIGGER events_keep BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT, 'the event log is append-only'); END;
   CREATE TRIGGER events_stay BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT, 'the event log is append-only'); END;`,
];

/** What the engine also remembers about a task and does not show. */
export interface StoredTask extends Task {
  /** The assigner has been told how it ended. */
  delivered: boolean;
  /** The assigner's own task, when an employee and not the PM handed this out. */
  parent: string | null;
  /** The assigner gave up on it, so nothing waits for it any more. */
  abandoned?: boolean;
}
export interface StoredQuestion extends Question { conversationId: string }

interface Kinds {
  employees: Employee;
  projects: Project;
  conversations: Conversation;
  tasks: StoredTask;
  approvals: Approval;
  questions: StoredQuestion;
}

export class Store {
  private readonly db: DatabaseSync;

  constructor(file: string) {
    this.db = new DatabaseSync(file);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 2000;');
    const { user_version: version } = this.db.prepare('PRAGMA user_version').get() as { user_version: number };
    if (version > MIGRATIONS.length) throw new Error('This data was made by a newer version of Bot Office.');
    for (let i = version; i < MIGRATIONS.length; i++) {
      this.db.exec(`BEGIN; ${MIGRATIONS[i]} PRAGMA user_version = ${i + 1}; COMMIT;`);
    }
  }

  all<K extends keyof Kinds>(kind: K): Kinds[K][] {
    return this.db.prepare(`SELECT data FROM ${kind} ORDER BY rowid`).all().map((row) => JSON.parse(row['data'] as string) as Kinds[K]);
  }

  get<K extends keyof Kinds>(kind: K, id: string): Kinds[K] | undefined {
    const row = this.db.prepare(`SELECT data FROM ${kind} WHERE id = ?`).get(id);
    return row && (JSON.parse(row['data'] as string) as Kinds[K]);
  }

  put<K extends keyof Kinds>(kind: K, value: Kinds[K]): void {
    this.db.prepare(`INSERT INTO ${kind} (id, data) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET data = excluded.data`).run(value.id, JSON.stringify(value));
  }

  remove(kind: 'projects', id: string): void {
    this.db.prepare(`DELETE FROM ${kind} WHERE id = ?`).run(id);
  }

  routes(): Route[] {
    return this.db.prepare('SELECT "from", "to" FROM routes ORDER BY rowid').all() as unknown as Route[];
  }

  setRoutes(routes: Route[]): void {
    this.db.exec('BEGIN; DELETE FROM routes;');
    const insert = this.db.prepare('INSERT OR IGNORE INTO routes ("from", "to") VALUES (?, ?)');
    for (const route of routes) insert.run(route.from, route.to);
    this.db.exec('COMMIT');
  }

  session(key: string): { provider: string; native: string } | undefined {
    return this.db.prepare('SELECT provider, native FROM sessions WHERE key = ?').get(key) as { provider: string; native: string } | undefined;
  }

  setSession(key: string, provider: string, native: string): void {
    this.db.prepare('INSERT INTO sessions VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET provider = excluded.provider, native = excluded.native').run(key, provider, native);
  }

  settings(): Partial<Settings> {
    const row = this.db.prepare('SELECT data FROM settings').get();
    return row ? (JSON.parse(row['data'] as string) as Partial<Settings>) : {};
  }

  setSettings(settings: Settings): void {
    this.db.prepare('INSERT INTO settings VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET data = excluded.data').run(JSON.stringify(settings));
  }

  log(event: EngineEvent): number {
    const { lastInsertRowid } = this.db
      .prepare('INSERT INTO events (at, type, conversation, employee, task, simulated, data) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(event.at, event.type, event.conversationId, event.employeeId, event.taskId, event.simulated ? 1 : 0, JSON.stringify(event.data));
    return Number(lastInsertRowid);
  }

  /** The newest `limit` matching rows, oldest first. */
  events(filter: { conversationId?: string; taskId?: string; type?: string; after?: number; limit?: number }): EngineEvent[] {
    const rows = this.db
      .prepare(`SELECT * FROM events WHERE seq > ? AND (? IS NULL OR conversation = ?) AND (? IS NULL OR task = ?) AND (? IS NULL OR type = ?) ORDER BY seq DESC LIMIT ?`)
      .all(
        filter.after ?? 0, filter.conversationId ?? null, filter.conversationId ?? null, filter.taskId ?? null, filter.taskId ?? null,
        filter.type ?? null, filter.type ?? null, Math.min(filter.limit ?? 1000, 5000));
    return rows.reverse().map((row) => ({
      seq: row['seq'] as number, at: row['at'] as number, type: row['type'] as string,
      conversationId: row['conversation'] as string | null, employeeId: row['employee'] as string | null, taskId: row['task'] as string | null,
      simulated: row['simulated'] === 1, data: JSON.parse(row['data'] as string) as Record<string, unknown>,
    }));
  }

  close(): void {
    this.db.close();
  }
}
