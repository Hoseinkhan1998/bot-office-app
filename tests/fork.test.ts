// A chat is forked: the fork has everything up to an answer and nothing behind it, and from there the two are strangers.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import type { FakeAgent } from '../src/engine/adapters/fake';
import { forkBy } from '../src/engine/adapters/common';
import { claudeCan } from '../src/engine/adapters/claude';
import type { EngineEvent } from '../src/shared/engine-types';
import { done, give, office, simplePm, task, until, type Office, team, who } from './office';

const SECRET = 'PINEAPPLE';
const events = (o: Office, chat: string): EngineEvent[] => o.engine.events({ conversationId: chat, limit: 5000 });
const words = (o: Office, chat: string): string[] => events(o, chat).filter((one) => one.type === 'message' && one.taskId === null).map((one) => String(one.data['text']));
const answers = (o: Office, chat: string): EngineEvent[] => events(o, chat).filter((one) => one.type === 'message' && one.taskId === null && one.data['from'] !== 'ceo');
const turns = (o: Office, chat: string): number => events(o, chat).filter((one) => one.type === 'turn-ended').length;
/** Nobody works. Each chat keeps a person of its own alive. */
const quiet = (o: Office) => until(() => team(o).employees.every((one) => one.activity !== 'thinking' && !one.taskId) && o.engine.state().works.length === 0);
/** Says something and waits until the turn is over. */
const say = async (o: Office, chat: string, text: string, to = 'pm'): Promise<void> => {
  const before = turns(o, chat);
  o.engine.send(chat, to, text);
  await until(() => turns(o, chat) > before);
  await quiet(o);
};
const last = (o: Office) => o.adapter.opened.at(-1)!;
/** Everybody answers with how many messages they know, and keeps what they heard. */
const listener = (heard: string[][]) => (agent: FakeAgent): void => { heard.push([...agent.history]); agent.say(`answer ${heard.length}`); };

describe('what a fork shares', () => {
  it('has the talk up to the last answer, starts nobody and leaves the source as it was', async () => {
    const heard: string[][] = [];
    const o = await office({ PM: listener(heard) });
    await say(o, o.chat, 'the word is tulip');
    await say(o, o.chat, 'and the number is 7');
    const before = JSON.stringify(events(o, o.chat)), opened = o.adapter.opened.length;
    const fork = o.engine.fork(o.chat);
    expect(words(o, fork.id)).toEqual(['the word is tulip', 'answer 1', 'and the number is 7', 'answer 2']);
    expect(events(o, fork.id).at(-1)).toMatchObject({ type: 'forked', data: { from: o.chat, seq: answers(o, o.chat).at(-1)!.seq } });
    expect(JSON.stringify(events(o, o.chat))).toBe(before);
    expect(o.adapter.opened.length).toBe(opened);
    expect(fork.title).toMatch(/\(2\)$/);
    expect(o.engine.fork(o.chat).title).toMatch(/\(3\)$/);
    // a fork of the fork counts on instead of stacking numbers
    expect(o.engine.fork(fork.id).title).toMatch(/[^)] \(4\)$/);
  });

  it('refuses a chat without an answer', async () => {
    const o = await office({ PM: () => {} });
    expect(() => o.engine.fork(o.chat)).toThrow(/no finished answer/);
  });

  it('forks a chat of an older version, which kept no session with its turns', async () => {
    const heard: string[][] = [];
    let o!: Office;
    const answer = listener(heard);
    o = await office({ PM: (agent) => { o.clock.now += 1000; answer(agent); } });
    await say(o, o.chat, 'tulip');
    await say(o, o.chat, SECRET);
    await o.engine.close();
    const file = new DatabaseSync(o.file);
    file.exec("DROP TRIGGER events_keep; UPDATE events SET data = json_remove(data, '$.session') WHERE type = 'turn-ended'; CREATE TRIGGER events_keep BEFORE UPDATE ON events BEGIN SELECT RAISE(ABORT, 'the event log is append-only'); END;");
    file.close();
    o = await office(o.roles, {}, o);
    const whole = o.engine.fork(o.chat), first = o.engine.fork(o.chat, answers(o, o.chat)[0]!.seq!);
    await say(o, whole.id, 'x');
    expect(last(o).fork).toMatchObject({ point: null, whole: true });
    await say(o, first.id, 'x');
    // nobody can say where the first turn ended in there, so the talk goes along in words
    expect(last(o).fork).toBeUndefined();
    expect(heard.at(-1)!.join()).toContain('tulip');
    expect(heard.at(-1)!.join()).not.toContain(SECRET);
  });

  it('takes nothing that came after the point, in the log or in anybody\'s memory', async () => {
    const heard: string[][] = [];
    const o = await office({ PM: listener(heard) });
    await say(o, o.chat, 'one');
    const point = answers(o, o.chat)[0]!.seq!;
    await say(o, o.chat, SECRET);
    const fork = o.engine.fork(o.chat, point);
    expect(JSON.stringify(events(o, fork.id))).not.toContain(SECRET);
    await say(o, fork.id, 'what do you know?');
    expect(last(o).fork).toMatchObject({ point: '1', whole: false });
    expect(heard.at(-1)!.join('|')).toMatch(/one.*\|.*what do you know/s);
    expect(heard.at(-1)!.join('|') + last(o).instructions).not.toContain(SECRET);
  });

  it('forks while the source works, without the message under way', async () => {
    let go = (): void => {};
    const wait = new Promise<void>((open) => { go = open; });
    const o = await office({ PM: async (agent) => { if (agent.text.includes(SECRET)) await wait; agent.say('ok'); } });
    await say(o, o.chat, 'one');
    o.engine.send(o.chat, 'pm', SECRET);
    await until(() => o.engine.busy(who(o, 'pm')));
    const fork = o.engine.fork(o.chat);
    expect(words(o, fork.id)).toEqual(['one', 'ok']);
    expect(o.engine.state().conversations.find((one) => one.id === fork.id)!.state).not.toBe('works');
    go();
    await quiet(o);
    expect(words(o, o.chat)).toHaveLength(4);
    expect(words(o, fork.id)).toHaveLength(2);
  });
});

describe('the memory of the shared part', () => {
  it('is the session itself, and afterwards neither side hears of the other', async () => {
    const heard: string[][] = [];
    const o = await office({ PM: listener(heard) });
    await say(o, o.chat, 'one');
    const fork = o.engine.fork(o.chat);
    await say(o, fork.id, 'only in the fork');
    expect(last(o).fork).toMatchObject({ whole: true });
    expect(heard.at(-1)!.join('|')).not.toMatch(/office log/);
    await say(o, o.chat, 'only in the source');
    expect(heard.at(-1)!.join('|')).not.toMatch(/only in the fork/);
    await say(o, fork.id, 'again');
    expect(heard.at(-1)!.join('|')).toMatch(/one.*only in the fork.*again/s);
    expect(heard.at(-1)!.join('|')).not.toMatch(/only in the source/);
  });

  it('comes from the log when the source went on and the tool knows no point', async () => {
    const heard: string[][] = [];
    const o = await office({ PM: listener(heard) });
    o.adapter.forks = { point: false, whole: true };
    await say(o, o.chat, 'one');
    const point = answers(o, o.chat)[0]!.seq!;
    await say(o, o.chat, SECRET);
    const fork = o.engine.fork(o.chat, point);
    await say(o, fork.id, 'what do you know?');
    expect(last(o).fork).toBeUndefined();
    expect(heard.at(-1)!).toHaveLength(1);
    expect(heard.at(-1)![0]).toMatch(/office log[^]*CEO: one[^]*answer 1[^]*New message:[^]*what do you know/);
    expect(heard.at(-1)![0]).not.toContain(SECRET);
  });

  it('is the whole session when the source has not gone on, also without points', async () => {
    const heard: string[][] = [];
    const o = await office({ PM: listener(heard) });
    o.adapter.forks = { point: false, whole: true };
    await say(o, o.chat, 'one');
    const fork = o.engine.fork(o.chat);
    await say(o, fork.id, 'two');
    expect(heard.at(-1)!).toHaveLength(2);
  });

  it('comes from the log when the tool cannot fork at all', async () => {
    const heard: string[][] = [];
    const o = await office({ PM: listener(heard) });
    o.adapter.forks = { point: false, whole: false };
    await say(o, o.chat, 'one');
    const fork = o.engine.fork(o.chat);
    await say(o, fork.id, 'two');
    expect(heard.at(-1)![0]).toMatch(/office log[^]*CEO: one/);
  });

  it('does not take a session that went on before the first word in the fork', async () => {
    const heard: string[][] = [];
    const o = await office({ PM: listener(heard) });
    o.adapter.forks = { point: false, whole: true };
    await say(o, o.chat, 'one');
    const fork = o.engine.fork(o.chat);
    await say(o, o.chat, SECRET);
    await say(o, fork.id, 'two');
    expect(heard.at(-1)!.join('|')).not.toContain(SECRET);
    expect(heard.at(-1)![0]).toMatch(/office log/);
  });

  it('goes along through a fork of a fork that nobody spoke in, and through a restart', async () => {
    const heard: string[][] = [];
    const roles = { PM: listener(heard) };
    const o = await office(roles);
    await say(o, o.chat, 'one');
    const point = answers(o, o.chat)[0]!.seq!;
    await say(o, o.chat, SECRET);
    const first = o.engine.fork(o.chat, point);
    const second = o.engine.fork(first.id);
    await o.engine.close();
    const again = await office(roles, {}, o);
    await say(again, second.id, 'two');
    expect(heard.at(-1)!).toHaveLength(2);
    expect(heard.at(-1)!.join('|')).toMatch(/one.*two/s);
    expect(heard.at(-1)!.join('|')).not.toContain(SECRET);
  });

  it('keeps those apart who were spoken to directly', async () => {
    const heard: string[][] = [];
    const o = await office({ PM: () => {}, Sara: listener(heard) });
    const sara = o.ids['Sara']!;
    await say(o, o.chat, 'one', sara);
    const point = answers(o, o.chat)[0]!.seq!;
    await say(o, o.chat, SECRET, sara);
    const fork = o.engine.fork(o.chat, point);
    expect(fork.to).toBe(sara);
    await say(o, fork.id, 'two', sara);
    expect(last(o).fork).toMatchObject({ point: '1' });
    expect(heard.at(-1)!.join('|')).not.toContain(SECRET);
    await say(o, o.chat, 'three', sara);
    expect(heard.at(-1)!.join('|')).not.toMatch(/two/);
  });
});

describe('tasks of the shared part', () => {
  it('are shown as they were then and counted once', async () => {
    const o = await office({ PM: simplePm(async (agent) => { await give(agent, 'Sara'); }), Sara: async (agent) => { writeFileSync(join(o.folder, 'a.txt'), 'x'); await done(agent); } }, { Sara: 'trusted' });
    o.engine.send(o.chat, 'pm', 'make it');
    await until(() => answers(o, o.chat).length > 0 && task(o).status === 'accepted');
    await quiet(o);
    const count = o.engine.tasks().length, reported = o.engine.events({ taskId: 'T1', limit: 5000 }).length;
    const fork = o.engine.fork(o.chat);
    expect(o.engine.tasks()).toHaveLength(count);
    expect(o.engine.events({ taskId: 'T1', limit: 5000 })).toHaveLength(reported);
    const card = events(o, fork.id).find((one) => one.type === 'task')!;
    expect(card).toMatchObject({ taskId: 'T1', data: { was: { id: 'T1', status: 'accepted', report: { summary: 'finished' } } } });
    expect(o.engine.courses(fork.id).length).toBe(o.engine.courses(o.chat).length);
  });

  it('are left out while they are not finished, and one that goes on later stays as it was', async () => {
    let go = (): void => {};
    const wait = new Promise<void>((open) => { go = open; });
    const o = await office({ PM: async (agent) => { if (agent.history.length === 1) await give(agent, 'Sara'); agent.say('given'); }, Sara: async (agent) => { await wait; await done(agent, { summary: SECRET }); } });
    o.engine.send(o.chat, 'pm', 'make it');
    await until(() => answers(o, o.chat).length > 0);
    const fork = o.engine.fork(o.chat);
    expect(events(o, fork.id).some((one) => one.type === 'task')).toBe(false);
    go();
    await until(() => task(o).report !== null);
    await quiet(o);
    expect(JSON.stringify(events(o, fork.id))).not.toContain(SECRET);
    const heard: string[] = [];
    o.roles['PM'] = (agent) => { heard.push(agent.text); agent.say('ok'); };
    await say(o, fork.id, 'and now?');
    expect(heard[0]).toMatch(/still under way \(T1\)/);
    expect(heard[0]).not.toContain(SECRET);
  });

  it('leaves a question that waits with the source, and has one that was answered', async () => {
    const o = await office({ PM: async (agent) => { if (agent.history.length === 2) await agent.tool('ask_ceo', { question: 'red or blue?' }); agent.say('ok'); } });
    await say(o, o.chat, 'one');
    o.engine.send(o.chat, 'pm', 'two');
    await until(() => o.engine.state().questions.length === 1);
    const early = o.engine.fork(o.chat);
    expect(JSON.stringify(events(o, early.id))).not.toMatch(/red or blue/);
    o.engine.answerQuestion(o.engine.state().questions[0]!.id, 'blue');
    await until(() => turns(o, o.chat) >= 2);
    await quiet(o);
    const late = o.engine.fork(o.chat);
    expect(events(o, late.id).find((one) => one.type === 'question')!.data).toMatchObject({ answer: 'blue' });
  });

  it('are taken back in both at once', async () => {
    const o = await office({ PM: () => {}, Sara: async (agent) => { if (agent.history.length === 1) await agent.edit(join(o.folder, 'a.txt'), () => writeFileSync(join(o.folder, 'a.txt'), 'x')); agent.say('done'); } }, { Sara: 'trusted' });
    writeFileSync(join(o.folder, 'a.txt'), 'old');
    await say(o, o.chat, 'change it', o.ids['Sara']!);
    const fork = o.engine.fork(o.chat);
    await o.engine.undoWork('T1');
    for (const chat of [o.chat, fork.id]) expect(events(o, chat).filter((one) => one.type === 'taken-back')).toHaveLength(1);
  });
});

describe('a fork that fails', () => {
  for (const when of ['opening', 'speaking'] as const) {
    it(`${when}: the first message arrives once, with the talk in words`, async () => {
      const heard: string[][] = [];
      const o = await office({ PM: listener(heard) });
      await say(o, o.chat, 'tulip');
      const fork = o.engine.fork(o.chat);
      o.adapter.forkDies = when;
      const before = heard.length, opened = o.adapter.opened.length;
      o.engine.sendToPm(fork.id, 'FIRST', [{ name: 'a.png', mime: 'image/png', data: 'AAAA' }]);
      await until(() => heard.length > before);
      await quiet(o);
      expect(heard).toHaveLength(before + 1);
      // one new session after the fork that failed, and it got everything in one message
      expect(o.adapter.opened.slice(opened).map((one) => one.fork !== undefined)).toEqual([true, false]);
      const got = heard.at(-1)!;
      expect(got).toHaveLength(1);
      expect(got[0]!.split('FIRST')).toHaveLength(2);
      expect(got[0]).toContain('tulip');
      // the CEO sees one message and one answer, and no trouble
      expect(words(o, fork.id).filter((one) => one === 'FIRST')).toHaveLength(1);
      expect(events(o, fork.id).filter((one) => one.type === 'problem')).toEqual([]);
      expect(events(o, fork.id).filter((one) => one.type === 'turn-ended' && one.data['shared'] === undefined)).toHaveLength(1);
      // and from there it goes on in the new session
      await say(o, fork.id, 'SECOND');
      expect(heard.at(-1)).toHaveLength(2);
    });
  }

  it('is not said again once anything came back', async () => {
    const heard: string[][] = [];
    const o = await office({ PM: (agent) => { heard.push([...agent.history]); agent.say('half'); if (heard.length === 2) agent.end('crashed', 'gone'); } });
    await say(o, o.chat, 'tulip');
    const fork = o.engine.fork(o.chat);
    await say(o, fork.id, 'FIRST');
    expect(heard).toHaveLength(2);
    expect(events(o, fork.id).some((one) => one.type === 'problem')).toBe(true);
  });
});

describe('the source and the fork', () => {
  it('are renamed and archived each alone', async () => {
    const o = await office({ PM: (agent) => agent.say('ok') });
    await say(o, o.chat, 'one');
    const fork = o.engine.fork(o.chat);
    const title = (id: string) => o.engine.state().conversations.find((one) => one.id === id)!;
    const old = title(o.chat).title;
    o.engine.changeConversation(fork.id, { title: 'other', archived: true });
    expect(title(o.chat).title).toBe(old);
    expect(title(o.chat).archived).toBeFalsy();
    o.engine.changeConversation(o.chat, { archived: true });
    expect(title(fork.id).title).toBe('other');
    expect(o.engine.search('one').toSorted()).toEqual([o.chat, fork.id].toSorted());
  });
});

describe('how the tools fork', () => {
  it('takes the point where there is one and never more than is wanted', () => {
    const can = { point: true, whole: true }, old = { point: false, whole: true }, none = { point: false, whole: false };
    expect(forkBy({ id: 'a', point: 'p', whole: false }, can)).toBe('point');
    expect(forkBy({ id: 'a', point: null, whole: true }, can)).toBe('whole');
    expect(forkBy({ id: 'a', point: 'p', whole: true }, old)).toBe('whole');
    expect(() => forkBy({ id: 'a', point: 'p', whole: false }, old)).toThrow(/in the middle/);
    expect(() => forkBy({ id: 'a', point: null, whole: false }, can)).toThrow();
    expect(() => forkBy({ id: 'a', point: 'p', whole: true }, none)).toThrow(/cannot fork/);
  });
  it('knows an old Claude Code by its help', () => {
    const help = (more = ''): string => `  auth\n${['input-format', 'output-format', 'setting-sources', 'mcp-config', 'strict-mcp-config', 'disable-slash-commands', 'tools', 'session-id', 'resume'].map((one) => `  --${one} x\n`).join('')}  --permission-mode <mode> (choices: "manual")\n${more}`;
    expect(claudeCan(help())!.whole).toBe(false);
    expect(claudeCan(help('  --fork-session  x\n'))!.whole).toBe(true);
  });
});
