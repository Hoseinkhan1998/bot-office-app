// A chat is deleted: no word of it is left in the data folder, and its forks do not notice.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import type { FakeAgent } from '../src/engine/adapters/fake';
import { lineOf } from '../src/shared/flow';
import type { EngineEvent } from '../src/shared/engine-types';
import { done, give, office, root, simplePm, task, team, until, type Office } from './office';

const WORD = 'PINEAPPLE';
const events = (o: Office, chat: string): EngineEvent[] => o.engine.events({ conversationId: chat, limit: 5000 });
const answers = (o: Office, chat: string): EngineEvent[] => events(o, chat).filter((one) => one.type === 'message' && one.taskId === null && one.data['from'] !== 'ceo');
const turns = (o: Office, chat: string): number => events(o, chat).filter((one) => one.type === 'turn-ended').length;
const chats = (o: Office): string[] => o.engine.state().conversations.map((one) => one.id);
const chat = (o: Office, id: string) => o.engine.state().conversations.find((one) => one.id === id)!;
const quiet = (o: Office) => until(() => team(o).employees.every((one) => one.activity !== 'thinking' && !one.taskId) && o.engine.state().works.length === 0);
const say = async (o: Office, id: string, text: string, to = 'pm', files: Parameters<Office['engine']['send']>[3] = []): Promise<void> => {
  const before = turns(o, id);
  o.engine.send(id, to, text, files);
  await until(() => turns(o, id) > before);
  await quiet(o);
};
const last = (o: Office) => o.adapter.opened.at(-1)!;
const listener = (heard: string[][]) => (agent: FakeAgent): void => { heard.push([...agent.history]); agent.say(`answer ${heard.length}`); };

/** Every file of the office's data, but not the project. */
function data(folder = root): string[] {
  return readdirSync(folder).flatMap((name) => { const path = join(folder, name); return name === 'project' ? [] : statSync(path).isDirectory() ? [path, ...data(path)] : [path]; });
}
/** Where a word still stands, in any of the ways a file could hold it. */
function found(word: string): string[] {
  // three ways to begin a group of base64
  const coded = [0, 1, 2].map((skip) => Buffer.from(' '.repeat(skip) + word).toString('base64').slice(skip ? skip + 1 : 0, -4));
  const forms = [word, word.toLowerCase(), ...coded].map((one) => Buffer.from(one)).concat(Buffer.from(word, 'utf16le'));
  return data().filter((path) => path.includes(word) || (statSync(path).isFile() && forms.some((one) => readFileSync(path).includes(one))));
}
/** What the engine keeps for itself. */
const rows = (o: Office, sql: string): Record<string, unknown>[] => { const db = new DatabaseSync(o.file, { readOnly: true }); try { return db.prepare(sql).all(); } finally { db.close(); } };

describe('nothing is left', () => {
  it('of a chat that has everything in it', async () => {
    let hold = false, refused = '';
    const o = await office({
      PM: async (agent) => {
        if (agent.text.includes('[ask]')) { await agent.tool('ask_ceo', { question: `${WORD}?`, options: [WORD, 'no'] }); return; }
        if (agent.text.includes('[team]')) {
          await agent.tool('hiring_options');
await agent.tool('propose_team', { summary: WORD, people: [{ name: 'Pia', title: WORD, role: 'developer', job: WORD, why: WORD, tool: 'fake', model: 'dev', effort: 'low', level: 'ask' }], lines: [] }).then(({ ok, text }) => { if (!ok) refused = text; });
          return agent.say(WORD);
        }
        if (agent.text.includes('[work]')) { await agent.steps([WORD, 'b'], 1); agent.think(WORD); agent.remark(WORD); await agent.tool('save_note', { about: 'project', text: 'The shop opens at nine.' }); await give(agent, o.ids['Dev']!, 'code', { title: WORD, brief: WORD, acceptance_criteria: [WORD], why: WORD }); return; }
        agent.say(agent.text.includes(WORD) ? `${WORD} answer` : 'hello');
      },
      Dev: async (agent) => {
        if (hold) { await agent.stopped; return; }
        const file = join(o.folder, `${WORD}.txt`);
        await agent.edit(file, () => writeFileSync(file, `${WORD} ${agent.history.length}\n`));
        await agent.command(`echo ${WORD}`);
        agent.think(WORD);
        if (/^Task/m.test(agent.text) || agent.text.includes('T1')) await done(agent, { summary: WORD, learned: [WORD], problems: [WORD] });
        agent.say(WORD);
      },
    }, { Dev: 'trusted' });
    const keep = o.engine.newConversation(o.home, 'another chat').id;
    await say(o, keep, 'hello');
    const own = join(root, 'project', 'notes.txt');
    writeFileSync(own, WORD);
    const kept = o.engine.keepFile(own);
    await say(o, o.chat, `${WORD} hello`, 'pm', [{ name: `${WORD}.png`, mime: 'image/png', data: Buffer.from(`xx${WORD}`).toString('base64') }, { name: kept.name, mime: 'text/plain', data: '', kept: kept.kept, size: kept.size }]);
    await say(o, o.chat, `[work] ${WORD}`);
    await until(() => o.engine.tasks().length > 0);
    await quiet(o);
    await say(o, o.chat, `direct ${WORD}`, o.ids['Dev']);
    await say(o, o.chat, `[team] ${WORD}`);
    await say(o, o.chat, `[ask] ${WORD}`);
    expect(refused).toBe('');
    o.engine.changeConversation(o.chat, { title: `${WORD} title`, pinned: true });
    // the PM and Dev hear of it with their next message
    const writer = o.engine.tasks().find((one) => o.engine.backward(one.id).some((file) => file.state === 'ready'))!;
    o.engine.undoWork(writer.id);
    hold = true;
    o.engine.send(o.chat, o.ids['Dev']!, `long ${WORD}`);
    await until(() => o.engine.state().works.length > 0);
    o.engine.send(o.chat, o.ids['Dev']!, `waits ${WORD}`);
    expect(o.engine.state().queue).toHaveLength(1);
    const draft = o.engine.keepFile(own);

    const native = rows(o, 'SELECT native FROM sessions').map((row) => String(row['native']));
    const tasks = o.engine.tasks().map((one) => one.id);
    for (const table of ['events', 'tasks', 'questions', 'proposals', 'courses', 'files', 'attachments', 'notes']) expect([table, rows(o, `SELECT * FROM ${table}`).length > 0]).toEqual([table, true]);
    expect(found(WORD).length).toBeGreaterThan(2);
    expect(o.engine.beforeDelete([o.chat])).toMatchObject([{ id: o.chat, fork: false, busy: true, unjoined: [] }]);
    const others = JSON.stringify(events(o, keep));
    // a command that a sandbox stopped; another project keeps its own
    const side = new DatabaseSync(o.file);
    for (const [project, command] of [[o.home, `echo ${WORD}`], ['other', 'npm test']] as const) side.prepare('INSERT INTO walled VALUES (?, ?)').run(project, command);
    side.close();

    await o.engine.deleteConversations([o.chat], false, [draft.kept, '../project', 'Fnothing']);
    expect(rows(o, `SELECT name FROM sqlite_schema WHERE type = 'table'`).flatMap(({ name }) => rows(o, `SELECT * FROM "${String(name)}"`).map((row) => JSON.stringify(row)).filter((row) => row.includes(WORD) || row.includes(o.chat)).map((row) => `${String(name)} ${row.slice(0, 300)}`))).toEqual([]);
    expect(found(WORD)).toEqual([]);
    expect(found(o.chat)).toEqual([]);
    for (const table of ['tasks', 'questions', 'proposals', 'approvals', 'files', 'attachments', 'notes', 'courses']) expect([table, rows(o, `SELECT * FROM ${table}`).filter((row) => JSON.stringify(row).includes(o.chat) || tasks.some((id) => JSON.stringify(row).includes(`"${id}"`)))]).toEqual([table, []]);
    expect(rows(o, 'SELECT * FROM walled')).toEqual([{ project: 'other', command: 'npm test' }]);
    // only the session of the chat that stays
    expect(native.filter((one) => found(one).length)).toHaveLength(1);
    expect(existsSync(join(root, 'files')) ? readdirSync(join(root, 'files')) : []).toEqual([]);
    expect(chats(o)).toEqual([keep]);
    expect(o.engine.state().queue).toEqual([]);
    expect(JSON.stringify(events(o, keep))).toBe(others);
    // what the team learned there and the files of the project stay
    expect(o.engine.state().notes.map((one) => one.text)).toEqual(['The shop opens at nine.']);
    expect(readFileSync(own, 'utf8')).toBe(WORD);
    expect(o.log.at(-1)).toMatchObject({ type: 'deleted', data: { chats: [o.chat] } });
    // the log is again one that nobody can change
    const db = new DatabaseSync(o.file);
    expect(() => db.exec('DELETE FROM events')).toThrow(/append-only/);
    expect(() => db.exec("UPDATE events SET type = 'x'")).toThrow(/append-only/);
    db.close();
    // and the chat that stays goes on
    hold = false;
    await say(o, keep, 'still there?');
    await o.engine.close();
    expect(found(o.chat)).toEqual([]);
  });

  it('comes back from a run that ends late, or from a second click', async () => {
    let late = (): void => {}, free = (): void => {};
    const gone = new Promise<void>((open) => { free = open; });
    const o = await office({ PM: async (agent) => {
      if (!agent.text.includes(WORD)) return agent.say('ok');
      late = () => { agent.say(`${WORD} late`); agent.think(WORD); agent.remark(WORD); void agent.tool('ask_ceo', { question: WORD, options: [] }).catch(() => {}); agent.end('completed'); };
      await gone;
    } });
    o.adapter.deaf = true;
    o.engine.sendToPm(o.chat, WORD);
    await until(() => o.engine.busy({ projectId: o.home, id: 'pm' }));
    const before = o.log.filter((one) => one.type === 'deleted').length;
    const twice = [o.engine.deleteConversations([o.chat], false), o.engine.deleteConversations([o.chat], false)];
    // nothing begins there meanwhile
    expect(() => o.engine.sendToPm(o.chat, 'x')).toThrow(/does not exist/);
    expect(() => o.engine.fork(o.chat)).toThrow(/does not exist/);
    late();
    await Promise.all(twice);
    late();
    free();
    await new Promise((open) => setTimeout(open, 200));
    await o.engine.deleteConversations([o.chat], true);
    expect(o.log.filter((one) => one.type === 'deleted').length - before).toBe(1);
    expect(o.log.at(-1)!.type).toBe('deleted');
    expect(chats(o)).toEqual([]);
    expect(found(WORD)).toEqual([]);
  });

  it('only when all of it can go, and what a crash left behind goes at the next start', async () => {
    const o = await office({ PM: (agent) => agent.say(`${WORD} yes`) });
    const own = join(root, 'project', 'a.txt');
    writeFileSync(own, WORD);
    const kept = o.engine.keepFile(own);
    await say(o, o.chat, WORD, 'pm', [{ name: 'a.txt', mime: 'text/plain', data: '', kept: kept.kept, size: kept.size }]);
    const before = JSON.stringify(events(o, o.chat));
    const db = new DatabaseSync(o.file);
    db.exec("CREATE TRIGGER stuck BEFORE DELETE ON conversations BEGIN SELECT RAISE(ABORT, 'power cut'); END;");
    await expect(o.engine.deleteConversations([o.chat], false)).rejects.toThrow(/power cut/);
    expect(JSON.stringify(events(o, o.chat).slice(0, JSON.parse(before).length))).toBe(before);
    expect(existsSync(join(root, 'files', kept.kept, 'a.txt'))).toBe(true);
    expect(() => db.exec('DELETE FROM events')).toThrow(/append-only/);
    // it can be used as before
    db.exec('DROP TRIGGER stuck');
    await say(o, o.chat, 'again');
    await o.engine.deleteConversations([o.chat], false);
    expect(found(WORD)).toEqual([]);
    // the app ended between the data and the files
    await o.engine.close();
    mkdirSync(join(root, 'files', 'F0123456789'), { recursive: true });
    writeFileSync(join(root, 'files', 'F0123456789', 'x.txt'), WORD);
    db.exec(`INSERT INTO kept VALUES ('wiping', '["F0123456789"]')`);
    db.close();
    const next = await office(o.roles, {}, o);
    expect(found(WORD)).toEqual([]);
    expect(existsSync(join(root, 'files', 'F0123456789'))).toBe(false);
    expect(rows(next, `SELECT * FROM kept WHERE key = 'wiping'`)).toEqual([]);
  });

  it('never gives a number of a deleted task to another one', async () => {
    const o = await office({ PM: simplePm(async (agent) => { await give(agent, o.ids['Dev']!); }), Dev: async (agent) => { await done(agent); } }, { Dev: 'trusted' });
    const second = o.engine.newConversation(o.home, 'b').id;
    for (const id of [o.chat, second]) { o.engine.sendToPm(id, 'go'); await until(() => o.engine.tasks().some((one) => one.conversationId === id && one.status === 'accepted')); await quiet(o); }
    await o.engine.deleteConversations([second], false);
    expect(o.engine.tasks().map((one) => one.id)).toEqual(['T1']);
    const third = o.engine.newConversation(o.home, 'c').id;
    o.engine.sendToPm(third, 'go');
    await until(() => o.engine.tasks().length === 2);
    expect(o.engine.tasks()[1]!.id).toBe('T3');
    await quiet(o);
  });
});

describe('what stands in the way', () => {
  it('is work that is not joined, until it is thrown away', async () => {
    const o = await office({
      PM: simplePm(async (agent) => { await give(agent, o.ids['Dev']!); }),
      Dev: async (agent) => { const file = join(last(o).folder, 'b.txt'); await agent.edit(file, () => writeFileSync(file, WORD)); await agent.stopped; },
    }, { Dev: 'trusted' });
    o.engine.setRoutes(o.home, [lineOf({ from: 'pm', to: o.ids['Dev']!, together: true })]);
    execFileSync('git', ['init', '-q'], { cwd: o.folder });
    writeFileSync(join(o.folder, 'a.txt'), 'a');
    o.engine.sendToPm(o.chat, 'go');
    await until(() => o.adapter.opened.length > 1 && existsSync(join(last(o).folder, 'b.txt')));
    // while somebody works there nothing is stopped for a deletion that cannot be
    await expect(o.engine.deleteConversations([o.chat], false)).rejects.toMatchObject({ code: 'chat-unjoined' });
    expect(task(o).status).toBe('running');
    await o.engine.stopAll(o.chat);
    expect(o.engine.beforeDelete([o.chat])[0]!.unjoined.map((one) => one.id)).toEqual(['T1']);
    const other = o.engine.newConversation(o.home, 'b').id;
    await expect(o.engine.deleteConversations([other, o.chat], false)).rejects.toMatchObject({ code: 'chat-unjoined' });
    expect(chats(o)).toEqual([o.chat, other]);
    await o.engine.dropWork('T1');
    await o.engine.deleteConversations([other, o.chat], false);
    expect(chats(o)).toEqual([]);
    expect(found(WORD)).toEqual([]);
  });

  it('is a project that is not in the list', async () => {
    const o = await office({ PM: (agent) => agent.say('ok') });
    o.engine.removeProject(o.home);
    await expect(o.engine.deleteConversations([o.chat], false)).rejects.toMatchObject({ code: 'no-project' });
  });
});

describe('a fork whose source is gone', () => {
  it('still has its first word from the session of the source', async () => {
    const heard: string[][] = [];
    const o = await office({ PM: listener(heard) });
    await say(o, o.chat, 'one');
    const point = answers(o, o.chat)[0]!.seq!;
    await say(o, o.chat, WORD);
    const early = o.engine.fork(o.chat, point).id, all = o.engine.fork(o.chat).id;
    o.engine.changeConversation(o.chat, { title: 'the old name' });
    await o.engine.deleteConversations([o.chat], false);
    expect(found('the old name')).toEqual([]);
    expect(events(o, all).at(-1)).toMatchObject({ type: 'forked', data: { title: null } });
    expect(chat(o, all).under).toBeUndefined();
    await say(o, early, 'what do you know?');
    expect(last(o).fork).toMatchObject({ point: '1', whole: false });
    expect(heard.at(-1)!.join('|')).not.toContain(WORD);
    await say(o, all, 'and you?');
    expect(last(o).fork).toMatchObject({ point: '2', whole: true });
    expect(heard.at(-1)!.join('|')).toMatch(/one.*PINEAPPLE.*and you/s);
    expect(heard.at(-1)!.join('|')).not.toMatch(/office log/);
    // a fork of it goes on from what it has, also from before
    const next = o.engine.fork(all, answers(o, all)[0]!.seq!).id;
    await say(o, next, 'third');
    expect(last(o).fork).toMatchObject({ point: '1' });
    for (const id of [next, early, all]) await o.engine.deleteConversations([id], false);
    expect(found(WORD)).toEqual([]);
    expect(rows(o, `SELECT * FROM kept WHERE key GLOB 'stone-*'`)).toEqual([]);
    expect(rows(o, 'SELECT * FROM sessions')).toEqual([]);
  });

  it('keeps the finished work it shows, until the last one that shows it is gone', async () => {
    const o = await office({
      PM: simplePm(async (agent) => { await give(agent, o.ids['Dev']!, 'code', { title: WORD }); }),
      Dev: async (agent) => { const file = join(o.folder, 'a.txt'); await agent.edit(file, () => writeFileSync(file, WORD)); await done(agent, { summary: WORD }); },
    }, { Dev: 'trusted' });
    await say(o, o.chat, 'go', 'pm', [{ name: 'a.png', mime: 'image/png', data: Buffer.from(`xx${WORD}`).toString('base64') }]);
    await until(() => task(o).status === 'accepted');
    await until(() => answers(o, o.chat).length > 0);
    await quiet(o);
    const one = o.engine.fork(o.chat).id, two = o.engine.fork(one).id;
    const looks = (id: string): string => JSON.stringify([events(o, id).filter((event) => event.type !== 'forked'), o.engine.courses(id), o.engine.diff('T1'), o.engine.coursesOf('T1'), o.engine.events({ taskId: 'T1' })]);
    const before = [looks(one), looks(two)];
    const picture = (events(o, one).flatMap((event) => (event.data['files'] as { id: string }[] | undefined) ?? []))[0]!.id;
    await o.engine.deleteConversations([o.chat], false);
    expect([looks(one), looks(two)]).toEqual(before);
    expect(o.engine.attachment(picture)?.name).toBe('a.png');
    expect(task(o)).toMatchObject({ status: 'accepted', title: WORD });
    expect(() => o.engine.continueTask('T1')).toThrow();
    // what it did can still be taken back, and both hear of it
    expect(o.engine.undoWork('T1')).toMatchObject([{ state: 'same' }]);
    expect(events(o, two).at(-1)!.type).toBe('taken-back');
    await say(o, two, 'go on');
    await o.engine.deleteConversations([two], false);
    expect(o.engine.courses(one).length).toBeGreaterThan(0);
    expect(task(o).title).toBe(WORD);
    await o.engine.deleteConversations([one], false);
    expect(o.engine.tasks()).toEqual([]);
    expect(o.engine.attachment(picture)).toBeNull();
    expect(found(WORD)).toEqual([]);
    expect(found(o.chat)).toEqual([]);
  });

  it('lies under the next one above when the middle one goes, and all go together when wanted', async () => {
    const o = await office({ PM: (agent) => agent.say('ok') });
    await say(o, o.chat, 'one');
    const b = o.engine.fork(o.chat).id;
    await say(o, b, 'two');
    const c = o.engine.fork(b).id, d = o.engine.fork(c).id;
    await o.engine.deleteConversations([b], false);
    expect([c, d].map((id) => chat(o, id).under)).toEqual([o.chat, c]);
    await say(o, c, 'x');
    expect(last(o).fork).toMatchObject({ point: '2', whole: true });
    expect(o.engine.beforeDelete([o.chat]).map((one) => [one.id, one.fork])).toEqual([[o.chat, false], [c, true], [d, true]]);
    await o.engine.deleteConversations([o.chat], true);
    expect(chats(o)).toEqual([]);
    expect(rows(o, `SELECT * FROM kept WHERE key GLOB 'stone-*'`)).toEqual([]);
  });

  it('finds the same memory as before, whatever is deleted in whatever order', async () => {
    let seed = 7;
    const dice = (n: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
    const o = await office({ PM: (agent) => agent.say('ok'), Dev: (agent) => agent.say('done') }, { Dev: 'read' });
    interface Inside { inherited(chat: string, who: string): unknown; lineage(chat: string): string[] }
    const inside = o.engine as unknown as Inside;
    const people = ['pm', o.ids['Dev']!];
    await say(o, o.chat, 'first');
    for (let round = 0; round < 60; round++) {
      const all = chats(o), pick = all[dice(all.length)]!, what = dice(10);
      if (what < 4) await say(o, pick, `say ${round}`, people[dice(2)]);
      else if (what < 8 || all.length < 3) { const ends = answers(o, pick); o.engine.fork(pick, ends[dice(ends.length)]!.seq!); }
      else {
        const rest = all.filter((id) => id !== pick);
        const look = (): string => JSON.stringify(rest.map((id) => [id, people.map((who) => inside.inherited(id, who)), events(o, id).filter((one) => one.type !== 'forked')]));
        const before = look();
        await o.engine.deleteConversations([pick], false);
        expect(look()).toBe(before);
      }
    }
    expect(rows(o, `SELECT * FROM kept WHERE key GLOB 'stone-*'`).length).toBeGreaterThan(0);
    await o.engine.deleteConversations(chats(o), false);
    expect(rows(o, `SELECT * FROM kept WHERE key GLOB 'stone-*'`)).toEqual([]);
    expect(rows(o, 'SELECT * FROM events WHERE conversation IS NOT NULL')).toEqual([]);
  });
});
