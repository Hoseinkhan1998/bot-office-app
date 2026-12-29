// The list of chats: forks lie under their chat, families stand together, pins and marks.
import { describe, expect, it } from 'vitest';
import { below, families, type Family } from '../src/shared/chats';
import type { Conversation } from '../src/shared/engine-types';
import { done, give, office, until } from './office';

const chat = (id: string, askedAt: number, more: Partial<Conversation> = {}): Conversation => ({ id, projectId: 'P', title: id, createdAt: askedAt, askedAt, ...more });
const drawn = (list: Family[]): string => list.map((family) => family.map((one) => `${'-'.repeat(one.depth)}${one.chat.id}${one.soft ? '?' : ''}`).join(' ')).join(' | ');
const all = [chat('a', 1), chat('b', 5), chat('a1', 2, { under: 'a' }), chat('a2', 9, { under: 'a' }), chat('a11', 3, { under: 'a1' })];

describe('the order of the list', () => {
  it('puts a family where its latest message puts it, and forks under their chat', () => {
    expect(drawn(families(all, all).rest)).toBe('a -a1 --a11 -a2 | b');
  });

  it('moves the forks of a chat that is not shown up to the next one above', () => {
    expect(drawn(families(all.filter((one) => one.id !== 'a1'), all).rest)).toBe('a -a11 -a2 | b');
    expect(drawn(families(all.filter((one) => !one.id.match(/^a1?$/)), all).rest)).toBe('a2 | b | a11');
    // a search shows where it belongs
    expect(drawn(families([all[4]!], all, true).rest)).toBe('a? -a1? --a11');
  });

  it('shows a taken out fork as a chat of its own, with its own forks', () => {
    const now = all.map((one) => (one.id === 'a1' ? { ...one, out: true } : one));
    expect(drawn(families(now, now).rest)).toBe('a -a2 | b | a1 -a11');
    expect(below('a', now).map((one) => one.id)).toEqual(['a2']);
    // the one above it is not there: it does not fall back under the chat it was taken from
    expect(drawn(families(now.filter((one) => one.id !== 'a1'), now).rest)).toBe('a -a2 | b | a11');
  });

  it('keeps pins in the order in which they were set, with their forks', () => {
    const now = all.map((one) => (one.id === 'b' ? { ...one, pinned: 1 } : one.id === 'a1' ? { ...one, pinned: 2 } : one));
    const { pinned, rest } = families(now, now);
    expect(drawn(pinned)).toBe('b | a1 -a11');
    expect(drawn(rest)).toBe('a -a2');
  });
});

describe('what the CEO does with a chat', () => {
  const three = async () => {
    const o = await office({ PM: (agent) => agent.say('hello there') });
    o.engine.sendToPm(o.chat, 'hello');
    await until(() => o.engine.events({ conversationId: o.chat, types: ['turn-ended'] }).length === 1);
    const fork = o.engine.fork(o.chat), second = o.engine.fork(fork.id);
    return { o, a: o.chat, b: fork.id, c: second.id, is: (id: string) => o.engine.state().conversations.find((one) => one.id === id)! };
  };

  it('archives the forks along and brings back just those', async () => {
    const { o, a, b, c, is } = await three();
    expect(is(c).under).toBe(b);
    const own = o.engine.fork(a).id;
    o.engine.changeConversation(own, { archived: true });
    o.engine.changeConversation(a, { archived: true });
    expect([a, b, c].map((id) => is(id).archived)).toEqual([true, true, true]);
    o.engine.changeConversation(a, { archived: false });
    expect([a, b, c, own].map((id) => is(id).archived)).toEqual([false, false, false, true]);
    // a new message brings them back as well
    o.engine.changeConversation(b, { archived: true });
    expect([a, b, c].map((id) => is(id).archived)).toEqual([false, true, true]);
    o.engine.sendToPm(b, 'go on');
    expect([b, c].map((id) => is(id).archived)).toEqual([false, false]);
    // whoever was taken out stays
    o.engine.changeConversation(b, { out: true });
    o.engine.changeConversation(a, { archived: true });
    expect(is(b).archived).toBe(false);
  });

  it('marks as unread until the chat is opened again', async () => {
    const { o, a, b, is } = await three();
    o.engine.watching(a, true);
    o.engine.changeConversation(a, { unread: true });
    expect(is(a)).toMatchObject({ unread: true, state: 'new' });
    // the window goes away and comes back: that is not opening it
    o.engine.watching(a, false);
    o.engine.watching(a, true);
    expect(is(a).unread).toBe(true);
    o.engine.watching(b, true);
    expect(is(a).unread).toBe(true);
    o.engine.watching(a, false);
    expect(is(a).unread).toBe(true);
    o.engine.watching(a, true);
    expect(is(a).unread).toBeUndefined();
    o.engine.changeConversation(b, { unread: true });
    o.engine.changeConversation(a, { unread: true });
    o.engine.readAll(o.home);
    expect([a, b].map((id) => is(id).state)).toEqual([null, null]);
  });

  it('pins in the order of the clicks and asks for a chat of a project that is here', async () => {
    const { o, a, b, is } = await three();
    o.engine.changeConversation(b, { pinned: true });
    o.engine.changeConversation(a, { pinned: true });
    expect(is(a).pinned!).toBeGreaterThan(is(b).pinned!);
    o.engine.changeConversation(b, { pinned: false });
    expect(is(b).pinned).toBeUndefined();
    expect(() => o.engine.changeConversation('C0', { pinned: true })).toThrow(/does not exist/);
    o.engine.removeProject(o.home);
    expect(() => o.engine.changeConversation(a, { pinned: false })).toThrow(/removed/);
    expect(() => o.engine.readAll(o.home)).toThrow(/does not exist/);
  });
});

describe('the talk as a file', () => {
  it('says who said what, with the result of the tasks and without thoughts', async () => {
    const o = await office({
      PM: async (agent) => {
        if (agent.history.length === 1) { agent.think('SECRET thought'); await agent.steps(['SECRET step', 'b'], 1); await give(agent, o.ids['Dev']!, 'code', { title: 'the page' }); return; }
        for (const [, id] of agent.text.matchAll(/^(T\d+) ".*: reported/gm)) await agent.tool('review_result', { task_id: id, decision: 'accept' });
        await agent.tool('ask_ceo', { question: 'Which colour?', options: ['teal', 'red'] });
      },
      Dev: async (agent) => { agent.think('SECRET idea'); await done(agent, { summary: 'The page stands.', changes: ['page.html'] }); },
    }, { Dev: 'trusted' });
    o.engine.changeConversation(o.chat, { title: 'a/b: "page"?' });
    o.engine.sendToPm(o.chat, 'make a page', [{ name: 'plan.txt', mime: 'text/plain', data: 'SECRET file' }]);
    await until(() => o.engine.state().questions.length === 1);
    o.engine.answerQuestion(o.engine.state().questions[0]!.id, 'teal');
    const { name, text } = o.engine.talk(o.chat);
    expect(name).toBe('a b page.md');
    const at = ['# a/b: "page"?', 'make a page', 'plan.txt', 'the page', 'The page stands.', '- page.html', 'Which colour?', 'teal'].map((one) => text.indexOf(one));
    expect(at.every((one, i) => one >= 0 && (i === 0 || one > at[i - 1]!))).toBe(true);
    expect(text).toMatch(/Simulated|نمایشی/);
    expect(text).not.toContain('SECRET');
    expect(() => o.engine.talk('C0')).toThrow(/does not exist/);
  });
});
