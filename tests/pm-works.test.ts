// The PM does work itself, by the rules of everybody, and beside others without two of them writing in one folder.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import type { FakeAgent } from '../src/engine/adapters/fake';
import type { Level } from '../src/shared/engine-types';
import { asked, done, give, office, pending, person, root, task, until, type Office, type Role, team, who } from './office';

const level = (o: Office, to: Level): void => void o.engine.saveEmployee(o.home, { ...person('PM', to, to === 'full' ? { agreed: true } : {}), id: 'pm' });
const ends = (o: Office) => o.log.filter((one) => one.type === 'direct-ended').map((one) => one.data);
const own = (o: Office) => o.engine.tasks().filter((one) => one.to === 'pm');
const said = (o: Office): string[] => o.engine.events({ conversationId: o.chat, types: ['message'] }).filter((one) => one.taskId === null).map((one) => `${one.data['from']}: ${one.data['text']}`);
const gate = (): { open: () => void; wait: Promise<void> } => { let open = (): void => {}; const wait = new Promise<void>((go) => { open = go; }); return { open, wait }; };
const calm = (o: Office) => until(() => !o.engine.busy(who(o, 'pm')) && !o.engine.state().works.length, 120_000);
/** Where this session of the tool really works. */
const at = (o: Office, name: string): string => o.adapter.opened.findLast((one) => one.instructions.includes(`You are ${name},`))!.folder;
const put = (agent: FakeAgent, folder: string, name: string, text = name): Promise<boolean> => agent.edit(join(folder, name), () => writeFileSync(join(folder, name), text));
const git = (o: Office): void => { execFileSync('git', ['init', '-q'], { cwd: o.folder }); writeFileSync(join(o.folder, 'one.txt'), 'one'); };

describe('the hands of the PM', () => {
  it.each(['ask', 'trusted', 'full'] as const)('are those of an employee at level %s', async (at_) => {
    const seen: Record<string, unknown[]> = {};
    let o!: Office;
    const work = (name: string): Role => async (agent) => {
      const got: unknown[] = (seen[name] = []);
      const steps: (() => Promise<boolean>)[] = [
        () => put(agent, o.folder, 'a.txt'), () => agent.command('node a.mjs'), () => agent.command('git push'), () => agent.command('npm install x'), () => agent.command('stripe charges create'),
        () => agent.edit(join(root, 'away.txt'), () => {}), () => agent.edit(join(o.folder, '.git/config'), () => {}), () => agent.look(join(root, 'far.txt')), () => agent.command('npm test', { unsandboxed: true }),
      ];
      for (const step of steps) { const before = asked(o.file).length; const yes = await step(); const card = asked(o.file)[before]; got.push(card ? `asks ${card.approver} ${card.kind} ${card.human ?? ''}` : yes); }
      agent.say('done');
    };
    o = await office({ PM: work('PM'), Sara: work('Sara') }, { Sara: at_ });
    if (at_ === 'full') o.engine.saveEmployee(o.home, { ...person('Sara', 'full', { agreed: true }), id: o.ids['Sara']! });
    level(o, at_);
    o.engine.subscribe((event) => { if (event.type === 'approval') queueMicrotask(() => o.engine.answerApproval(String(event.data['id']), 'refuse')); });
    o.engine.send(o.chat, o.ids['Sara']!, 'go');
    await until(() => ends(o).length === 1);
    o.engine.sendToPm(o.chat, 'go');
    await until(() => ends(o).length === 2);
    expect(seen['PM']).toEqual(seen['Sara']);
    expect(seen['PM']![0]).toBe(true);
    const [sara, pm] = ['Sara', 'PM'].map((name) => o.adapter.opened.findLast((one) => one.instructions.includes(`You are ${name},`))!);
    expect([pm!.hands, pm!.sandbox]).toEqual([sara!.hands, sara!.sandbox]);
  });

  it('are not there at level read: the same PM as before', async () => {
    const got: unknown[] = [];
    let o!: Office;
    o = await office({ PM: async (agent) => { got.push(await put(agent, o.folder, 'a.txt'), await agent.command('node a.mjs'), await agent.tools()); agent.say('no'); } });
    o.engine.sendToPm(o.chat, 'go');
    await until(() => said(o).length === 2);
    expect(got.slice(0, 2)).toEqual([false, false]);
    expect(got[2]).not.toContain('web_open');
    expect(o.adapter.opened[0]).toMatchObject({ hands: false, sandbox: 'read-only' });
    expect(o.adapter.opened[0]!.instructions).toMatch(/never edit files/);
    expect(existsSync(join(o.folder, 'a.txt'))).toBe(false);
  });

  it('are told to it, together with who decides who works', async () => {
    let team: Record<string, unknown> = {};
    const o = await office({ PM: async (agent) => { team = (await agent.tool('team_list')).data; agent.say('ok'); } });
    level(o, 'trusted');
    o.engine.sendToPm(o.chat, 'go');
    await until(() => said(o).length === 2);
    expect(o.adapter.opened[0]!.instructions).toMatch(/Do it yourself[\s\S]*Give it to Sara/);
    expect(o.adapter.opened[0]!.instructions).not.toMatch(/never edit files|cannot do it yourself/);
    expect(JSON.stringify(team['you'])).toMatch(/run commands inside the project/);
  });
});

describe('the level of the PM', () => {
  it('is that of a new employee in a new office, and in one from before the update, once', async () => {
    let heard: string[] = [];
    const o = await office({ PM: (agent) => { heard.push(agent.text); agent.say('ok'); } });
    o.engine.sendToPm(o.chat, 'go');
    await calm(o);
    await o.engine.close();
    // as an office stands that never knew of this
    const db = new DatabaseSync(o.file);
    db.exec("DELETE FROM kept WHERE key = 'pm-works' OR key LIKE 'told %'");
    db.close();
    heard = [];
    const again = await office({}, {}, o);
    const now = () => team(again).employees.find((one) => one.id === 'pm')!.level;
    expect(now()).toBe('ask');
    for (const count of [1, 2]) { again.engine.sendToPm(again.chat, 'hello'); await until(() => heard.length === count); await calm(again); }
    expect(heard[0]).toMatch(/^From the office: the CEO changed what you may do[\s\S]*yourself[\s\S]*hello$/);
    expect(heard[1]).toBe('hello');
    level(again, 'read');
    await again.engine.close();
    const third = await office({}, {}, again);
    expect(team(third).employees.find((one) => one.id === 'pm')!.level).toBe('read');
  });
});

describe('work of the PM', () => {
  it('is done with nobody hired, stands in the chat and among the reports, and can be taken back', async () => {
    let o!: Office;
    o = await office({ PM: async (agent) => {
      if (/hello/.test(agent.text)) return agent.say('hi');
      await put(agent, o.folder, 'a.txt', 'new');
      await agent.command('node a.mjs', { exitCode: 0 });
      agent.say('changed it');
    } });
    git(o);
    level(o, 'ask');
    o.engine.sendToPm(o.chat, 'hello');
    await until(() => said(o).length === 2);
    await calm(o);
    expect(own(o)).toEqual([]);
    expect(ends(o)).toEqual([]);
    expect(o.log.some((one) => one.type === 'needs-ceo')).toBe(false);
    o.engine.sendToPm(o.chat, 'change a.txt');
    await until(() => pending(o).length === 1);
    expect(pending(o)[0]).toMatchObject({ kind: 'command', approver: 'ceo', employeeId: 'pm', conversationId: o.chat });
    expect(o.engine.state().conversations[0]!.state).toBe('waits');
    o.engine.answerApproval(pending(o)[0]!.id, 'once');
    await until(() => ends(o).length === 1);
    expect(ends(o)[0]).toMatchObject({ acted: true, status: 'accepted', files: [{ path: 'a.txt', change: 'added' }], commands: [{ command: 'node a.mjs', exitCode: 0 }] });
    expect(own(o)).toMatchObject([{ direct: true, from: 'ceo', status: 'accepted', title: 'change a.txt', report: { summary: 'changed it' } }]);
    expect(said(o)).toEqual(['ceo: hello', 'pm: hi', 'ceo: change a.txt', 'pm: changed it']);
    await calm(o);
    expect(o.engine.undoWork(own(o)[0]!.id)).toMatchObject([{ path: 'a.txt', state: 'same' }]);
    expect(existsSync(join(o.folder, 'a.txt'))).toBe(false);
  });

  it('goes to a copy when a colleague writes, and is joined; the talk goes on as one', async () => {
    let o!: Office;
    const hold = gate();
    const texts: string[] = [];
    let first: boolean | null = null;
    o = await office({
      PM: async (agent) => {
        texts.push(agent.text);
        if (/^both/.test(agent.text)) {
          await give(agent, 'Sara');
          await until(() => existsSync(join(o.folder, 'Sara.txt')));
          first = await put(agent, at(o, 'PM'), 'PM.txt');
          return agent.say('Sara has hers');
        }
        for (const [, id] of agent.text.matchAll(/^(T\d+) ".*: reported/gm)) await agent.tool('review_result', { task_id: id, decision: 'accept' });
        if (/now you can change files/.test(agent.text)) await put(agent, at(o, 'PM'), 'PM.txt');
        agent.say('ok');
      },
      Sara: async (agent) => { await put(agent, at(o, 'Sara'), 'Sara.txt'); await hold.wait; await done(agent); },
    }, { Sara: 'trusted' });
    git(o);
    level(o, 'trusted');
    o.engine.sendToPm(o.chat, 'both of you');
    await until(() => ends(o).length === 1, 120_000);
    expect(first).toBe(false);
    expect(at(o, 'PM')).not.toBe(o.folder);
    expect(existsSync(join(o.folder, 'PM.txt'))).toBe(false);
    expect(texts[1]).toMatch(/handed out T1 "work" \(Sara\)[\s\S]*both of you/);
    // whatever Sara reports meanwhile comes in a turn of its own
    expect(texts.every((one) => !(/now you can change files/.test(one) && /reported/.test(one)))).toBe(true);
    expect(own(o)[0]!.evidence!.commands).toEqual([]);
    hold.open();
    await until(() => own(o)[0]?.apart?.state === 'joined' && task(o).status === 'accepted', 120_000);
    await calm(o);
    expect([readFileSync(join(o.folder, 'PM.txt'), 'utf8'), readFileSync(join(o.folder, 'Sara.txt'), 'utf8')]).toEqual(['PM.txt', 'Sara.txt']);
    expect(own(o)[0]!.evidence!.files.map((one) => one.path)).toEqual(['PM.txt']);
    expect(task(o).evidence!.files.map((one) => one.path)).toEqual(['Sara.txt']);
    o.engine.sendToPm(o.chat, 'and now?');
    await until(() => /and now\?/.test(texts.at(-1)!));
    expect(texts.filter((one) => /in a separate copy[\s\S]*both of you/.test(one))).toHaveLength(1);
    expect(at(o, 'PM')).toBe(o.folder);
  }, 120_000);

  it('waits for the colleague where the project can have no copy', async () => {
    let o!: Office;
    const hold = gate();
    o = await office({
      PM: async (agent) => {
        if (/^both/.test(agent.text)) { await give(agent, 'Sara'); await until(() => existsSync(join(o.folder, 'Sara.txt'))); }
        for (const [, id] of agent.text.matchAll(/^(T\d+) ".*: reported/gm)) await agent.tool('review_result', { task_id: id, decision: 'accept' });
        if (!/reported/.test(agent.text) || /now you can/.test(agent.text)) await put(agent, at(o, 'PM'), 'PM.txt');
        agent.say('ok');
      },
      Sara: async (agent) => { await put(agent, o.folder, 'Sara.txt'); await hold.wait; await done(agent); },
    }, { Sara: 'trusted' });
    level(o, 'trusted');
    o.engine.sendToPm(o.chat, 'both of you');
    await new Promise((go) => setTimeout(go, 600));
    expect(existsSync(join(o.folder, 'PM.txt'))).toBe(false);
    hold.open();
    await until(() => own(o)[0]?.status === 'accepted' && task(o).status === 'accepted', 120_000);
    expect(readFileSync(join(o.folder, 'PM.txt'), 'utf8')).toBe('PM.txt');
  }, 120_000);

  it('lets reports wait until its step has ended, and does not stop another talk', async () => {
    let o!: Office;
    const hold = gate();
    const heard: string[] = [];
    let working = false;
    o = await office({
      PM: async (agent) => {
        heard.push(agent.text);
        if (/other/.test(agent.text)) return agent.say('here too');
        if (/^go/.test(agent.text)) { await give(agent, 'Sara', 'research'); await put(agent, o.folder, 'PM.txt'); working = true; await hold.wait; return agent.say('mine is done'); }
        await agent.tool('review_result', { task_id: 'T1', decision: 'accept' });
        agent.say('all done');
      },
      Sara: async (agent) => { await done(agent); },
    }, { Sara: 'read' });
    level(o, 'ask');
    o.engine.sendToPm(o.chat, 'go');
    await until(() => working && task(o)?.status === 'reported');
    const second = o.engine.newConversation(o.engine.state().projects[0]!.id, 'second').id;
    o.engine.sendToPm(second, 'other');
    await until(() => heard.some((one) => /other/.test(one)));
    expect(heard).toHaveLength(2);
    hold.open();
    await until(() => task(o).status === 'accepted');
    expect(heard[2]).toMatch(/T1 "work"/);
    expect(own(o)).toHaveLength(1);
  });

  it('is no work when it only looks at that of others', async () => {
    const o = await office({ PM: async (agent) => { await agent.command('Get-ChildItem -Name'); agent.say('looked'); } });
    level(o, 'trusted');
    o.engine.sendToPm(o.chat, 'how is it?');
    await until(() => said(o).length === 2);
    await calm(o);
    expect(own(o)).toEqual([]);
    expect(ends(o)).toEqual([]);
  });

  it('is stopped with the talk, and goes on when the CEO says so', async () => {
    let o!: Office;
    let turns = 0;
    o = await office({ PM: async (agent) => { turns++; await put(agent, o.folder, `${turns}.txt`); if (turns === 1) { await agent.stopped; return; } agent.say('finished'); } });
    level(o, 'ask');
    o.engine.sendToPm(o.chat, 'work');
    await until(() => existsSync(join(o.folder, '1.txt')));
    await o.engine.stopEmployee(who(o, 'pm'));
    expect(own(o)[0]).toMatchObject({ status: 'stopped', evidence: { files: [{ path: '1.txt' }] } });
    expect(o.engine.busy(who(o, 'pm'))).toBe(false);
    o.engine.continueTask(own(o)[0]!.id);
    await until(() => own(o)[0]!.status === 'accepted');
    expect(own(o)).toHaveLength(1);
    expect(existsSync(join(o.folder, '2.txt'))).toBe(true);
  });

  it('is only planned while the CEO wants a plan', async () => {
    let o!: Office;
    const got: boolean[] = [];
    o = await office({ PM: async (agent) => { got.push(await put(agent, o.folder, 'a.txt'), await agent.command('node a.mjs')); agent.say('the plan'); } });
    level(o, 'trusted');
    o.engine.send(o.chat, 'pm', 'do it', [], { plan: true });
    await until(() => said(o).length === 2);
    await calm(o);
    expect(got).toEqual([false, false]);
    o.engine.send(o.chat, 'pm', 'now do it');
    await until(() => got.length === 4);
    expect(got.slice(2)).toEqual([true, true]);
  });

  it('hears a word of the CEO in the middle, also with a tool that takes none', async () => {
    let o!: Office;
    const texts: string[] = [];
    o = await office({ PM: async (agent) => { texts.push(agent.text); await put(agent, o.folder, `${texts.length}.txt`); if (texts.length === 1) { await agent.stopped; return; } agent.say('ok'); } });
    o.adapter.stubborn = true;
    level(o, 'ask');
    o.engine.sendToPm(o.chat, 'one');
    await until(() => existsSync(join(o.folder, '1.txt')));
    o.engine.sendToPm(o.chat, 'two');
    await o.engine.sendNow(o.engine.state().queue[0]!.id);
    await until(() => said(o).at(-1) === 'pm: ok');
    await calm(o);
    expect(own(o).at(-1)!.status).toBe('accepted');
    expect(own(o).flatMap((one) => one.evidence!.files.map((file) => file.path)).toSorted()).toEqual(['1.txt', '2.txt']);
  });

  it('is broken off by a crash and goes on afterwards', async () => {
    let o!: Office;
    const roles = { PM: async (agent: FakeAgent) => { if (/work/.test(agent.text) && !existsSync(join(o.folder, 'a.txt'))) { await put(agent, o.folder, 'a.txt'); await agent.stopped; return; } await put(agent, o.folder, 'b.txt'); agent.say('finished'); } };
    o = await office(roles);
    level(o, 'ask');
    o.engine.sendToPm(o.chat, 'work');
    await until(() => existsSync(join(o.folder, 'a.txt')));
    await o.engine.close();
    const again = await office(roles, {}, o);
    expect(again.engine.busy(who(again, 'pm'))).toBe(false);
    expect(own(again)[0]!.status).toBe('interrupted');
    again.engine.continueTask(own(again)[0]!.id);
    await until(() => own(again)[0]!.status === 'accepted');
    expect(existsSync(join(o.folder, 'b.txt'))).toBe(true);
  });
});
