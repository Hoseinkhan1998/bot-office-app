// The CEO talks to one person without the PM, and the office works in several projects at once.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { FakeAgent } from '../src/engine/adapters/fake';
import { office, pending, person, root, task, until, type Office, team, who, beside } from './office';

const said = (o: Office, chat = o.chat): string[] => o.engine.events({ conversationId: chat, types: ['message'] }).filter((one) => one.taskId === null).map((one) => `${one.data['from'] === 'ceo' ? 'ceo' : team(o).employees.find((who) => who.id === one.data['from'])?.name}: ${one.data['text']}`);
const ends = (o: Office) => o.log.filter((one) => one.type === 'direct-ended').map((one) => one.data);
const state = (o: Office, chat = o.chat) => o.engine.state().conversations.find((one) => one.id === chat)!.state;
const other = (o: Office, name = 'second'): string => {
  return o.engine.newConversation(beside(o, join(root, name)), name).id;
};
const gate = (): { open: () => void; wait: Promise<void> } => { let open = (): void => {}; const wait = new Promise<void>((go) => { open = go; }); return { open, wait }; };

describe('direct work', () => {
  it('answers in the chat without the PM, needs no line, and a plain answer is no report', async () => {
    let tools: string[] = [];
    let pm = 0;
    const o = await office({ PM: () => { pm++; }, Sara: async (agent) => { tools = await agent.tools(); agent.say(`heard: ${agent.text}`); } });
    o.engine.setRoutes(o.home, []);
    o.engine.send(o.chat, o.ids['Sara']!, 'what is this?');
    await until(() => ends(o).length === 1);
    expect(said(o)).toEqual(['ceo: what is this?', 'Sara: heard: what is this?']);
    expect(ends(o)[0]).toMatchObject({ acted: false, status: 'accepted', files: [], commands: [] });
    expect(o.engine.tasks()).toEqual([]);
    expect(tools).not.toContain('submit_report');
    expect(tools).not.toContain('assign_task');
    expect(o.adapter.opened.at(-1)!.instructions).toMatch(/writes to you directly/);
    expect(o.adapter.opened.at(-1)!.instructions).not.toMatch(/submit_report/);
    expect(pm).toBe(0);
    expect(o.engine.state().conversations[0]!.to).toBe(o.ids['Sara']);
  });

  it('shows what the office saw, asks at the same level, and stands among the reports', async () => {
    let o!: Office;
    let ran = false;
    o = await office({ PM: () => {}, Sara: async (agent) => {
      await agent.edit(join(o.folder, 'a.txt'), () => writeFileSync(join(o.folder, 'a.txt'), 'new'));
      ran = await agent.command('node a.mjs', { exitCode: 0 });
      agent.say('changed it');
    } });
    o.engine.send(o.chat, o.ids['Sara']!, 'change a.txt');
    await until(() => pending(o).length === 1);
    expect(pending(o)[0]).toMatchObject({ kind: 'command', approver: 'ceo', conversationId: o.chat });
    expect(state(o)).toBe('waits');
    o.engine.answerApproval(pending(o)[0]!.id, 'once');
    await until(() => ends(o).length === 1);
    expect(ran).toBe(true);
    expect(ends(o)[0]).toMatchObject({ acted: true, files: [{ path: 'a.txt', change: 'added' }], commands: [{ command: 'node a.mjs', exitCode: 0 }] });
    expect(task(o)).toMatchObject({ direct: true, from: 'ceo', status: 'accepted', title: 'change a.txt', report: { summary: 'changed it' } });
    expect(o.engine.diff('T1')[0]?.path).toBe('a.txt');
  });

  it('goes on in the same conversation after a restart', async () => {
    const histories: string[][] = [];
    const roles = { PM: () => {}, Sara: (agent: FakeAgent) => { histories.push([...agent.history]); agent.say('yes'); } };
    const o = await office(roles);
    o.engine.send(o.chat, o.ids['Sara']!, 'the word is tulip');
    await until(() => ends(o).length === 1);
    await o.engine.close();
    const again = await office(roles, {}, o);
    again.engine.send(again.chat, again.ids['Sara']!, 'which word?');
    await until(() => ends(again).length === 1);
    expect(histories.at(-1)!.join('|')).toMatch(/tulip.*\|.*which word\?/s);
  });

  it('still has the picture of a message when the app ends before its turn begins', async () => {
    const seen: number[] = [];
    const roles = { PM: () => {}, Sara: (agent: FakeAgent) => { seen.push(agent.images.length); agent.say('I see it'); } };
    // Omid has the only place
    const o = await office({ ...roles, Omid: () => new Promise<void>(() => {}) });
    o.engine.setSettings({ maxAgents: 1 });
    o.engine.send(o.chat, o.ids['Omid']!, 'something long');
    await until(() => o.engine.busy(who(o, o.ids['Omid']!)));
    o.engine.send(o.chat, o.ids['Sara']!, 'what is this?', [{ name: 'a.png', mime: 'image/png', data: 'iVBORw0KGgo=' }]);
    const waits = o.engine.state().works.find((one) => one.employeeId === o.ids['Sara'])!;
    expect(waits.waits).toBe('place');
    expect(o.engine.state().tasks.some((one) => 'pictures' in one)).toBe(false);
    await o.engine.close();
    expect(seen).toEqual([]);
    const again = await office({ ...roles, Omid: (agent: FakeAgent) => { agent.say('done'); } }, {}, o);
    if (!again.engine.state().works.some((one) => one.taskId === waits.taskId)) again.engine.continueTask(waits.taskId!);
    await until(() => seen.length > 0);
    expect(seen).toEqual([1]);
  });

  it('tells the PM once, and it fires no line', async () => {
    const heard: string[] = [];
    let omid = 0;
    const o = await office({ PM: (agent) => { heard.push(agent.text); agent.say('ok'); }, Sara: async (agent) => { await agent.command('node a.mjs'); agent.say('done with it'); }, Omid: () => { omid++; } }, { Sara: 'full' });
    o.engine.setRoutes(o.home, [{ from: 'pm', to: o.ids['Sara']! }, { from: o.ids['Sara']!, to: o.ids['Omid']!, kind: 'pass', on: 'always' } as never]);
    o.engine.send(o.chat, o.ids['Sara']!, 'run it');
    await until(() => ends(o).length === 1);
    await new Promise((go) => setTimeout(go, 80));
    expect(heard).toEqual([]);
    expect(omid).toBe(0);
    o.engine.sendToPm(o.chat, 'hello');
    await until(() => heard.length === 1 && !o.engine.busy(who(o, 'pm')));
    o.engine.sendToPm(o.chat, 'again');
    await until(() => heard.length === 2);
    expect(heard[0]).toMatch(/worked directly with people[\s\S]*to Sara: "run it"[\s\S]*done with it/);
    expect(heard[1]).toBe('again');
  });

  it('works in a separate copy while somebody else writes in the project', async () => {
    let o!: Office;
    const hold = gate();
    const folders: string[] = [];
    let told = '';
    const write = (name: string, wait?: Promise<void>) => async (agent: FakeAgent) => {
      const at = o.adapter.opened.findLast((one) => one.instructions.includes(`You are ${name},`))!.folder;
      folders.push(at);
      told = agent.text;
      await agent.edit(join(at, `${name}.txt`), () => writeFileSync(join(at, `${name}.txt`), name));
      await wait;
      agent.say('done');
    };
    o = await office({ PM: () => {}, Sara: write('Sara', hold.wait), Omid: write('Omid') }, { Sara: 'trusted', Omid: 'trusted' });
    execFileSync('git', ['init', '-q'], { cwd: o.folder });
    writeFileSync(join(o.folder, 'one.txt'), 'one');
    o.engine.send(o.chat, o.ids['Sara']!, 'first');
    await until(() => folders.length === 1);
    o.engine.send(o.chat, o.ids['Omid']!, 'second');
    await until(() => folders.length === 2, 120_000);
    expect(folders[0]).toBe(o.folder);
    expect(folders[1]).not.toBe(o.folder);
    expect(told).toMatch(/while Sara was in the middle/);
    hold.open();
    await until(() => ends(o).length === 2 && task(o, 'T2').apart?.state === 'joined', 120_000);
    expect(task(o, 'T2').evidence!.files.map((one) => one.path)).toEqual(['Omid.txt']);
  }, 120_000);
});

describe('writing while somebody works', () => {
  const slow = async (stubborn: boolean) => {
    const hold = gate();
    const texts: string[] = [];
    let into: string[] = [];
    const o = await office({ PM: () => {}, Sara: async (agent) => { texts.push(agent.text); if (texts.length === 1) { into = agent.heard; await Promise.race([hold.wait, agent.stopped]); } agent.say(`answer ${texts.length}`); } });
    o.adapter.stubborn = stubborn;
    o.engine.send(o.chat, o.ids['Sara']!, 'one');
    await until(() => texts.length === 1);
    o.engine.send(o.chat, o.ids['Sara']!, 'two');
    return { o, hold, texts, into: () => into };
  };

  it('keeps the message in line, and it goes when the work is done', async () => {
    const { o, hold, texts } = await slow(false);
    expect(o.engine.state().queue).toMatchObject([{ text: 'two', to: o.ids['Sara'] }]);
    expect(said(o)).toEqual(['ceo: one']);
    hold.open();
    await until(() => ends(o).length === 2);
    expect(texts).toEqual(['one', 'two']);
    expect(o.engine.state().queue).toEqual([]);
    expect(said(o)).toEqual(['ceo: one', 'Sara: answer 1', 'ceo: two', 'Sara: answer 2']);
  });

  it('gives it back', async () => {
    const { o, hold, texts } = await slow(false);
    const { id } = o.engine.state().queue[0]!;
    expect(o.engine.takeBack(id)).toEqual({ text: 'two', attachments: [] });
    expect(() => o.engine.takeBack(id)).toThrow(/not in line/);
    hold.open();
    await until(() => ends(o).length === 1);
    await new Promise((go) => setTimeout(go, 60));
    expect(texts).toEqual(['one']);
  });

  it('says it into the running work', async () => {
    const { o, hold, texts, into } = await slow(false);
    await o.engine.sendNow(o.engine.state().queue[0]!.id);
    expect(into()).toEqual(['two']);
    expect(o.engine.state().queue).toEqual([]);
    hold.open();
    await until(() => ends(o).length === 1);
    expect(texts).toEqual(['one']);
  });

  it('stops the turn and goes on with it where the tool takes no words', async () => {
    const { o, texts } = await slow(true);
    await o.engine.sendNow(o.engine.state().queue[0]!.id);
    await until(() => ends(o).length === 1);
    expect(texts).toEqual(['one', 'two']);
    expect(ends(o)[0]).toMatchObject({ status: 'accepted' });
  });

  it('stays in line after a stop, and goes with the next message', async () => {
    const { o, texts } = await slow(false);
    await o.engine.stopEmployee(who(o, o.ids['Sara']!), o.chat);
    await new Promise((go) => setTimeout(go, 60));
    expect(o.engine.state().queue).toHaveLength(1);
    o.engine.send(o.chat, o.ids['Sara']!, 'three');
    await until(() => texts.length === 2);
    expect(texts[1]).toBe('two\n\nthree');
  });

  it('"Send now" goes at once after a stop, also while it still stops, and says so when there is nothing to send', async () => {
    for (const during of [true, false]) {
      const { o, texts } = await slow(false);
      const { id } = o.engine.state().queue[0]!;
      const stops = o.engine.stopEmployee(who(o, o.ids['Sara']!), o.chat);
      if (!during) await stops;
      await o.engine.sendNow(id);
      await until(() => texts.length === 2);
      expect(texts[1]).toBe('two');
      expect(o.engine.state().queue).toEqual([]);
      await expect(o.engine.sendNow(id)).rejects.toMatchObject({ code: 'message-gone' });
      await until(() => o.engine.state().works.length === 0);
    }
  });
});

describe('several projects at once', () => {
  it('lets the same person work in two, each in its own session and folder; one chat is stopped alone', async () => {
    const hold = gate();
    const texts: string[] = [];
    const o = await office({ PM: () => {}, Sara: async (agent) => { texts.push(agent.text); await Promise.race([hold.wait, agent.stopped]); agent.say('ok'); } });
    const two = other(o);
    o.engine.send(o.chat, o.ids['Sara']!, 'one');
    o.engine.send(two, o.ids['Sara']!, 'two');
    await until(() => texts.length === 2);
    const works = o.engine.state().works;
    expect(works).toHaveLength(2);
    expect(new Set(works.map((one) => one.conversationId))).toEqual(new Set([o.chat, two]));
    expect(works.every((one) => one.employeeId === o.ids['Sara'] && one.activity !== 'idle' && one.direct && one.waits === null)).toBe(true);
    expect(o.adapter.opened.map((one) => one.folder)).toEqual([o.folder, join(root, 'second')]);
    expect([state(o), state(o, two)]).toEqual(['works', 'works']);
    await o.engine.stopAll(o.chat);
    expect(o.engine.state().works.map((one) => one.conversationId)).toEqual([two]);
    hold.open();
    await until(() => ends(o).some((one) => one['status'] === 'accepted'));
    expect(state(o, two)).toBe('new');
    o.engine.watching(two);
    expect(state(o, two)).toBeNull();
  });

  it('waits for a free place at the limit of the project, and says so, while another project goes on', async () => {
    const hold = gate();
    const texts: string[] = [];
    const o = await office({ PM: () => {}, Sara: async (agent) => { texts.push(agent.text); if (agent.text === 'one') await hold.wait; agent.say('ok'); } });
    o.engine.setSettings({ ...o.engine.state().settings, maxAgents: 1 });
    const two = o.engine.newConversation(o.home, 'two').id, there = other(o);
    o.engine.send(o.chat, o.ids['Sara']!, 'one');
    await until(() => texts.length === 1);
    o.engine.send(two, o.ids['Sara']!, 'two');
    o.engine.send(there, o.ids['Sara']!, 'there');
    await until(() => ends(o).length === 1);
    expect(texts).toEqual(['one', 'there']);
    expect(o.engine.state().works.find((one) => one.conversationId === two)).toMatchObject({ waits: 'place' });
    hold.open();
    await until(() => ends(o).length === 3);
    expect(texts).toEqual(['one', 'there', 'two']);
  });

  it('keeps an approval of a chat that is not open', async () => {
    const o = await office({ PM: () => {}, Sara: async (agent) => { await agent.command('node a.mjs'); agent.say('ok'); } });
    const two = other(o);
    o.engine.watching(o.chat);
    o.engine.send(two, o.ids['Sara']!, 'run');
    await until(() => pending(o).length === 1);
    expect(pending(o)[0]!.conversationId).toBe(two);
    expect([state(o), state(o, two)]).toEqual([null, 'waits']);
    o.engine.answerApproval(pending(o)[0]!.id, 'once');
    await until(() => ends(o).length === 1);
  });

  it('keeps people out of projects that are not theirs, also directly', async () => {
    const o = await office({ PM: () => {} });
    const two = other(o);
    const { id } = o.engine.saveEmployee(o.home, person('Nika'));
    expect(() => o.engine.send(two, id, 'hi')).toThrow(/does not work/);
  });

  it('sends only what is open, and all of the chat on screen', async () => {
    const o = await office({ PM: () => {}, Sara: async (agent) => { await agent.command('node a.mjs'); agent.say('ok'); } }, { Sara: 'full' });
    o.engine.send(o.chat, o.ids['Sara']!, 'run');
    await until(() => ends(o).length === 1);
    // what has just ended stays for a moment
    expect(o.engine.state().tasks).toHaveLength(1);
    o.clock.now += 61_000;
    expect(o.engine.state().tasks).toEqual([]);
    expect(o.engine.tasks()).toHaveLength(1);
    o.engine.watching(o.chat);
    expect(o.engine.state().tasks).toHaveLength(1);
  });
});
