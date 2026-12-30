// Returns that cannot help, because what stopped the work is not in the hands of the team.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { done, give, office, pending, quiet, task, until, type Office, type Role } from './office';

const blocked: Role = async (agent) => { await agent.command('npm test'); await done(agent, { status: 'blocked', summary: 'npm test was refused' }); };
/** Every report is returned the same way; the answers of the office are kept. */
const stubborn = (answers: { ok: boolean; text: string }[], extra: (round: number) => object): Role => async (agent) => {
  if (agent.history.length === 1) return void (await give(agent, 'Sara'));
  if (/^T1 .*: (reported|failed|blocked)/m.test(agent.text)) answers.push(await agent.tool('review_result', { task_id: 'T1', decision: 'return', reason: 'please run npm test', ...extra(answers.length) }));
};
const refuseAll = async (o: Office, when: () => boolean): Promise<void> => {
  await until(() => { for (const one of pending(o)) o.engine.answerApproval(one.id, 'refuse'); return when(); });
};

it('refuses to return what the CEO did not allow, until there is another way or a word of the CEO', async () => {
  const answers: { ok: boolean; text: string }[] = [];
  const o = await office({ PM: stubborn(answers, () => ({})), Sara: blocked });
  o.engine.sendToPm(o.chat, 'go');
  await refuseAll(o, () => answers.length === 1);
  await quiet(o);
  expect(answers[0]).toMatchObject({ ok: false });
  expect(answers[0]!.text).toMatch(/"npm test" was not allowed[\s\S]*other_way[\s\S]*Tell the CEO/);
  expect(task(o)).toMatchObject({ status: 'blocked', returns: 0 });
  // the CEO has said something, so it can be tried again
  o.roles['PM'] = async (agent) => { if (/you may/.test(agent.text)) answers.push(await agent.tool('review_result', { task_id: 'T1', decision: 'return', reason: 'run npm test now' })); };
  o.roles['Sara'] = async (agent) => { await agent.command('npm test'); await done(agent); };
  o.engine.sendToPm(o.chat, 'you may run it');
  await until(() => pending(o).length === 1);
  o.engine.answerApproval(pending(o)[0]!.id, 'once');
  await until(() => task(o).status === 'reported');
  expect(answers[1]!.ok).toBe(true);
});

it('allows one other way, and a second only after the first one brought something', async () => {
  const answers: { ok: boolean; text: string }[] = [];
  let rounds = 0;
  const said: string[] = [];
  const o = await office({
    PM: stubborn(answers, (round) => ({ other_way: `way ${round + 1}` })),
    Sara: async (agent) => {
      said.push(agent.text);
      if (++rounds === 2) await agent.edit(join(o.folder, 'a.txt'), () => writeFileSync(join(o.folder, 'a.txt'), 'x'));
      await blocked(agent);
    },
  });
  o.engine.setSettings({ retryLimit: 6 });
  o.engine.sendToPm(o.chat, 'go');
  await refuseAll(o, () => answers.length === 3);
  expect(answers.map((one) => one.ok)).toEqual([true, true, false]);
  expect(answers[2]!.text).toMatch(/another way was already tried/);
  expect(said[1]).toMatch(/without what was refused:\nway 1/);
  expect(task(o)).toMatchObject({ status: 'blocked', returns: 2 });
});

it('refuses to return only when the sandbox was not ready twice, and lets other faults go back as before', async () => {
  const answers: { ok: boolean; text: string }[] = [];
  let rounds = 0;
  const o = await office({ PM: stubborn(answers, () => ({})), Sara: async (agent) => { if (++rounds === 1) return agent.end('crashed'); agent.end('sandbox'); } });
  o.engine.sendToPm(o.chat, 'go');
  await until(() => answers.length === 3);
  expect(answers.map((one) => one.ok)).toEqual([true, true, false]);
  expect(answers[2]!.text).toMatch(/protected area[\s\S]*another tool[\s\S]*ask_ceo/);
});

it('asks for another way when a finished task is returned to do what was refused', async () => {
  const answers: { ok: boolean; text: string }[] = [];
  const o = await office({ PM: stubborn(answers, () => ({})), Sara: async (agent) => { await agent.command('npm test'); await done(agent); } });
  o.engine.sendToPm(o.chat, 'go');
  await refuseAll(o, () => answers.length === 1);
  expect(answers[0]).toMatchObject({ ok: false });
});
