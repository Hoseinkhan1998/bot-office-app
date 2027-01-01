// Every project has its own office: nothing set, said or learned in one reaches another, and an old office comes over whole.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';
import { COPY_STAYS, copyName } from '../src/engine/apart-offices';
import { FakeAdapter, type FakeAgent } from '../src/engine/adapters/fake';
import { Engine } from '../src/engine/engine';
import { MIGRATIONS, Store } from '../src/engine/store';
import type { Holder, WebTab, WebTabs } from '../src/engine/web';
import { MOST_AT_ONCE, NOWHERE, type EmployeeInput, type Level } from '../src/shared/engine-types';
import { lineOf } from '../src/shared/flow';
import { beside, done, formOf, named, office, pending, person, root, task, team, until, who, type Office } from './office';

/** Nothing runs or is in line, in any project. Sessions may stay open. */
const quiet = (o: Office): Promise<void> => until(() => !o.engine.state().works.length && !o.engine.state().tasks.some((one) => ['running', 'returned', 'waiting', 'reported'].includes(one.status)));
const put = (path: string, text = 'x'): void => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };

// ---------------------------------------------------------------- old offices

interface Old { projects?: string[]; people?: { id: string; name: string; projects?: string[] | null; removed?: boolean; level?: Level; agreed?: boolean; approver?: string }[]; lines?: [string, string][]; chats?: [string, string][]; tasks?: object[]; version?: number; more?: (db: DatabaseSync) => void }
const blank = { title: 't', job: 'j', provider: 'fake', model: 'fake', effort: null, level: 'ask', approver: 'ceo', extra: '', role: 'developer', look: { color: '#fff' }, desk: null, projects: null, removed: false };
/** Written with the real steps of the released versions. */
function old({ projects = ['P1', 'P2'], people = [], lines = [], chats = [], tasks = [], version = 9, more }: Old): { file: string; db: DatabaseSync } {
  const file = join(root, 'office.sqlite');
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL');
  for (const [i, step] of MIGRATIONS.slice(0, version).entries()) { db.exec(step as string); db.exec(`PRAGMA user_version = ${i + 1}`); }
  const row = (table: string, id: string, data: object): void => void db.prepare(`INSERT INTO ${table} (id, data) VALUES (?, ?)`).run(id, JSON.stringify({ id, ...data }));
  for (const id of projects) { mkdirSync(join(root, id), { recursive: true }); row('projects', id, { name: id, folder: join(root, id) }); }
  for (const { id, ...rest } of [{ id: 'pm', name: 'PM', role: 'pm', level: 'trusted' }, ...people]) row('employees', id, { ...blank, ...rest });
  for (const [from, to] of lines) db.prepare('INSERT INTO routes ("from", "to", data) VALUES (?, ?, ?)').run(from, to, JSON.stringify((({ from: _f, to: _t, ...rest }) => rest)(lineOf({ from, to }))));
  for (const [id, projectId] of chats) row('conversations', id, { projectId, title: id, createdAt: 1, archived: false });
  for (const one of tasks as { id: string }[]) row('tasks', one.id, one);
  more?.(db);
  return { file, db };
}
const start = (file: string): Promise<Engine> => Engine.start({ file, adapters: { fake: new FakeAdapter(async (agent) => { agent.say('ok'); }) }, tick: 20 });
const ids = (list: { id: string }[]): string[] => list.map((one) => one.id).sort();

describe('an office from before', () => {
  it('gives every project the whole team that might work there, with its lines, cards and sites', async () => {
    const { file, db } = old({
      people: [{ id: 'E1', name: 'Sara' }, { id: 'E2', name: 'Omid', projects: ['P1'], level: 'full', agreed: true, approver: 'ceo' }, { id: 'E3', name: 'Nika', projects: [] }, { id: 'E4', name: 'Gone', removed: true }, { id: 'E5', name: 'Low', level: 'read', approver: 'E2' }],
      lines: [['pm', 'E1'], ['pm', 'E2'], ['E1', 'E2'], ['pm', 'E3'], ['pm', 'E5']], chats: [['C1', 'P1'], ['C2', 'P2']],
      tasks: [{ id: 'T1', projectId: 'P2', conversationId: 'C2', from: 'pm', to: 'E4', status: 'accepted', title: 'old', after: [], returns: 0 }],
      more: (one) => {
        one.prepare('INSERT INTO settings VALUES (1, ?)').run(JSON.stringify({ language: 'fa', maxAgents: 3, places: [{ id: 'E1', x: 5, y: 6 }, { id: 'E2', x: 7, y: 8 }] }));
        one.prepare('INSERT INTO kept VALUES (?, ?)').run('sites', JSON.stringify([{ site: 'shop.example', rule: 'look', at: 1 }]));
        one.prepare('INSERT INTO memory VALUES (?, ?)').run('N1', JSON.stringify({ id: 'N1', projectId: null, text: 'short answers', at: 1, by: 'ceo', taskId: null }));
      },
    });
    db.close();
    const engine = await start(file);
    const { teams, settings, notes } = engine.state();
    // somebody who may work nowhere is still there to be seen, and has no line
    expect(ids(teams['P1']!.employees)).toEqual(['E1', 'E2', 'E3', 'E5', 'pm']);
    expect(ids(teams['P2']!.employees)).toEqual(['E1', 'E3', 'E5', 'pm']);
    expect(teams['P2']!.former.map((one) => one.name)).toEqual(['Gone']);
    expect(teams['P1']!.former).toEqual([]);
    expect(teams['P1']!.routes.map((one) => `${one.from}>${one.to}`)).toEqual(['pm>E1', 'pm>E2', 'E1>E2', 'pm>E5']);
    expect(teams['P2']!.routes.map((one) => `${one.from}>${one.to}`)).toEqual(['pm>E1', 'pm>E5']);
    expect(teams['P1']!.employees.find((one) => one.id === 'E2')).toMatchObject({ projectId: 'P1', level: 'full', agreed: true });
    expect([teams['P1'], teams['P2']].map((one) => one!.employees.find((other) => other.id === 'E5')!.approver)).toEqual(['E2', 'ceo']);
    expect([teams['P1']!.cards, teams['P2']!.cards]).toEqual([[{ id: 'E1', x: 5, y: 6 }, { id: 'E2', x: 7, y: 8 }], [{ id: 'E1', x: 5, y: 6 }]]);
    for (const one of [teams['P1'], teams['P2']]) expect(one!.sites).toMatchObject([{ site: 'shop.example', rule: 'look' }]);
    expect(settings).toMatchObject({ language: 'fa', maxAgents: 3 });
    expect(notes).toMatchObject([{ projectId: null, text: 'short answers' }]);
    expect(engine.events({ types: ['own-offices'] })[0]!.data['copy']).toBe(copyName(file));
    await engine.close();
    // and a second start finds it done
    const again = await start(file);
    expect(again.state().teams).toEqual(teams);
    expect(again.events({ types: ['own-offices'] })).toHaveLength(1);
    await again.close();
  });

  it('is copied whole before, also what stood only in the write-ahead log, and the copy is as the old version left it', async () => {
    const { file, db } = old({ people: [{ id: 'E1', name: 'Sara' }] });
    db.exec('PRAGMA wal_autocheckpoint = 0');
    db.prepare('INSERT INTO employees (id, data) VALUES (?, ?)').run('E9', JSON.stringify({ ...blank, id: 'E9', name: 'Late' }));
    const store = new Store(file);
    db.close();
    store.close();
    const copy = new DatabaseSync(copyName(file), { readOnly: true });
    expect(copy.prepare('PRAGMA user_version').get()!['user_version']).toBe(9);
    expect(copy.prepare('PRAGMA integrity_check').get()!['integrity_check']).toBe('ok');
    expect(copy.prepare('SELECT id FROM employees ORDER BY id').all().map((row) => row['id'])).toEqual(['E1', 'E9', 'pm']);
    copy.close();
    expect(existsSync(`${copyName(file)}.new`)).toBe(false);
  });

  it('is not touched when it cannot be copied, or when the step breaks off, and the next start does it', async () => {
    const { file, db } = old({ people: [{ id: 'E1', name: 'Sara' }] });
    const version = (): unknown => db.prepare('PRAGMA user_version').get()!['user_version'];
    // a folder in its place, as a full disk would, lets no copy come
    put(join(copyName(file), 'x'));
    expect(() => new Store(file)).toThrow(expect.objectContaining({ code: 'no-copy' }));
    expect(version()).toBe(9);
    const { rmSync } = await import('node:fs');
    rmSync(copyName(file), { recursive: true });
    // half a copy of a start that was killed is no harm
    put(`${copyName(file)}.new`, 'half');
    db.exec(`CREATE TRIGGER stop BEFORE INSERT ON events WHEN NEW.type = 'own-offices' BEGIN SELECT RAISE(ABORT, 'killed'); END`);
    expect(() => new Store(file)).toThrow(/killed/);
    expect(version()).toBe(9);
    expect(db.prepare('SELECT count(*) AS n FROM employees').get()!['n']).toBe(2);
    db.exec('DROP TRIGGER stop');
    db.close();
    const store = new Store(file);
    expect(store.people('P2').map((one) => one.name)).toEqual(['PM', 'Sara']);
    store.close();
  });

  it('loses its copy by itself 30 days after the step, and only that one file', async () => {
    const { file, db } = old({ people: [{ id: 'E1', name: 'Sara' }] });
    db.close();
    const at = (now: number): Promise<Engine> => Engine.start({ file, adapters: { fake: new FakeAdapter(async () => {}) }, tick: 20, now: () => now });
    let engine = await start(file);
    const copy = engine.state().oldCopy!;
    expect(copy.until - copy.at).toBe(COPY_STAYS);
    await engine.close();
    put(join(root, 'office-before-1.8.txt'));
    engine = await at(copy.until - 1);
    expect(existsSync(copyName(file))).toBe(true);
    await engine.close();
    engine = await at(copy.until);
    expect(engine.state().oldCopy).toBeNull();
    await engine.close();
    expect([copyName(file), file, join(root, 'office-before-1.8.txt')].map((one) => existsSync(one))).toEqual([false, true, true]);
  });

  it('leaves a file of that name alone that no step of ours made', async () => {
    const file = join(root, 'office.sqlite');
    await (await start(file)).close();
    put(copyName(file));
    const engine = await Engine.start({ file, adapters: { fake: new FakeAdapter(async () => {}) }, tick: 20, now: () => Date.now() + 2 * COPY_STAYS });
    expect(engine.state().oldCopy).toBeNull();
    await engine.close();
    expect(existsSync(copyName(file))).toBe(true);
  });

  it.each([1, 3, 6])('comes over from step %i too', async (version) => {
    const { file, db } = old({ version, people: [{ id: 'E1', name: 'Sara' }], lines: version > 5 ? [['pm', 'E1']] : [] });
    db.close();
    const engine = await start(file);
    expect(ids(engine.state().teams['P2']!.employees)).toEqual(['E1', 'pm']);
    await engine.close();
  });

  it('keeps somebody with work in hand where that work is, and a team without a project waits for the first one', async () => {
    const held = old({ people: [{ id: 'E1', name: 'Sara', projects: ['P1'] }], chats: [['C2', 'P2']], tasks: [{ id: 'T1', projectId: 'P2', conversationId: 'C2', from: 'pm', to: 'E1', status: 'returned', title: 'open', after: [], returns: 0 }] });
    held.db.close();
    const store = new Store(held.file);
    expect(store.person({ projectId: 'P2', id: 'E1' })).toMatchObject({ removed: false });
    store.close();
  });

  it('without a project lets the team wait for the first one', async () => {
    const { file, db } = old({ projects: [], people: [{ id: 'E1', name: 'Sara' }], lines: [['pm', 'E1']] });
    db.close();
    const engine = await start(file);
    expect(ids(engine.state().teams[NOWHERE]!.employees)).toEqual(['E1', 'pm']);
    mkdirSync(join(root, 'first'));
    const { id } = engine.addProject(join(root, 'first'));
    expect(Object.keys(engine.state().teams)).toEqual([id]);
    expect(ids(engine.state().teams[id]!.employees)).toEqual(['E1', 'pm']);
    expect(engine.state().teams[id]!.routes).toHaveLength(1);
    // and the last project leaves its team to the next one
    engine.removeProject(id);
    expect(ids(engine.state().teams[NOWHERE]!.employees)).toEqual(['E1', 'pm']);
    await engine.close();
  });
});

// ---------------------------------------------------------------- a new project

describe('who works in a new project', () => {
  it('is asked only for a new folder beside others, and full access comes along only with a yes', async () => {
    const o = await office({ PM: () => {}, Sara: () => {} }, { Sara: 'full' });
    o.engine.saveEmployee(o.home, { ...formOf(o, 'Sara'), agreed: true });
    o.engine.saveNote({ projectId: o.home, text: 'only here' });
    o.engine.setCards(o.home, [{ id: o.ids['Sara']!, x: 1, y: 2 }]);
    mkdirSync(join(root, 'two'));
    mkdirSync(join(root, 'three'));
    const offered = o.engine.offerProject(join(root, 'two'));
    expect(offered).toEqual({ asks: { folder: join(root, 'two'), name: 'two' } });
    expect(o.engine.offerProject(o.folder)).toMatchObject({ project: { id: o.home } });
    expect(() => o.engine.settleProject(join(root, 'three'), { from: null, alone: true, free: false })).toThrow(/not picked/);
    const two = o.engine.settleProject(join(root, 'two'), { from: o.home, alone: false, free: false }).id;
    expect(named(o, 'Sara', two)).toMatchObject({ level: 'trusted' });
    expect(named(o, 'Sara', two).agreed).toBeUndefined();
    expect(team(o, two).routes).toEqual(team(o).routes);
    expect(team(o, two).cards).toEqual(team(o).cards);
    expect(o.engine.state().notes.filter((one) => one.projectId === two)).toEqual([]);
    o.engine.offerProject(join(root, 'three'));
    const three = o.engine.settleProject(join(root, 'three'), { from: null, alone: true, free: false }).id;
    expect(team(o, three).employees.map((one) => one.name)).toEqual(['PM']);
    o.engine.takeTeam(three, o.home, true);
    expect(named(o, 'Sara', three)).toMatchObject({ level: 'full', agreed: true });
  });

  it('has its people, lines, notes and talks again when it comes back', async () => {
    const o = await office({ PM: () => {}, Sara: (agent) => agent.say('hi') });
    const two = beside(o, join(root, 'two'));
    const chat = o.engine.newConversation(two, 'old talk').id;
    o.engine.saveNote({ projectId: two, text: 'remember' });
    const before = team(o, two);
    o.engine.removeProject(two);
    expect(o.engine.state().teams[two]).toBeUndefined();
    expect(o.engine.addProject(join(root, 'two')).id).toBe(two);
    expect(team(o, two)).toEqual(before);
    expect(o.engine.state().notes.map((one) => one.text)).toEqual(['remember']);
    o.engine.send(chat, o.ids['Sara']!, 'hello');
    await until(() => o.log.some((one) => one.type === 'direct-ended'));
  });

  it('gets no full access from the team of the last project, and that one has it again with what changed meanwhile', async () => {
    const o = await office({ PM: () => {}, Sara: () => {}, Omid: () => {} }, { Sara: 'full' });
    o.engine.saveEmployee(o.home, { ...formOf(o, 'Sara'), agreed: true });
    o.engine.setCards(o.home, [{ id: o.ids['Sara']!, x: 1, y: 2 }]);
    o.engine.removeProject(o.home);
    // changed while the team waits
    const waiting = o.engine.state().teams[NOWHERE]!.employees.find((one) => one.name === 'Omid')!;
    o.engine.saveEmployee(NOWHERE, { ...formOf(o, 'Omid', NOWHERE), id: waiting.id, title: 'Changed meanwhile' });
    mkdirSync(join(root, 'two'));
    const two = (o.engine.offerProject(join(root, 'two')) as { project: { id: string } }).project.id;
    expect(named(o, 'Sara', two)).toMatchObject({ level: 'trusted' });
    expect(named(o, 'Sara', two).agreed).toBeUndefined();
    expect(named(o, 'Omid', two).title).toBe('Changed meanwhile');
    expect(team(o, two).cards).toEqual([{ id: o.ids['Sara']!, x: 1, y: 2 }]);
    expect(o.engine.addProject(o.folder).id).toBe(o.home);
    expect(named(o, 'Sara', o.home)).toMatchObject({ level: 'full', agreed: true });
    expect(named(o, 'Omid', o.home).title).toBe('Changed meanwhile');
  });

  it('that comes back first keeps full access, and one that was off longer has its own team and not the waiting one', async () => {
    const o = await office({ PM: () => {}, Sara: () => {} }, { Sara: 'full' });
    const two = beside(o, join(root, 'two'));
    o.engine.saveEmployee(two, { ...formOf(o, 'Sara', two), level: 'read', title: 'Of two' });
    const [first, second] = [team(o, o.home), team(o, two)];
    o.engine.removeProject(two);
    o.engine.removeProject(o.home);
    expect(o.engine.addProject(o.folder).id).toBe(o.home);
    expect(team(o, o.home)).toEqual(first);
    o.engine.removeProject(o.home);
    expect(o.engine.addProject(join(root, 'two')).id).toBe(two);
    expect(team(o, two)).toEqual(second);
    expect(o.engine.addProject(o.folder).id).toBe(o.home);
    expect(team(o, o.home)).toEqual(first);
  });

  it('keeps full access that was given before there was any project', async () => {
    const { file, db } = old({ projects: [], people: [{ id: 'E1', name: 'Sara', level: 'full', agreed: true }] });
    db.close();
    const engine = await start(file);
    mkdirSync(join(root, 'first'));
    const { id } = engine.addProject(join(root, 'first'));
    expect(engine.state().teams[id]!.employees.find((one) => one.id === 'E1')).toMatchObject({ level: 'full', agreed: true });
    await engine.close();
  });

  it('takes over another team only when nobody has work in hand', async () => {
    let go = (): void => {};
    const wait = new Promise<void>((yes) => { go = yes; });
    const o = await office({ PM: () => {}, Sara: async (agent) => { await wait; agent.say('ok'); } });
    const two = beside(o, join(root, 'two'));
    const nika = o.engine.saveEmployee(two, person('Nika')).id;
    o.engine.send(o.engine.newConversation(two, '').id, o.ids['Sara']!, 'work');
    await until(() => o.engine.busy(who(o, o.ids['Sara']!, two)));
    expect(() => o.engine.takeTeam(two, o.home, false)).toThrow(/under way/);
    go();
    await quiet(o);
    await until(() => !o.engine.state().works.length);
    o.engine.takeTeam(two, o.home, false);
    expect(ids(team(o, two).employees)).toEqual(ids(team(o).employees));
    expect(team(o, two).former.map((one) => one.id)).toEqual([nika]);
  });
});

// ---------------------------------------------------------------- marked words

const PAGE = 'https://shop.example/';
class Tabs implements WebTabs {
  titles: Record<string, string> = {};
  private tab(holder: Holder, title: string): WebTab {
    let url = '';
    return {
      address: () => url, title: () => title,
      open: async (to) => { if (await holder.route(to, true, this.numbers) === null) throw new Error(`refused ${to}`); url = to; },
      back: async () => false, view: async () => ({ url, title, lines: ['h1 "Page"'], blind: [], at: 1, of: 1 }), read: async () => ({ text: 'words', whole: 5, blind: [] }), picture: async () => '',
      find: async () => { throw new Error('none'); }, act: async () => {}, scroll: async () => {}, key: async () => {}, wait: async () => true, news: () => ({ refused: [], popups: [] }), tell: () => {}, held: () => null, having: () => null, expect: (() => new Promise<never>(() => {})) as unknown as WebTab['expect'], give: async () => {}, hand: () => {}, end: () => {},
    };
  }
  async open(holder: Holder): Promise<WebTab> { return this.tab(holder, 'plain'); }
  async take(id: string, holder: Holder): Promise<WebTab | null> { return this.tab(holder, this.titles[`${holder.projectId} ${id}`]!); }
  offered(id: string, projectId: string): { url: string; title: string; own: boolean } { const title = this.titles[`${projectId} ${id}`]; if (!title) throw new Error('This tab is not there any more.'); return { url: PAGE, title, own: false }; }
  async known(): Promise<boolean> { return false; }
  numbers = async (): Promise<string[]> => ['93.184.216.34'];
}

/** Everything an agent is given: what its session starts with, what it is told, its tools and their answers. */
type Heard = { folder: string; text: string }[];

/** Two offices full of words of their own. The same ids, and other people. */
async function marked(): Promise<{ o: Office; homes: [string, string]; marks: [string, string]; heard: Heard; tabs: Tabs }> {
  const marks: [string, string] = ['zyxalpha', 'qwvbeta'];
  const heard: Heard = [];
  const tabs = new Tabs();
  const both = {} as Office;
  const adapter = new FakeAdapter(async (agent, { folder }) => {
    const say = (text: string): void => void heard.push({ folder, text });
    say(agent.instructions);
    say(agent.text);
    say(JSON.stringify(agent.images));
    const { tool } = agent;
    agent.tool = async (name, args) => { const answer = await tool(name, args); say(`${name}: ${answer.text} ${JSON.stringify(answer.data)}`); return answer; };
    say((await agent.tools()).join(' '));
    const name = /You are (\w+),/.exec(agent.instructions)?.[1] ?? '';
    await both.roles[name.replace(/^(zyxalpha|qwvbeta)/, '')]?.(agent);
    for (const one of agent.heard) say(one);
  });
  const o = Object.assign(both, await office({ PM: () => {}, Sara: () => {}, Omid: () => {} }, { Sara: 'trusted' }, { adapter, roles: {}, ids: {}, home: '', chat: '', clock: { now: 1_000_000 }, extra: { web: tabs, home: join(root, 'home') } } as unknown as Office).catch((error: Error) => { throw error; }));
  const homes: string[] = [];
  for (const mark of marks) {
    const folder = join(root, `${mark}-folder`);
    put(join(folder, `${mark}-file.md`), `${mark} inside`);
    put(join(folder, '.claude', 'skills', `${mark}-skill`, 'SKILL.md'), `---\nname: ${mark}-skill\ndescription: does ${mark}\n---\n\n${mark} steps\n`);
    const id = o.engine.addProject(folder, homes[0] ? { from: homes[0], alone: false, free: true } : undefined).id;
    homes.push(id);
    const input = (name: string): EmployeeInput => ({ ...person(`${mark}${name}`, 'trusted'), title: `${mark} title`, job: `${mark} job`, extra: `${mark} extra`, skills: 'all' });
    o.engine.saveEmployee(id, { ...input('PM'), id: 'pm' });
    for (const name of ['Sara', 'Omid']) {
      const known = team(o, id).employees.find((one) => one.name.endsWith(name))?.id;
      o.ids[name] = o.engine.saveEmployee(id, { ...input(name), ...(known && { id: known }) }).id;
    }
    o.engine.setRoutes(id, [{ from: 'pm', to: o.ids['Sara']! }, { from: 'pm', to: o.ids['Omid']! }, { from: o.ids['Sara']!, to: o.ids['Omid']!, kind: 'pass' }]);
    o.engine.saveNote({ projectId: id, text: `${mark} note` });
    o.engine.saveNote({ projectId: id, about: 'ceo', text: `${mark} wish` });
    tabs.titles[`${id} tab-${mark}`] = `${mark} tab`;
  }
  // somebody whose id is known in one of them alone
  for (const [i, mark] of marks.entries()) o.ids[mark] = o.engine.saveEmployee(homes[i]!, { ...person(`${mark}Only`), title: `${mark} title` }).id;
  return { o, homes: homes as [string, string], marks, heard, tabs };
}

vi.setConfig({ testTimeout: 120_000 });
describe('marked words', () => {
  it('of one project reach no agent of the other, whatever happens there', async () => {
    const { o, homes, marks, heard } = await marked();
    const skills = await Promise.all(homes.map(async (home, i) => (await o.engine.skills(home)).skills.find((one) => one.name.startsWith(marks[i]!))!.id));
    /** A whole day in one project, trying also for what belongs to the other one. */
    const day = async (at: 0 | 1, other: { task: string; notes: string[] } | null): Promise<string> => {
      const home = homes[at], mark = marks[at], foreign = marks[1 - at]!;
      const settled = async (): Promise<void> => { await quiet(o); await until(() => !o.engine.state().works.length); };
      const first = o.engine.newConversation(home, `${mark} chat`).id;
      const before = o.engine.tasks().length;
      let returned = false;
      o.roles['PM'] = async (agent: FakeAgent) => {
        await agent.tool('team_list');
        if (agent.text.includes('plan it')) return agent.say(`${mark} plan`);
        const reports = [...agent.text.matchAll(/^(T\d+) ".*: reported/gm)].map((one) => one[1]!);
        if (!reports.length) {
          await agent.tool('save_note', { about: 'project', text: `${mark} learned ${heard.length}` });
          if (other) {
            await agent.tool('read_report', { task_id: other.task });
            for (const id of other.notes) await agent.tool('remove_note', { note_id: id });
            await agent.tool('assign_task', { to: o.ids[foreign], title: 'x', brief: 'x', acceptance_criteria: ['x'], why: 'x', kind: 'code' });
            await agent.tool('review_result', { task_id: other.task, decision: 'accept' });
          }
          await agent.tool('assign_task', { to: `${mark}Sara`, title: `${mark} task`, brief: `${mark} brief`, acceptance_criteria: [`${mark} works`], why: 'fits', kind: 'code', for_next: `${mark} next` });
          return;
        }
        for (const id of reports) await agent.tool('review_result', { task_id: id, decision: returned ? 'accept' : 'return', reason: `${mark} reason` });
        returned = true;
        agent.say(`${mark} final`);
      };
      o.roles['Sara'] = async (agent: FakeAgent) => {
        await agent.tool('find_skill', { words: 'does' });
        await agent.tool('read_skill', { skill: skills[1 - at] });
        if (other) await agent.tool('read_report', { task_id: other.task });
        await agent.tool('web_open', { address: PAGE, why: `${mark} why` });
        await agent.command(`echo ${mark}`);
        await agent.edit(join(o.engine.state().projects.find((one) => one.id === home)!.folder, `${mark}-made.md`), () => {});
        await done(agent, { summary: `${mark} report` });
        agent.say(`${mark} answer`);
      };
      o.roles['Omid'] = o.roles['Sara'];
      const answers = setInterval(() => { for (const one of pending(o)) o.engine.answerApproval(one.id, one.web ? 'look-always' : 'once'); }, 10);
      try {
        o.engine.sendToPm(first, `${mark} please`);
        await until(() => o.engine.tasks().slice(before).some((one) => one.status === 'accepted'));
        await settled();
        o.engine.send(first, 'pm', 'plan it', [], { plan: true });
        await settled();
        o.engine.send(first, o.ids['Sara']!, `${mark} directly`, [], { tab: `tab-${mark}` });
        await settled();
        expect(() => o.engine.send(first, o.ids['Sara']!, 'that tab', [], { tab: `tab-${foreign}` })).toThrow();
        const fork = o.engine.fork(first);
        o.engine.send(fork.id, o.ids['Omid']!, `${mark} in the fork`);
        await settled();
        o.engine.sendToPm(o.engine.newConversation(home, 'next').id, 'plan it');
        await settled();
      } finally { clearInterval(answers); }
      return o.engine.tasks().slice(before).find((one) => one.projectId === home && one.from === 'pm')!.id;
    };
    const check = (at: 0 | 1): void => {
      const mine = heard.filter((one) => one.folder.toLowerCase().includes(marks[at]));
      expect(mine.length).toBeGreaterThan(20);
      expect(mine.some((one) => one.text.includes(marks[at]))).toBe(true);
      for (const { text } of mine) expect(text).not.toContain(marks[1 - at]);
    };
    const first = await day(0, null);
    const notes = (at: 0 | 1): string[] => o.engine.state().notes.filter((one) => one.projectId === homes[at]).map((one) => one.id);
    // what he tried to read must be named in the call itself, never in the answer
    const second = await day(1, { task: first, notes: notes(0) });
    check(1);
    await day(0, { task: second, notes: notes(1) });
    check(0);
    expect(team(o, homes[0]).sites).toHaveLength(1);
  });
});

// ---------------------------------------------------------------- the neighbour

describe('the neighbour', () => {
  it('is byte for byte the same after thousands of random calls in the other project', async () => {
    let go = (): void => {};
    const wait = new Promise<void>((yes) => { go = yes; });
    const o = await office({ PM: (agent) => agent.say('ok'), Sara: async (agent) => { if (agent.text === 'hold') await wait; agent.say('ok'); }, Omid: (agent) => agent.say('ok') });
    const there = beside(o, join(root, 'neighbour'));
    o.engine.saveNote({ projectId: there, text: 'theirs' });
    o.engine.saveNote({ projectId: there, about: 'ceo', text: 'their wish' });
    const chat = o.engine.newConversation(there, 'long').id;
    o.engine.send(chat, o.ids['Sara']!, 'hold');
    await until(() => o.adapter.opened.some((one) => one.folder.includes('neighbour')));
    await until(() => team(o, there).employees.some((one) => one.activity === 'thinking'));
    const store = (o.engine as unknown as { store: Store }).store;
    const runs = (o.engine as unknown as { runs: Map<string, { project: { id: string }; employee: object; session: object }> }).runs;
    const sessions = [...runs.values()].filter((run) => run.project.id === there).map((run) => run.session);
    const seen = (): string => JSON.stringify([
      store.people(there), store.routes(there), store.kept(`cards ${there}`), store.kept(`sites ${there}`), store.all('memory').filter((one) => one.projectId === there),
      store.all('conversations').filter((one) => one.projectId === there), store.all('tasks').filter((one) => one.projectId === there), o.engine.state().teams[there], [...runs.values()].filter((run) => run.project.id === there).map((run) => run.employee), o.adapter.opened.filter((one) => one.folder.includes('neighbour')).length,
    ]);
    const before = seen();
    let seed = 20261228;
    const dice = (n: number): number => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >> 8) % n; };
    const pick = <T>(list: T[]): T => list[dice(list.length)]!;
    const levels: Level[] = ['read', 'ask', 'trusted', 'full'];
    const chats = [o.chat];
    const mine = (): string[] => team(o).employees.map((one) => one.id);
    const theirs = store.all('memory').filter((one) => one.projectId === there).map((one) => one.id);
    const calls: (() => unknown)[] = [
      () => o.engine.saveEmployee(o.home, { ...person(`X${dice(1000)}`, pick(levels)), ...(dice(3) && { id: pick(mine()) }) }),
      () => o.engine.setRoutes(o.home, mine().slice(1).flatMap((to) => (dice(2) ? [{ from: 'pm', to }] : []))),
      () => o.engine.setCards(o.home, mine().map((id) => ({ id, x: dice(900), y: dice(600) }))),
      () => o.engine.removeEmployee(who(o, pick(mine()))),
      () => o.engine.stopEmployee(who(o, pick(mine()))),
      () => o.engine.stopEmployee(who(o, pick(mine())), chat),
      () => o.engine.saveNote({ projectId: o.home, text: `note ${dice(60)}`, ...(dice(2) && { about: 'ceo' as const }) }),
      () => o.engine.saveNote({ id: pick(theirs), projectId: o.home, text: 'mine now' }),
      () => o.engine.removeNote(pick(o.engine.state().notes.filter((one) => one.projectId === o.home)).id),
      () => o.engine.forgetSite(o.home, 'shop.example'),
      () => o.engine.takeTeam(o.home, there, dice(2) === 0),
      () => { chats.push(o.engine.newConversation(o.home, 'c').id); if (chats.length > 6) chats.splice(1, 1); },
      () => o.engine.send(pick(chats), pick(mine()), 'hi'),
      () => o.engine.changeConversation(pick(chats), { title: `t${dice(9)}`, to: pick(mine()) }),
      () => o.engine.compact(pick(chats), pick(mine())),
      () => o.engine.stopAll(pick(chats)),
    ];
    let good = 0;
    for (let i = 0; i < 3000; i++) {
      const call = dice(calls.length);
      try { await calls[call]!(); good++; } catch { /* refused is fine too */ }
      if (seen() !== before) throw new Error(`Call ${i}, kind ${call}, changed the neighbour:\n${before}\n${seen()}`);
      if (i % 50 === 0) await new Promise((next) => setTimeout(next, 1));
    }
    expect(good).toBeGreaterThan(1500);
    expect([...runs.values()].filter((run) => run.project.id === there).map((run) => run.session)).toEqual(sessions);
    expect(o.engine.state().conversations.find((one) => one.id === chat)!.state).toBe('works');
    go();
    await until(() => o.log.some((one) => one.type === 'direct-ended' && one.conversationId === chat));
    expect(o.log.findLast((one) => one.type === 'direct-ended' && one.conversationId === chat)!.data['status']).toBe('accepted');
  });

  it('goes on when the same person is stopped, moved to another tool, freed and removed here', async () => {
    let go = (): void => {};
    const wait = new Promise<void>((yes) => { go = yes; });
    const o = await office({ PM: () => {}, Sara: async (agent) => { await Promise.race([wait, agent.stopped]); agent.say('ok'); } });
    const there = beside(o, join(root, 'two'));
    const chat = o.engine.newConversation(there, '').id;
    const sara = o.ids['Sara']!;
    o.engine.send(o.chat, sara, 'work');
    o.engine.send(chat, sara, 'work');
    await until(() => o.adapter.live === 2);
    const theirs = JSON.stringify(named(o, 'Sara', there));
    o.engine.saveEmployee(o.home, { ...formOf(o, 'Sara'), model: 'dev', level: 'full', agreed: true });
    await o.engine.stopEmployee(who(o, sara));
    expect(o.engine.busy(who(o, sara, there))).toBe(true);
    await o.engine.removeEmployee(who(o, sara));
    expect(o.engine.busy(who(o, sara, there))).toBe(true);
    expect(JSON.stringify(named(o, 'Sara', there))).toBe(theirs);
    expect(() => o.engine.send(o.chat, sara, 'again')).toThrow(/does not work/);
    go();
    await until(() => o.log.some((one) => one.type === 'direct-ended' && one.conversationId === chat && one.data['status'] === 'accepted'));
  });

  it('is refused by every call that names a person of the wrong project', async () => {
    const o = await office({ PM: () => {}, Sara: () => {} });
    const there = beside(o, join(root, 'two'));
    const only = o.engine.saveEmployee(there, person('Nika')).id;
    const wrong = who(o, only);
    expect(() => o.engine.saveEmployee(o.home, { ...person('Nika'), id: only })).toThrow(/does not work/);
    expect(() => o.engine.saveEmployee(o.home, { ...formOf(o, 'Sara'), approver: only })).toThrow();
    await expect(o.engine.removeEmployee(wrong)).rejects.toThrow(/does not work/);
    await expect(o.engine.stopEmployee(wrong)).rejects.toThrow(/does not work/);
    expect(() => o.engine.setRoutes(o.home, [{ from: 'pm', to: only }])).toThrow(/no employee/);
    expect(() => o.engine.setCards(o.home, [{ id: only, x: 1, y: 1 }])).toThrow(/no employee/);
    expect(() => o.engine.send(o.chat, only, 'hi')).toThrow(/does not work/);
    expect(() => o.engine.changeConversation(o.chat, { to: only })).toThrow(/does not work/);
    await expect(o.engine.compact(o.chat, only)).rejects.toThrow();
    expect(() => o.engine.saveEmployee('P-none', person('X'))).toThrow(/project/);
  });

  it('gets the next free place when nobody works there, and no more than the computer has are taken', async () => {
    const order: string[] = [];
    const opens: (() => void)[] = [];
    const o = await office({ PM: () => {}, Sara: async (agent) => { order.push(agent.text); await new Promise<void>((yes) => { opens.push(yes); }); agent.say('ok'); } }, { Sara: 'read' });
    o.engine.setSettings({ maxAgents: 6 });
    const homes = [o.home, beside(o, join(root, 'b')), beside(o, join(root, 'c'))];
    const talk = (home: string, text: string): void => void o.engine.send(o.engine.newConversation(home, '').id, o.ids['Sara']!, text);
    for (let i = 0; i < 8; i++) { talk(homes[0]!, `a${i}`); talk(homes[1]!, `b${i}`); }
    await until(() => order.length === MOST_AT_ONCE);
    await new Promise((next) => setTimeout(next, 80));
    expect(order).toHaveLength(MOST_AT_ONCE);
    talk(homes[2]!, 'c');
    await until(() => o.engine.state().works.filter((one) => one.waits === 'place').length === 5);
    opens.shift()!();
    await until(() => order.length === MOST_AT_ONCE + 1);
    expect(order.at(-1)).toBe('c');
    for (let i = 0; i < 40 && (order.length < 17 || opens.length); i++) { opens.splice(0).forEach((one) => one()); await new Promise((next) => setTimeout(next, 20)); }
    await until(() => order.length === 17);
    opens.splice(0).forEach((one) => one());
    await quiet(o);
  });
});

it('a wish an agent wrote down stays in its project, and only the CEO lets one count everywhere', async () => {
  const o = await office({ PM: async (agent) => { await agent.tool('save_note', { about: 'ceo', text: 'Short answers.' }); agent.say('ok'); }, Sara: () => {} });
  const there = beside(o, join(root, 'two'));
  o.engine.sendToPm(o.chat, 'always short');
  await until(() => o.engine.state().notes.length === 1);
  await quiet(o);
  const [note] = o.engine.state().notes;
  expect(note).toMatchObject({ projectId: o.home, about: 'ceo' });
  let told = '';
  o.roles['PM'] = async (agent) => { told = agent.instructions; await agent.tool('remove_note', { note_id: note!.id }); agent.say('ok'); };
  const ask = async (): Promise<string> => { told = ''; o.engine.sendToPm(o.engine.newConversation(there, '').id, 'hi'); await until(() => told !== ''); await quiet(o); return told; };
  expect(await ask()).not.toContain('Short answers.');
  o.engine.saveNote({ id: note!.id, projectId: o.home, everywhere: true, text: note!.text });
  expect(await ask()).toContain('Short answers.');
  // an agent cannot take away what counts everywhere
  expect(o.engine.state().notes).toMatchObject([{ projectId: null }]);
  o.engine.saveNote({ id: note!.id, projectId: there, everywhere: false, text: note!.text });
  expect(o.engine.state().notes).toMatchObject([{ projectId: there, about: 'ceo' }]);
  expect(task(o)).toBeUndefined();
});
