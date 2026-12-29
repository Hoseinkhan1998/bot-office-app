import { DatabaseSync } from 'node:sqlite';
import type { Approval, Attachment, Conversation, Course, CourseHead, Employee, EngineEvent, FileDiff, Note, Project, Question, Queued, Route, Settings, Task, Who } from '../shared/engine-types';
import type { Proposal } from '../shared/hiring';
import type { FileStep } from './places';
import { lineOf } from '../shared/flow';
import { apartOffices, copyBefore, dropCopy } from './apart-offices';

/** Each entry runs once, in order. Never edit a released one; add another. */
export const MIGRATIONS: (string | ((db: DatabaseSync, copy: string | null) => void))[] = [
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
  `UPDATE employees SET data = json_set(data, '$.role', CASE id WHEN 'pm' THEN 'pm' ELSE 'developer' END, '$.desk', NULL, '$.projects', NULL,
     '$.look', json('{"color":"#19b3a3","antenna":"ball","headphones":"cups","face":"happy","glasses":false,"star":false,"bowtie":false}'));
   UPDATE employees SET data = json_set(data, '$.look', json('{"color":"#f7bd1c","antenna":"ball","headphones":"cups","face":"happy","glasses":true,"star":false,"bowtie":false}')) WHERE id = 'pm';
   UPDATE tasks SET data = json_set(data, '$.cause', NULL);
   CREATE TABLE attachments (id TEXT PRIMARY KEY, name TEXT NOT NULL, mime TEXT NOT NULL, data TEXT NOT NULL);
   CREATE TABLE files (task TEXT NOT NULL, path TEXT NOT NULL, before TEXT, after TEXT, hidden INTEGER NOT NULL, PRIMARY KEY (task, path));`,
  `CREATE TABLE notes (id INTEGER PRIMARY KEY, conversation TEXT NOT NULL, text TEXT NOT NULL);
   CREATE TABLE walled (project TEXT NOT NULL, command TEXT NOT NULL, PRIMARY KEY (project, command));`,
  `ALTER TABLE routes ADD COLUMN data TEXT NOT NULL DEFAULT '{}';`,
  `CREATE TABLE places (id TEXT PRIMARY KEY, data TEXT NOT NULL);`,
  `CREATE TABLE memory (id TEXT PRIMARY KEY, data TEXT NOT NULL);`,
  // three was the old default, and too few once people work in several projects
  `CREATE TABLE kept (key TEXT PRIMARY KEY, data TEXT NOT NULL);
   UPDATE settings SET data = json_set(data, '$.maxAgents', 6) WHERE json_extract(data, '$.maxAgents') = 3;
   UPDATE conversations SET data = json_set(data, '$.lastAt', coalesce((SELECT max(at) FROM events WHERE conversation = conversations.id AND type = 'message'), json_extract(data, '$.createdAt')));`,
  `UPDATE conversations SET data = json_set(data, '$.askedAt', coalesce((SELECT max(at) FROM events WHERE conversation = conversations.id AND type = 'message' AND json_extract(data, '$.from') = 'ceo'), json_extract(data, '$.createdAt')));`,
  // apart from the event log, which can never be changed: these are long, and nobody but the CEO ever reads them
  `CREATE TABLE courses (id TEXT PRIMARY KEY, key TEXT NOT NULL, conversation TEXT NOT NULL, task TEXT, simulated INTEGER NOT NULL, ended INTEGER NOT NULL, head TEXT NOT NULL, parts TEXT NOT NULL);
   CREATE INDEX courses_conversation ON courses (conversation);
   CREATE INDEX courses_task ON courses (task);
   CREATE INDEX courses_key ON courses (key);`,
  apartOffices,
  `CREATE TABLE proposals (id TEXT PRIMARY KEY, data TEXT NOT NULL);`,
];
/** Before this one the data is copied. */
const COPIED = MIGRATIONS.indexOf(apartOffices);

/** What the engine also remembers about a task and does not show. */
export interface StoredTask extends Task {
  /** The assigner has been told how it ended. */
  delivered: boolean;
  /** The assigner's own task, when an employee and not the PM handed this out. */
  parent: string | null;
  /** The assigner gave up on it, so nothing waits for it any more. */
  abandoned?: boolean;
  /** The lines as they were when it started; work under way keeps them. */
  rules?: Route[];
  /** The first task of the chain it belongs to; missing for older tasks. */
  chain?: string;
  /** Who hands it over now: the assigner, or whoever finished the step before. */
  sender?: string;
  /** That hand-over has happened. */
  handed?: boolean;
  /** What to say instead of the brief when it comes again. */
  word?: string | null;
  /** False from the end of the work until its lines were looked at. */
  passed?: boolean;
  /** Where its result went along lines. */
  onward?: string[];
  /** On the first task: how often each line has sent work to someone who already had it. */
  fired?: Record<string, number>;
  /** The CEO's yes this hand-over waits for. */
  gate?: string | null;
  /** What the assigner wants from those who come after in the drawing. */
  forNext?: string;
  /** On the first task: the user wants it done beside others, so it gets a copy of the project. */
  separate?: boolean;
  /** What was refused and still stands in the way. */
  walls?: string[];
  /** Only a talk: nothing was changed and nothing ran, so it is no report. */
  quiet?: boolean;
  /** The attached pictures that go with a direct message, until it is answered. */
  pictures?: string[];
  /** The text of the skills that go with the brief. */
  given?: string;
  /** How often another way was tried since, without changing a file. */
  detours?: number;
  /** It read something from the internet, so its commands are looked at more closely. */
  online?: boolean;
}

/** A copy of a project that belongs to one task and everything that grows out of it. Gone from here once the work is joined. */
export interface Place {
  /** The first task. */
  id: string;
  projectId: string;
  folder: string;
  /** The snapshot it started from. */
  base: string;
  since: number;
  /** `making` and `leaving` are only seen after a crash. */
  state: 'making' | 'open' | 'joining' | 'leaving';
  /** Files being written now, to finish or take back after a crash: into the project, or into the copy after a clash. */
  writing: { into: 'project' | 'copy'; steps: FileStep[]; base: string } | null;
  /** How often somebody else changed a file in the middle of the join. */
  tries: number;
}

export interface StoredConversation extends Conversation {
  /** A mark of the notes the PM of this conversation has read. */
  known?: string;
  /** When the last answer came, and until when the CEO has seen everything. */
  answered?: number;
  seen?: number;
  trouble?: boolean;
  /** Attached files and folders of chosen skills: whoever works in this conversation may read them. */
  opened?: string[];
  /** The CEO marked it as unread. */
  marked?: true;
  /** It has its name for good: typed by the CEO, or given once by whoever answers here. */
  named?: true;
  /** It went into the archive together with this chat above it. */
  along?: string;
  /** Finished work of the conversation it was forked from. It is shown here and belongs there. */
  shared?: { tasks: string[]; courses: string[] };
}

/**
 * What is left of a deleted conversation as long as a fork comes from it, near or far: not one word of it and no name, only
 * which turns there were and in which session of a tool, so that whoever speaks in the fork for the first time still finds
 * their memory. Its key has no space or colon in it, so that it does not go with the rest.
 */
export interface Stone {
  from?: Conversation['from'];
  out?: boolean;
  events: EngineEvent[];
  sessions: Record<string, { provider: string; native: string }>;
  /** What the office had told whom, by the key it was kept under. */
  told: Record<string, unknown>;
  /** Who read something from the internet there. */
  online: string[];
}

interface Kinds {
  projects: Project;
  /** Projects taken off the list, which come back with everything when their folder does. */
  away: Project;
  conversations: StoredConversation;
  tasks: StoredTask;
  approvals: Approval;
  questions: Question;
  proposals: Proposal;
  places: Place;
  memory: Note;
}

/** How names are put together in a key. */
const PARTS = /[ :@]/;
/** The name of an attached file, wherever it stands. */
const FILE = /\bF[0-9a-f]{10}\b/g;
const LOG_STAYS = `CREATE TRIGGER events_keep BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT, 'the event log is append-only'); END;
   CREATE TRIGGER events_stay BEFORE DELETE ON events BEGIN SELECT RAISE(ABORT, 'the event log is append-only'); END;`;

export class Store {
  private readonly db: DatabaseSync;
  /** Conversations and tasks that were deleted since the start. Nothing that comes late is written down for them. */
  private readonly dead = new Set<string>();

  /** Also a key with the name of one of them in it. */
  isDead(name: string | null | undefined): boolean {
    return this.dead.size > 0 && !!name && (this.dead.has(name) || name.split(PARTS).some((part) => this.dead.has(part)));
  }

  /**
   * Everything of these conversations, so that no word of them is in the file any more. What a fork still shows, `needed`, stays
   * until a later call no longer names it. Gives back the names of attached files that nothing shows any more, `drafts` among them. Inside `together`.
   */
  wipe(gone: string[], needed: { tasks: string[]; courses: string[] }, drafts: string[]): string[] {
    const ids = JSON.stringify(gone), tasks = JSON.stringify(needed.tasks), courses = JSON.stringify(needed.courses);
    const IDS = '(SELECT value FROM json_each(?))';
    const theirs = this.db.prepare(`SELECT id FROM tasks WHERE json_extract(data, '$.conversationId') IN ${IDS}`).all(ids).map((row) => row['id'] as string);
    const kept = new Set(needed.tasks), over = theirs.filter((id) => !kept.has(id)), done = JSON.stringify(over), all = JSON.stringify(theirs);
    const names = new Set(drafts);
    this.keep('numbers', { T: this.highest('T'), P: this.highest('P') });
    const doomed = `conversation IN ${IDS} AND (task IS NULL OR task NOT IN ${IDS})`;
    const read = (sql: string, ...values: string[]): void => { for (const row of this.db.prepare(sql).iterate(...values)) for (const [name] of String(row['data']).matchAll(FILE)) names.add(name); };
    read(`SELECT data FROM events WHERE ${doomed}`, ids, tasks);
    read(`SELECT data FROM tasks WHERE id IN ${IDS}`, done);
    read(`SELECT data FROM conversations WHERE id IN ${IDS}`, ids);
    read(`SELECT data FROM kept WHERE key = 'queue'`);
    read(`SELECT data FROM questions UNION ALL SELECT data FROM proposals`);

    this.db.exec('DROP TRIGGER events_keep; DROP TRIGGER events_stay;');
    this.db.prepare(`DELETE FROM events WHERE ${doomed}`).run(ids, tasks);
    this.db.prepare(`DELETE FROM events WHERE task IN ${IDS}`).run(done);
    // the line of a fork that says where it comes from
    this.db.prepare(`UPDATE events SET data = json_set(data, '$.title', NULL) WHERE type = 'forked' AND json_extract(data, '$.from') IN ${IDS}`).run(ids);
    this.db.exec(LOG_STAYS);
    this.db.prepare(`DELETE FROM approvals WHERE json_extract(data, '$.conversationId') IN ${IDS} OR json_extract(data, '$.taskId') IN ${IDS}`).run(ids, all);
    for (const kind of ['questions', 'proposals']) this.db.prepare(`DELETE FROM ${kind} WHERE json_extract(data, '$.conversationId') IN ${IDS}`).run(ids);
    this.db.prepare(`DELETE FROM courses WHERE conversation IN ${IDS} AND id NOT IN ${IDS} AND (task IS NULL OR task NOT IN ${IDS})`).run(ids, courses, tasks);
    this.db.prepare(`DELETE FROM files WHERE task IN ${IDS}`).run(done);
    this.db.prepare(`DELETE FROM tasks WHERE id IN ${IDS}`).run(done);
    // hints for the project that nobody can tell apart by chat, and a command can hold words of one. The worst is that one is stopped once more.
    this.db.prepare(`DELETE FROM walled WHERE project IN (SELECT json_extract(data, '$.projectId') FROM conversations WHERE id IN ${IDS})`).run(ids);
    this.db.prepare(`DELETE FROM conversations WHERE id IN ${IDS}`).run(ids);
    // a task that stays stands alone now, and nothing goes on from it
    const there = this.db.prepare('SELECT 1 FROM tasks WHERE id = ?');
    for (const id of theirs) {
      const task = kept.has(id) && this.get('tasks', id);
      if (!task) continue;
      const is = (other: string | null | undefined): boolean => !!other && there.get(other) !== undefined;
      const alone: StoredTask = { ...task, chain: is(task.chain) ? task.chain : undefined, parent: is(task.parent) ? task.parent : null, via: is(task.via) ? task.via : null, after: task.after.filter(is), gate: null, delivered: true, passed: undefined };
      this.db.prepare('UPDATE tasks SET data = ? WHERE id = ?').run(JSON.stringify(alone), id);
    }
    this.db.prepare(`UPDATE memory SET data = json_set(data, '$.taskId', NULL) WHERE json_extract(data, '$.taskId') IN ${IDS}`).run(done);
    // what is kept by a name that has one of theirs in it; nobody goes on with a finished task of a chat that is gone
    const mine = new Set([...gone, ...theirs]);
    for (const [table, key] of [['sessions', 'key'], ['kept', 'key'], ['notes', 'conversation']] as const) {
      const drop = this.db.prepare(`DELETE FROM ${table} WHERE ${key} = ?`);
      for (const row of this.db.prepare(`SELECT DISTINCT ${key} AS name FROM ${table}`).all()) if (String(row['name']).split(PARTS).some((part) => mine.has(part))) drop.run(row['name'] as string);
    }
    this.keep('queue', (this.kept<Queued[]>('queue') ?? []).filter((one) => !mine.has(one.conversationId)));

    if (names.size) for (const [table, other] of [['events', ''], ['tasks', ''], ['conversations', ''], ['kept', ` AND key <> 'shared-pictures'`]] as const) {
      for (const row of this.db.prepare(`SELECT data FROM ${table} WHERE data GLOB '*F[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]*'${other}`).iterate()) for (const [name] of String(row['data']).matchAll(FILE)) names.delete(name);
    }
    for (const name of names) this.detach(name);
    const lent = this.kept<string[]>('shared-pictures');
    if (lent) this.keep('shared-pictures', lent.filter((name) => !names.has(name)));
    return [...names];
  }

  /** The highest number a task of this kind ever had. Those of deleted ones do not come again. */
  highest(letter: 'T' | 'P'): number {
    const { most } = this.db.prepare('SELECT max(CAST(substr(id, 2) AS INTEGER)) AS most FROM tasks WHERE substr(id, 1, 1) = ?').get(letter) as { most: number | null };
    return Math.max(most ?? 0, this.kept<Record<string, number>>('numbers')?.[letter] ?? 0);
  }

  stone(id: string): Stone | undefined { return this.kept(`stone-${id}`); }
  putStone(id: string, stone: Stone): void { this.keep(`stone-${id}`, stone); }
  dropStone(id: string): void { this.unkeep(`stone-${id}`); }
  stones(): string[] { return this.db.prepare(`SELECT key FROM kept WHERE key GLOB 'stone-*'`).all().map((row) => String(row['key']).slice('stone-'.length)); }

  /** From here on they are dead; only once the whole step was kept. */
  bury(names: string[]): void { for (const name of names) this.dead.add(name); }
  /** Tasks that were handed out there. */
  tasksOf(conversations: string[]): string[] {
    return this.db.prepare(`SELECT id FROM tasks WHERE json_extract(data, '$.conversationId') IN (SELECT value FROM json_each(?))`).all(JSON.stringify(conversations)).map((row) => row['id'] as string);
  }

  constructor(private readonly file: string) {
    this.db = new DatabaseSync(file);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 2000; PRAGMA secure_delete = ON;');
    const { user_version: version } = this.db.prepare('PRAGMA user_version').get() as { user_version: number };
    if (version > MIGRATIONS.length) throw new Error('This data was made by a newer version of Bot Office.');
    try {
      const copy = version > 0 && version <= COPIED ? copyBefore(this.db, file) : null;
      for (let i = version; i < MIGRATIONS.length; i++) {
        this.together(() => {
          const step = MIGRATIONS[i]!;
          if (typeof step === 'string') this.db.exec(step); else step(this.db, copy);
          this.db.exec(`PRAGMA user_version = ${i + 1}`);
        });
      }
    } catch (error) { this.db.close(); throw error; }
  }

  all<K extends keyof Kinds>(kind: K): Kinds[K][] {
    return this.db.prepare(`SELECT data FROM ${kind} ORDER BY rowid`).all().map((row) => JSON.parse(row['data'] as string) as Kinds[K]);
  }

  /** Tasks in one of these states, all of one conversation, and what changed after a moment. */
  tasksIn(states: Task['status'][], conversation: string | null = null, since = Number.MAX_SAFE_INTEGER): StoredTask[] {
    return this.db.prepare(`SELECT data FROM tasks WHERE json_extract(data, '$.status') IN (SELECT value FROM json_each(?)) OR json_extract(data, '$.conversationId') = ? OR json_extract(data, '$.updatedAt') > ? ORDER BY rowid`)
      .all(JSON.stringify(states), conversation, since).map((row) => JSON.parse(row['data'] as string) as StoredTask);
  }

  pendingApprovals(): Approval[] {
    return this.db.prepare(`SELECT data FROM approvals WHERE json_extract(data, '$.status') = 'pending' ORDER BY rowid`).all().map((row) => JSON.parse(row['data'] as string) as Approval);
  }

  count(kind: keyof Kinds): number {
    return this.db.prepare(`SELECT count(*) AS n FROM ${kind}`).get()!['n'] as number;
  }

  get<K extends keyof Kinds>(kind: K, id: string): Kinds[K] | undefined {
    const row = this.db.prepare(`SELECT data FROM ${kind} WHERE id = ?`).get(id);
    return row && (JSON.parse(row['data'] as string) as Kinds[K]);
  }

  put<K extends keyof Kinds>(kind: K, value: Kinds[K]): void {
    if (this.isDead(value.id) || ('conversationId' in value && this.dead.has(String(value.conversationId)))) return;
    this.db.prepare(`INSERT INTO ${kind} (id, data) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET data = excluded.data`).run(value.id, JSON.stringify(value));
  }

  remove(kind: 'projects' | 'places' | 'away', id: string): void {
    this.db.prepare(`DELETE FROM ${kind} WHERE id = ?`).run(id);
  }

  /** Removes a note so that its text is in no file of ours any more. */
  forget(id: string): void {
    this.db.prepare('DELETE FROM memory WHERE id = ?').run(id);
    this.scrub();
  }

  /** Old pages are overwritten by `secure_delete`; the write-ahead log still has them until it is emptied. */
  scrub(): void {
    this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  }

  /** Everybody who works in this project or did. There is no way to somebody without a project. */
  people(projectId: string): Employee[] {
    return this.db.prepare('SELECT data FROM people WHERE project = ? ORDER BY rowid').all(projectId).map((row) => JSON.parse(row['data'] as string) as Employee);
  }

  person({ projectId, id }: Who): Employee | undefined {
    const row = this.db.prepare('SELECT data FROM people WHERE project = ? AND id = ?').get(projectId, id);
    return row && (JSON.parse(row['data'] as string) as Employee);
  }

  putPerson(person: Employee): void {
    this.db.prepare('INSERT INTO people VALUES (?, ?, ?) ON CONFLICT (project, id) DO UPDATE SET data = excluded.data').run(person.projectId, person.id, JSON.stringify(person));
  }

  /** The team that waited has a project now. */
  dropPeople(projectId: string): void {
    this.db.prepare('DELETE FROM people WHERE project = ?').run(projectId);
  }

  routes(projectId: string): Route[] {
    return this.db.prepare('SELECT "from", "to", data FROM lines WHERE project = ? ORDER BY rowid').all(projectId).map((row) => lineOf({ ...(JSON.parse(row['data'] as string) as Partial<Route>), from: row['from'] as string, to: row['to'] as string }));
  }

  setRoutes(projectId: string, routes: Route[]): void {
    this.together(() => {
      this.db.prepare('DELETE FROM lines WHERE project = ?').run(projectId);
      const insert = this.db.prepare('INSERT OR IGNORE INTO lines VALUES (?, ?, ?, ?)');
      for (const { from, to, ...rest } of routes) insert.run(projectId, from, to, JSON.stringify(rest));
    });
  }

  session(key: string): { provider: string; native: string } | undefined {
    return this.db.prepare('SELECT provider, native FROM sessions WHERE key = ?').get(key) as { provider: string; native: string } | undefined;
  }

  dropSession(key: string): void { this.db.prepare('DELETE FROM sessions WHERE key = ?').run(key); }

  setSession(key: string, provider: string, native: string): void {
    if (this.isDead(key)) return;
    this.db.prepare('INSERT INTO sessions VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET provider = excluded.provider, native = excluded.native').run(key, provider, native);
  }

  /** Something the PM hears with its next message, whenever that is. */
  addNote(conversation: string, text: string): void {
    if (this.isDead(conversation)) return;
    this.db.prepare('INSERT INTO notes (conversation, text) VALUES (?, ?)').run(conversation, text);
  }

  takeNotes(conversation: string): string[] {
    const found = this.db.prepare('SELECT text FROM notes WHERE conversation = ? ORDER BY id').all(conversation).map((row) => row['text'] as string);
    if (found.length) this.db.prepare('DELETE FROM notes WHERE conversation = ?').run(conversation);
    return found;
  }

  /** A command that a tool's own sandbox kept from working in this project. */
  addWalled(project: string, command: string): void {
    this.db.prepare('INSERT OR IGNORE INTO walled VALUES (?, ?)').run(project, command);
  }

  /** The newest ones, oldest first. */
  walled(project: string): string[] {
    return this.db.prepare('SELECT command FROM walled WHERE project = ? ORDER BY rowid DESC LIMIT 20').all(project).map((row) => row['command'] as string).reverse();
  }

  attach(id: string, file: Attachment): void {
    this.db.prepare('INSERT INTO attachments VALUES (?, ?, ?, ?) ON CONFLICT (id) DO NOTHING').run(id, file.name, file.mime, file.data);
  }

  detach(id: string): void {
    this.db.prepare('DELETE FROM attachments WHERE id = ?').run(id);
  }

  attachment(id: string): Attachment | null {
    return (this.db.prepare('SELECT name, mime, data FROM attachments WHERE id = ?').get(id) as Attachment | undefined) ?? null;
  }

  /** Keeps how a file was before the first round of a task and how it is after the last one. */
  putFile(task: string, file: FileDiff): void {
    if (this.isDead(task)) return;
    this.db.prepare('INSERT INTO files VALUES (?, ?, ?, ?, ?) ON CONFLICT (task, path) DO UPDATE SET after = excluded.after, hidden = max(hidden, excluded.hidden)')
      .run(task, file.path, file.before, file.after, file.hidden ? 1 : 0);
  }

  files(task: string): FileDiff[] {
    return this.db.prepare('SELECT * FROM files WHERE task = ? ORDER BY path').all(task).map((row) => ({
      path: row['path'] as string, before: row['before'] as string | null, after: row['after'] as string | null, hidden: row['hidden'] === 1,
    }));
  }

  putCourse({ key, simulated, parts, ...head }: Course): void {
    if (this.isDead(head.conversationId)) return;
    this.db.prepare('INSERT INTO courses VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET task = excluded.task, ended = excluded.ended, head = excluded.head, parts = excluded.parts')
      .run(head.id, key, head.conversationId, head.taskId, simulated ? 1 : 0, head.ended ? 1 : 0, JSON.stringify(head), JSON.stringify(parts));
  }

  /** Only the heads, so that a long conversation opens as quickly as before. */
  courses(conversation: string): CourseHead[] {
    return this.db.prepare('SELECT head FROM courses WHERE conversation = ? ORDER BY rowid').all(conversation).map((row) => JSON.parse(row['head'] as string) as CourseHead);
  }

  /** The heads of these. */
  coursesBy(ids: string[]): CourseHead[] {
    return this.db.prepare('SELECT head FROM courses WHERE id IN (SELECT value FROM json_each(?)) ORDER BY rowid').all(JSON.stringify(ids)).map((row) => JSON.parse(row['head'] as string) as CourseHead);
  }

  /** Whole ones: by its own name, of a task, or those that never ended. */
  course(by: { id: string } | { task: string } | { open: true }): Course[] {
    const [where, value] = 'id' in by ? ['id = ?', by.id] : 'task' in by ? ['task = ?', by.task] : ['ended = ?', 0];
    return this.db.prepare(`SELECT key, simulated, head, parts FROM courses WHERE ${where} ORDER BY rowid`).all(value!)
      .map((row) => ({ ...(JSON.parse(row['head'] as string) as CourseHead), key: row['key'] as string, simulated: row['simulated'] === 1, parts: JSON.parse(row['parts'] as string) as Course['parts'] }));
  }

  /** The last one of this person in this talk or on this task. */
  lastCourse(key: string): CourseHead | null {
    const row = this.db.prepare('SELECT head FROM courses WHERE key = ? ORDER BY rowid DESC LIMIT 1').get(key);
    return row ? (JSON.parse(row['head'] as string) as CourseHead) : null;
  }

  /** Conversations in which someone said this. */
  search(text: string): string[] {
    const like = `%${text.replace(/[\\%_]/g, '\\$&')}%`;
    return this.db.prepare(`SELECT DISTINCT conversation FROM events WHERE type = 'message' AND task IS NULL AND json_extract(data, '$.text') LIKE ? ESCAPE '\\'`).all(like).map((row) => row['conversation'] as string);
  }

  settings(): Partial<Settings> {
    const row = this.db.prepare('SELECT data FROM settings').get();
    return row ? (JSON.parse(row['data'] as string) as Partial<Settings>) : {};
  }

  setSettings(settings: Settings): void {
    this.db.prepare('INSERT INTO settings VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET data = excluded.data').run(JSON.stringify(settings));
  }

  dropCopy(now: number): ReturnType<typeof dropCopy> { return dropCopy(this.db, this.file, now); }

  /** Small things of the office itself that need no table of their own. */
  kept<T>(key: string): T | undefined {
    const row = this.db.prepare('SELECT data FROM kept WHERE key = ?').get(key);
    return row && (JSON.parse(row['data'] as string) as T);
  }

  keep(key: string, value: unknown): void {
    if (this.isDead(key)) return;
    this.db.prepare('INSERT INTO kept VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET data = excluded.data').run(key, JSON.stringify(value));
  }

  unkeep(key: string): void { this.db.prepare('DELETE FROM kept WHERE key = ?').run(key); }

  /** All of it or nothing. */
  together(work: () => void): void {
    if (this.db.isTransaction) return work();
    this.db.exec('BEGIN');
    try { work(); this.db.exec('COMMIT'); } catch (error) { if (this.db.isTransaction) this.db.exec('ROLLBACK'); throw error; }
  }

  log(event: EngineEvent): number {
    const { lastInsertRowid } = this.db
      .prepare('INSERT INTO events (at, type, conversation, employee, task, simulated, data) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(event.at, event.type, event.conversationId, event.employeeId, event.taskId, event.simulated ? 1 : 0, JSON.stringify(event.data));
    return Number(lastInsertRowid);
  }

  /** The newest `limit` matching rows, oldest first. What forks have of a task is no second news of it. */
  events(filter: { conversationId?: string; taskId?: string; types?: string[]; after?: number; before?: number; limit?: number }): EngineEvent[] {
    const rows = this.db
      .prepare(`SELECT * FROM events WHERE seq > ? AND (? IS NULL OR conversation = ?) AND (? IS NULL OR (task = ? AND json_extract(data, '$.shared') IS NULL)) AND (? IS NULL OR type IN (SELECT value FROM json_each(?))) AND seq < ? ORDER BY seq DESC LIMIT ?`)
      .all(
        filter.after ?? 0, filter.conversationId ?? null, filter.conversationId ?? null, filter.taskId ?? null, filter.taskId ?? null,
        filter.types ? 1 : null, JSON.stringify(filter.types ?? []), filter.before ?? Number.MAX_SAFE_INTEGER, Math.min(filter.limit ?? 1000, 5000));
    return rows.reverse().map((row) => ({
      seq: row['seq'] as number, at: row['at'] as number, type: row['type'] as string,
      conversationId: row['conversation'] as string | null, employeeId: row['employee'] as string | null, taskId: row['task'] as string | null,
      simulated: row['simulated'] === 1, data: JSON.parse(row['data'] as string) as Record<string, unknown>,
    }));
  }

  /** The words with which a conversation began. */
  firstWords(conversationId: string): Record<string, unknown> | null {
    const row = this.db.prepare("SELECT data FROM events WHERE conversation = ? AND type = 'message' ORDER BY seq LIMIT 1").get(conversationId);
    return row ? JSON.parse(row['data'] as string) as Record<string, unknown> : null;
  }

  close(): void {
    this.db.close();
  }
}
