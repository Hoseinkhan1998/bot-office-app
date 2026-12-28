// Two projects at once with the same PM and the same three people: both finish, and nothing of one is found in the other.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { FakeAgent } from '../src/engine/adapters/fake';
import { done, give, office, pending, root, until, type Office, type Role } from './office';

const TEAM = ['Ada', 'Ben', 'Cam'];
const text = (o: Office, chat: string): string => JSON.stringify(o.engine.events({ conversationId: chat, limit: 5000 }));

/** Every word anybody says carries the name of the project they were told about. */
async function team(hold: (name: string, where: string, agent: FakeAgent) => Promise<void> = async () => {}): Promise<Office & { second: string }> {
  let o!: Office;
  const mark = (agent: FakeAgent): string => /(tulip|cactus)/.exec(agent.history.join('\n'))![1]!;
  const worker = (name: string): Role => async (agent) => {
    const where = mark(agent);
    const folder = where === 'tulip' ? o.folder : join(root, 'second');
    if (name === 'Ada') await agent.edit(join(folder, 'note.md'), () => writeFileSync(join(folder, 'note.md'), `${where}\n`));
    await hold(name, where, agent);
    await agent.command(`node ${where}-${name}.mjs`, { exitCode: 0 });
    await done(agent, { summary: `${where} by ${name}` });
  };
  o = await office({
    PM: async (agent) => {
      const where = mark(agent);
      if (agent.history.length === 1) {
        await agent.tool('ask_ceo', { question: `Which ${where}?`, options: ['red', 'blue'] });
        return agent.say(`one question about the ${where}`);
      }
      if (/^The CEO answers/.test(agent.text)) {
        for (const name of TEAM) await give(agent, o.ids[name]!, name === 'Ada' ? 'code' : 'research', { title: `${where} for ${name}`, brief: `look at the ${where}` });
        return agent.say(`handed out the ${where}`);
      }
      for (const [, id] of agent.text.matchAll(/^(T\d+) ".*: reported/gm)) await agent.tool('review_result', { task_id: id, decision: 'accept' });
      agent.say(`heard of the ${where}`);
    },
    ...Object.fromEntries(TEAM.map((name) => [name, worker(name)])),
  }, { Ben: 'ask', Cam: 'ask' });
  o.engine.setSettings({ maxAgents: 6 });
  mkdirSync(join(root, 'second'), { recursive: true });
  const second = o.engine.newConversation(o.engine.addProject(join(root, 'second'), { from: o.home, alone: false, free: false }).id, 'second').id;
  return Object.assign(o, { second });
}
const begin = async (o: Office & { second: string }): Promise<void> => {
  o.engine.sendToPm(o.chat, 'plant a tulip');
  o.engine.sendToPm(o.second, 'plant a cactus');
  await until(() => o.engine.state().questions.filter((one) => one.answer === null).length === 2);
  expect(o.engine.state().conversations.map((one) => one.state)).toEqual(['waits', 'waits']);
  for (const one of o.engine.state().questions) {
    expect(one.text).toBe(one.conversationId === o.chat ? 'Which tulip?' : 'Which cactus?');
    o.engine.answerQuestion(one.id, 'red');
  }
};

describe('two projects at once', () => {
  it('finishes both with the same people, and every step stays in its own conversation', async () => {
    const o = await team();
    await begin(o);
    // the three of them have something waiting in both projects at the same time
    await until(() => pending(o).length === 6);
    expect(o.engine.state().works.filter((one) => one.employeeId !== 'pm')).toHaveLength(6);
    for (const one of pending(o)) expect(one.what).toContain(one.conversationId === o.chat || o.engine.tasks().find((task) => task.id === one.taskId)?.conversationId === o.chat ? 'tulip' : 'cactus');
    for (const one of pending(o)) o.engine.answerApproval(one.id, 'once');
    await until(() => o.engine.tasks().length === 6 && o.engine.tasks().every((one) => one.status === 'accepted') && !o.engine.state().works.length);
    for (const [chat, own, foreign] of [[o.chat, 'tulip', 'cactus'], [o.second, 'cactus', 'tulip']] as const) {
      const tasks = o.engine.tasks().filter((one) => one.conversationId === chat);
      expect(tasks.map((one) => one.report?.summary).toSorted()).toEqual(TEAM.map((name) => `${own} by ${name}`));
      expect(tasks.flatMap((one) => one.evidence?.commands.map((ran) => ran.command) ?? []).toSorted()).toEqual(TEAM.map((name) => `node ${own}-${name}.mjs`));
      expect(text(o, chat)).toContain(`heard of the ${own}`);
      expect(text(o, chat)).not.toContain(foreign);
    }
    expect(readFileSync(join(o.folder, 'note.md'), 'utf8')).toBe('tulip\n');
    expect(readFileSync(join(root, 'second', 'note.md'), 'utf8')).toBe('cactus\n');
  });

  it('stops one without touching the other', async () => {
    const o = await team();
    await begin(o);
    await until(() => pending(o).length === 6);
    await o.engine.stopAll(o.chat);
    await until(() => pending(o).length === 3);
    expect(pending(o).every((one) => one.what.includes('cactus'))).toBe(true);
    expect(o.engine.state().works.every((one) => one.conversationId === o.second)).toBe(true);
    for (const one of pending(o)) o.engine.answerApproval(one.id, 'once');
    await until(() => !o.engine.state().works.length);
    const of = (chat: string): string[] => o.engine.tasks().filter((one) => one.conversationId === chat).map((one) => one.status);
    expect(of(o.second)).toEqual(['accepted', 'accepted', 'accepted']);
    expect(of(o.chat)).toEqual(['stopped', 'stopped', 'stopped']);
    expect(existsSync(join(root, 'second', 'note.md'))).toBe(true);
  });

  it('is in the order in which the CEO wrote, whoever answers when', async () => {
    const o = await office({ PM: (agent) => agent.say('yes') });
    const second = o.engine.newConversation(o.engine.state().projects[0]!.id, 'second').id;
    const at = (id: string) => o.engine.state().conversations.find((one) => one.id === id)!;
    o.clock.now += 10; o.engine.sendToPm(o.chat, 'one');
    await until(() => !o.engine.state().works.length);
    o.clock.now += 10; o.engine.sendToPm(second, 'two');
    const asked = at(second).askedAt!;
    expect(asked).toBeGreaterThan(at(o.chat).askedAt!);
    o.clock.now += 10;
    await until(() => !o.engine.state().works.length);
    expect(at(second).askedAt).toBe(asked);
  });
});
