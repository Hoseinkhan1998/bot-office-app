import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { circleOf, draw, limitOf, lineOf, odditiesOf, type RouteInput } from '../src/shared/flow';
import { done, give, office, pending, quiet, simplePm, task, until, type Office, type Role } from './office';

/** Lines written as "Sara>Omid". */
const lines = (o: Office, ...all: [string, Partial<RouteInput>?][]): void => {
  const id = (name: string): string => (name === 'PM' ? 'pm' : o.ids[name]!);
  o.engine.setRoutes(all.map(([line, rest]) => { const [from, to] = line.split('>'); return { from: id(from!), to: id(to!), ...rest }; }));
};
const pass = (when: 'always' | 'success' | 'failure', rest: Partial<RouteInput> = {}): Partial<RouteInput> => ({ kind: 'pass', when, ...rest });
const messagesToPm = (o: Office): string[] => o.log.filter((event) => event.type === 'agent-said' || event.type === 'message').map((event) => String(event.data['text']));
const handovers = (o: Office): string[] => {
  const name = (id: unknown): string => (id === 'pm' ? 'PM' : Object.entries(o.ids).find(([, one]) => one === id)?.[0] ?? '?');
  return o.log.filter((event) => event.type === 'handover').map((event) => `${name(event.data['from'])}>${name(event.data['to'])} ${event.data['what']}`);
};
/** Finds faults the first `bad` times. */
const strict = (bad: number, texts: string[] = []): Role => {
  let seen = 0;
  return async (agent) => {
    texts.push(agent.text);
    if (seen++ < bad) await done(agent, { verdict: 'fail', summary: `fault ${seen}`, problems: ['the answer is wrong'] });
    else await done(agent);
  };
};
const start = async (roles: Record<string, Role>, ...drawing: [string, Partial<RouteInput>?][]): Promise<Office> => {
  const o = await office({ PM: simplePm(async (agent) => { await give(agent, 'Sara'); }), ...roles });
  lines(o, ...drawing);
  return o;
};

describe('work that moves along the drawing', () => {
  it('sends a good result on without asking the PM, and reports the whole chain once', async () => {
    let brief = '';
    const news: string[] = [];
    const o = await start({
      PM: async (agent) => { if (agent.history.length > 1) news.push(agent.text); await simplePm(async (first) => { await give(first, 'Sara', 'code', { for_next: 'look at the error messages too' }); })(agent); },
      Sara: async (agent) => { await done(agent, { summary: 'sara finished' }); },
      Omid: async (agent) => { brief = agent.text; await done(agent); },
    }, ['PM>Sara'], ['Sara>Omid', pass('success')]);
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o, 'T2')?.status === 'accepted');
    await quiet(o);
    expect(task(o).status).toBe('accepted');
    expect(brief).toContain('sara finished');
    expect(brief).toContain('look at the error messages too');
    expect(news).toHaveLength(1);
    expect(news[0]).toContain('T1, T2 belong together');
    expect(handovers(o)).toEqual(['PM>Sara task', 'Sara>Omid task', 'Omid>PM report']);
  });

  it('sends work back after a failed review until it passes', async () => {
    const heard: string[] = [], seen: string[] = [];
    const o = await start({ Sara: async (agent) => { heard.push(agent.text); await done(agent); }, Omid: strict(2, seen) },
      ['PM>Sara'], ['Sara>Omid', pass('success')], ['Omid>Sara', pass('failure', { retry: 3 })]);
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o, 'T2')?.status === 'accepted');
    await quiet(o);
    expect(heard).toHaveLength(3);
    expect(heard[1]).toContain('the answer is wrong');
    expect(seen).toHaveLength(3);
    expect(task(o).returns).toBe(2);
    expect(o.engine.state().tasks).toHaveLength(2);
    expect(handovers(o)).toEqual(['PM>Sara task', 'Sara>Omid task', 'Omid>Sara return', 'Sara>Omid task', 'Omid>Sara return', 'Sara>Omid task', 'Omid>PM report']);
  });

  it('stops a circle at the limit of its line and leaves the decision to the CEO', async () => {
    let work = 0;
    const o = await start({ Sara: async (agent) => { work++; await done(agent); }, Omid: strict(99) },
      ['PM>Sara'], ['Sara>Omid', pass('always')], ['Omid>Sara', pass('failure', { retry: 2 })]);
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o)?.status === 'failed');
    await quiet(o);
    expect(work).toBe(3);
    expect(task(o).cause?.code).toBe('retry-limit');
    expect(o.log.some((event) => event.type === 'needs-ceo')).toBe(true);
    // the CEO lets it go on: the counting starts again
    o.engine.continueTask('T1');
    await until(() => work === 6 && task(o).status === 'failed');
  });

  it('uses the general limit for a circle without one', async () => {
    let work = 0;
    const o = await start({ Sara: async (agent) => { work++; await done(agent); }, Omid: strict(99) }, ['PM>Sara'], ['Sara>Omid', pass('success')], ['Omid>Sara', pass('failure')]);
    const limit = o.engine.state().settings.retryLimit;
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o)?.status === 'failed');
    expect(work).toBe(limit + 1);
  });

  it.each((['always', 'success', 'failure'] as const).flatMap((when) => [[when, true], [when, false]] as const))('follows a line that counts %s when the work is good: %s', async (when, good) => {
      const o = await start({
        Sara: async (agent) => { if (good) await done(agent); else await agent.tool('submit_report', { status: 'failed', summary: 'could not' }); },
        Omid: async (agent) => { await done(agent); },
      }, ['PM>Sara'], ['Sara>Omid', pass(when)]);
      o.engine.sendToPm(o.chat, 'go');
      const follows = when === 'always' || (when === 'success') === good;
      await until(() => ['accepted', 'failed'].includes(task(o)?.status) && (!follows || task(o, 'T2')?.status === 'accepted'));
      await quiet(o);
      expect(o.engine.state().tasks).toHaveLength(follows ? 2 : 1);
  });

  it('chooses between a good and a bad way', async () => {
    const o = await start({ Sara: async (agent) => { await done(agent, {}); }, Omid: strict(1), Reza: async (agent) => { await done(agent); }, Mina: async (agent) => { await done(agent); } },
      ['PM>Sara'], ['Sara>Omid', pass('success')], ['Omid>Reza', pass('failure')], ['Omid>Mina', pass('success')]);
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o, 'T3')?.status === 'accepted');
    expect(task(o, 'T3').to).toBe(o.ids['Reza']);
    expect(o.engine.state().tasks).toHaveLength(3);
  });

  it('starts later work only after the whole chain, and only once', async () => {
    const order: string[] = [];
    const o = await office({
      PM: simplePm(async (agent) => { const first = await give(agent, 'Sara'); await give(agent, 'Reza', 'writing', { after: [first.data['task_id']] }); }),
      Sara: async (agent) => { order.push('Sara'); await done(agent); },
      Omid: async (agent) => { order.push('Omid'); await strictOnce(agent); },
      Reza: async (agent) => { order.push('Reza'); await done(agent); },
    });
    const strictOnce = strict(1);
    lines(o, ['PM>Sara'], ['PM>Reza'], ['Sara>Omid', pass('success')], ['Omid>Sara', pass('failure', { retry: 2 })]);
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o, 'T2')?.status === 'accepted');
    await quiet(o);
    expect(order).toEqual(['Sara', 'Omid', 'Sara', 'Omid', 'Reza']);
  });

  it('hears two reviewers together before the work goes back', async () => {
    const heard: string[] = [];
    let first = true;
    const slow = strict(1);
    const o = await start({
      Sara: async (agent) => { heard.push(agent.text); await done(agent); },
      Omid: strict(1),
      Reza: async (agent) => { if (first) { first = false; await new Promise((r) => setTimeout(r, 80)); } await slow(agent); },
    }, ['PM>Sara'], ['Sara>Omid', pass('success')], ['Sara>Reza', pass('success')], ['Omid>Sara', pass('failure', { retry: 2 })], ['Reza>Sara', pass('failure', { retry: 2 })]);
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o)?.status === 'accepted');
    await quiet(o);
    expect(heard).toHaveLength(2);
    expect(heard[1]).toContain('T2');
    expect(heard[1]).toContain('T3');
  });

  it('does not send work back because a tool broke down', async () => {
    let work = 0;
    const o = await start({ Sara: async (agent) => { work++; await done(agent); }, Omid: async (agent) => { agent.end('failed', 'boom'); } },
      ['PM>Sara'], ['Sara>Omid', pass('success')], ['Omid>Sara', pass('failure', { retry: 5 })]);
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o, 'T2')?.status === 'failed');
    await quiet(o);
    expect(work).toBe(1);
  });
});

describe('stops for the CEO', () => {
  it('waits for a yes before work moves along a line, however long that takes', async () => {
    let worked = false;
    const o = await start({ Sara: async (agent) => { await done(agent); }, Omid: async (agent) => { worked = true; await done(agent); } },
      ['PM>Sara'], ['Sara>Omid', pass('success', { approval: true })]);
    o.engine.sendToPm(o.chat, 'go');
    await until(() => pending(o).length === 1);
    expect(pending(o)[0]).toMatchObject({ kind: 'handover', taskId: 'T2', approver: 'ceo', employeeId: o.ids['Sara'] });
    o.clock.now += 48 * 3_600_000;
    await new Promise((r) => setTimeout(r, 80));
    expect(pending(o)).toHaveLength(1);
    expect(worked).toBe(false);
    o.engine.answerApproval(pending(o)[0]!.id, 'once');
    await until(() => task(o, 'T2')?.status === 'accepted');
  });

  it('keeps waiting through a restart', async () => {
    const o = await start({ Sara: async (agent) => { await done(agent); }, Omid: async (agent) => { await done(agent); } }, ['PM>Sara'], ['Sara>Omid', pass('success', { approval: true })]);
    o.engine.sendToPm(o.chat, 'go');
    await until(() => pending(o).length === 1);
    await quiet(o);
    await o.engine.close();
    const again = await office(o.roles, {}, o);
    expect(pending(again)).toHaveLength(1);
    again.engine.answerApproval(pending(again)[0]!.id, 'once');
    await until(() => task(again, 'T2')?.status === 'accepted');
  });

  it('ends the way when the CEO says no, and the PM cannot reopen it', async () => {
    let retry = '';
    const o = await office({
      PM: async (agent) => {
        if (agent.history.length === 1) { await give(agent, 'Sara'); return; }
        retry = (await agent.tool('review_result', { task_id: 'T1', decision: 'return', reason: 'again' })).text;
      },
      Sara: async (agent) => { await done(agent); },
    });
    lines(o, ['PM>Sara', { approval: true }]);
    o.engine.sendToPm(o.chat, 'go');
    await until(() => pending(o).length === 1);
    o.engine.answerApproval(pending(o)[0]!.id, 'refuse');
    await until(() => retry !== '');
    expect(task(o)).toMatchObject({ status: 'blocked', cause: { code: 'not-allowed' } });
    expect(retry).toMatch(/did not allow/);
  });

  it('closes the question when the work is stopped', async () => {
    const o = await office({ PM: simplePm(async (agent) => { await give(agent, 'Sara'); }), Sara: async (agent) => { await done(agent); } });
    lines(o, ['PM>Sara', { approval: true }]);
    o.engine.sendToPm(o.chat, 'go');
    await until(() => pending(o).length === 1);
    await quiet(o);
    // nobody works on it, so a general stop leaves the question open
    await o.engine.stopAll();
    expect(pending(o)).toHaveLength(1);
    await o.engine.stopEmployee(o.ids['Sara']!);
    expect(pending(o)).toHaveLength(0);
    expect(task(o).status).toBe('stopped');
    o.engine.continueTask('T1');
    await until(() => o.engine.state().tasks[0]!.status === 'accepted');
  });
});

describe('the drawing and the people', () => {
  it('lets running work keep the rules it started with', async () => {
    let free = (): void => {};
    const o = await start({ Sara: async (agent) => { await new Promise<void>((go) => { free = go; }); await done(agent); }, Omid: async (agent) => { await done(agent); }, Reza: async (agent) => { await done(agent); } },
      ['PM>Sara'], ['Sara>Omid', pass('success')]);
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o)?.status === 'running');
    lines(o, ['PM>Sara'], ['Sara>Reza', pass('success')]);
    free();
    await until(() => task(o, 'T2')?.status === 'accepted');
    expect(task(o, 'T2').to).toBe(o.ids['Omid']);
  });

  it('gives work that has not started the newest rules', async () => {
    let free = (): void => {};
    const o = await office({
      PM: simplePm(async (agent) => { await give(agent, 'Reza'); await give(agent, 'Sara'); }),
      Reza: async (agent) => { await new Promise<void>((go) => { free = go; }); await done(agent); },
      Sara: async (agent) => { await done(agent); }, Omid: async (agent) => { await done(agent); },
    });
    lines(o, ['PM>Sara'], ['PM>Reza']);
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o)?.status === 'running' && task(o, 'T2')?.status === 'waiting');
    lines(o, ['PM>Sara'], ['PM>Reza'], ['Sara>Omid', pass('success')]);
    free();
    await until(() => task(o, 'T3')?.status === 'accepted');
    expect(task(o, 'T3').to).toBe(o.ids['Omid']);
  });

  it('makes the PM say why it chose someone, and only when there was a choice', async () => {
    const answers: { ok: boolean; text: string }[] = [];
    const o = await office({ PM: async (agent) => { if (agent.history.length === 1) for (const why of ['', 'knows the code']) answers.push(await give(agent, 'Sara', 'code', { why })); }, Sara: async (agent) => { await done(agent); }, Reza: () => {} });
    o.engine.sendToPm(o.chat, 'go');
    await until(() => answers.length === 2);
    expect(answers[0]!.ok).toBe(false);
    expect(answers[0]!.text).toMatch(/one sentence why/);
    expect(task(o).why).toBe('knows the code');
  });

  it('tells the PM what happens by itself and refuses to have it done twice', async () => {
    let team = '', refused = '';
    const o = await office({
      PM: async (agent) => {
        if (agent.history.length > 1) return;
        team = (await agent.tool('team_list')).text;
        const first = await give(agent, 'Sara');
        refused = (await give(agent, 'Omid', 'review', { after: [first.data['task_id']] })).text;
      },
      Sara: async (agent) => { await done(agent); }, Omid: async (agent) => { await done(agent); },
    });
    lines(o, ['PM>Sara', { together: true }], ['PM>Omid', { together: true }], ['Sara>Omid', pass('success')]);
    o.engine.sendToPm(o.chat, 'go');
    await until(() => refused !== '');
    expect(team).toContain('a good result goes to Omid');
    expect(JSON.parse(team).work_beside_each_other).toEqual([o.ids['Sara'], o.ids['Omid']]);
    expect(refused).toMatch(/by itself/);
  });

  it('needs a verdict for a finished review', async () => {
    let refused = '';
    const o = await start({ Sara: async (agent) => { await done(agent); }, Omid: async (agent) => { const answer = await done(agent, { verdict: undefined }); refused = answer.text; await done(agent); } }, ['PM>Sara'], ['Sara>Omid', pass('success')]);
    // someone who reads only gets the result as a review
    const omid = o.engine.state().employees.find((one) => one.id === o.ids['Omid'])!;
    o.engine.saveEmployee({ ...omid, level: 'read' } as never);
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o, 'T2')?.status === 'accepted');
    expect(task(o, 'T2').kind).toBe('review');
    expect(refused).toMatch(/needs "verdict"/);
  });

  it('keeps every setting of a line, and refuses lines that make no sense', async () => {
    const o = await office({ PM: () => {}, Sara: () => {}, Omid: () => {} });
    lines(o, ['PM>Sara', { approval: true, together: true }], ['Sara>Omid', pass('failure', { retry: 4, approval: true })]);
    const [a, b] = o.engine.state().routes;
    expect(a).toEqual({ from: 'pm', to: o.ids['Sara'], kind: 'assign', when: 'always', approval: true, retry: null, together: true });
    expect(b).toEqual({ from: o.ids['Sara'], to: o.ids['Omid'], kind: 'pass', when: 'failure', approval: true, retry: 4, together: false });
    expect(() => lines(o, ['PM>Sara', pass('always')])).toThrow();
    expect(() => lines(o, ['Sara>PM'])).toThrow();
    expect(() => lines(o, ['Sara>Sara'])).toThrow();
    expect(() => lines(o, ['Sara>Omid', { retry: 0 }])).toThrow();
    expect(o.engine.state().routes).toHaveLength(2);
  });

  it('lets the project folder stay the only shared thing between steps', async () => {
    const o = await start({
      Sara: async (agent) => { await agent.edit('a.txt', () => writeFileSync(join(o.folder, 'a.txt'), 'x')); await done(agent, { changes: ['a.txt'] }); },
      Omid: async (agent) => { expect(agent.text).toContain('a.txt'); await done(agent); },
    }, ['PM>Sara'], ['Sara>Omid', pass('success')]);
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o, 'T2')?.status === 'accepted');
    await quiet(o);
    expect(messagesToPm(o)).toContain('final answer');
  });
});

describe('what the drawing means', () => {
  const person = (id: string, role = 'developer', level = 'ask', approver = 'ceo') => ({ id, role, level, approver }) as never;
  const team = [person('pm', 'pm', 'read'), person('d'), person('r', 'reviewer', 'trusted'), person('s', 'researcher', 'read'), person('w', 'writer')];

  it('finds circles and their limits', () => {
    const go = lineOf({ from: 'd', to: 'r', kind: 'pass', when: 'success' });
    const back = lineOf({ from: 'r', to: 'd', kind: 'pass', when: 'failure', retry: 3 });
    expect(circleOf(go, [go, back])).toHaveLength(2);
    expect(circleOf(go, [go])).toHaveLength(0);
    expect(limitOf(back, [go, back], 5)).toBe(3);
    expect(limitOf(go, [go, back], 5)).toBe(Infinity);
    expect(limitOf(go, [go, { ...back, retry: null }], 5)).toBe(5);
  });

  it('warns about people nobody reaches, endless circles and reviewers who must ask', () => {
    const go = lineOf({ from: 'd', to: 'r', kind: 'pass' });
    const back = lineOf({ from: 'r', to: 'd', kind: 'pass' });
    const some = [team[0]!, team[1]!, person('r', 'reviewer', 'ask')];
    expect(odditiesOf(some, [lineOf({ from: 'pm', to: 'd' }), go, back]).map((one) => one.kind)).toEqual(['circle', 'asks']);
    expect(odditiesOf(some, [lineOf({ from: 'pm', to: 'd' })])).toEqual([{ kind: 'alone', who: 'r' }]);
  });

  it('draws each ready-made picture without anything odd, or says that someone is missing', () => {
    for (const which of ['everyone', 'review', 'write', 'beside'] as const) {
      expect(odditiesOf(team, draw(which, team)!)).toEqual([]);
      expect(draw(which, [team[0]!])).toBeNull();
    }
    expect(draw('review', team)).toContainEqual(lineOf({ from: 'r', to: 'd', kind: 'pass', when: 'failure', retry: 3 }));
  });
});
