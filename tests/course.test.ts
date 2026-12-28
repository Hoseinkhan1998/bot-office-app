import { expect, it, describe } from 'vitest';
import { MOST_ACTS, MOST_LETTERS, Recorder } from '../src/engine/course';
import { withoutSecrets } from '../src/engine/memory';
import { Speech } from '../src/engine/adapters/common';
import { AgyReader } from '../src/engine/adapters/antigravity';
import { claudeCan, ClaudeReader } from '../src/engine/adapters/claude';
import { CodexReader } from '../src/engine/adapters/codex';
import type { AgentEvent } from '../src/engine/adapters/types';
import type { Course, CoursePatch, EngineEvent, Part, Step } from '../src/shared/engine-types';
import { done, give, office, quiet, simplePm, task, until, type Office, who } from './office';

const recorder = (steps: Step[] = []): Recorder => new Recorder({ id: 'K1', key: 'pm:C1', conversationId: 'C1', employeeId: 'pm', taskId: null, simulated: true }, 0, steps);
const states = (one: { steps: Step[] } | undefined | null): string => one?.steps.map((step) => step.state).join() ?? '';
const words = (one: { parts: Part[] }): string[] => one.parts.map((part) => (part.what === 'act' ? `${part.kind}:${part.acts.map((act) => `${act.name}=${act.state}`).join('+')}` : `${part.what}:${part.text}`));
const all = (o: Office): Course[] => o.engine.courses(o.chat).map((head) => o.engine.course(head.id)!).filter(Boolean);

describe('the recorder', () => {
  it('keeps the order and makes one line of neighbours', () => {
    const one = recorder();
    one.think('first ');
    one.think('thought');
    one.begin('a', 'read', ['a.js']); one.end('a', 'ok');
    one.begin('b', 'read', ['b.js']); one.end('b', 'ok');
    one.remark('now the test');
    one.begin('c', 'command', ['npm test']); one.end('c', 'bad', 1);
    one.close('done', 5);
    expect(words(one.whole())).toEqual(['thought:first thought', 'read:a.js=ok+b.js=ok', 'remark:now the test', 'command:npm test=bad']);
    expect(one.whole()).toMatchObject({ commands: 1, files: 0, ended: 'done', endedAt: 5 });
  });

  it('sends only what changed, and the last word of a thought only when it is whole', () => {
    const one = recorder();
    one.think('the key begins with sk-abcd');
    expect(one.take()!.parts).toEqual([{ n: 0, what: 'thought', text: 'the key begins with' }]);
    one.think('efghijklmnopqrstuvwxyz012345 and more');
    const second = one.take()!;
    expect(JSON.stringify(second)).not.toContain('sk-ab');
    one.begin('a', 'edit', ['a.js']);
    expect(one.take()!.parts.map((part) => part.n)).toEqual([0, 1]);
    one.end('a', 'ok');
    expect(one.take()).toMatchObject({ parts: [{ n: 1 }], head: { files: 1 } });
    expect(one.take()).toBeNull();
  });

  it('cuts a long thought at paragraphs, so that only its end grows', () => {
    const one = recorder();
    for (let i = 0; i < 40; i++) one.think(`${'word '.repeat(30)}\n\n`);
    one.take();
    one.think('the end ');
    expect(one.take()!.parts).toHaveLength(1);
    expect(one.whole().parts.length).toBeGreaterThan(3);
  });

  it('leaves out the oldest when it becomes too long, and says how much', () => {
    const one = recorder();
    for (let i = 0; i < 60; i++) { one.remark(`${i} ${'x y '.repeat(1250)}`); one.begin(`${i}`, 'read', [`${i}.js`]); }
    const whole = one.whole();
    expect(whole.left).toBeGreaterThan(0);
    expect(whole.parts.reduce((sum, part) => sum + (part.what === 'act' ? 0 : part.text.length), 0)).toBeLessThanOrEqual(MOST_LETTERS);
    expect(words(whole).at(-1)).toBe('read:59.js=on');
    expect(one.take()!.from).toBe(whole.parts[0]!.n);
    const many = recorder();
    for (let i = 0; i < MOST_ACTS + 10; i++) many.begin(`${i}`, i % 2 ? 'read' : 'edit', [`${i}`]);
    expect(many.whole().left).toBe(10);
  });

  it('takes the list as it is, with one step at a time and at most ten', () => {
    const one = recorder();
    one.list([{ text: ' a\n b ', state: 'now' }, { text: 'c', state: 'now' }, { text: '', state: 'open' }, ...Array.from({ length: 12 }, (): Step => ({ text: 'x', state: 'open' }))]);
    expect(one.whole().steps.slice(0, 3)).toEqual([{ text: 'a b', state: 'now' }, { text: 'c', state: 'open' }, { text: 'x', state: 'open' }]);
    expect(one.whole().steps.length).toBeLessThanOrEqual(10);
    one.close('done', 1);
    expect(one.whole().steps[0]!.state).toBe('now');
  });

  it('does not keep the answer a second time', () => {
    const one = recorder();
    one.remark('All done.');
    one.answer('All done.');
    expect(one.whole().parts).toEqual([]);
    expect(one.take()!.parts).toEqual([{ n: 0, what: 'remark', text: '' }]);
  });
});

describe('secrets', () => {
  it('takes out only the secret itself', () => {
    expect(withoutSecrets('the password is Tr0ub4dor! and the file is shop.js')).toBe('the password is … and the file is shop.js');
    expect(withoutSecrets('DB_PASSWORD=hunter22x npm test')).toBe('DB_PASSWORD=… npm test');
    expect(withoutSecrets('رمز دیتابیس: گل۱۲۳سرخ است')).not.toContain('گل');
    expect(withoutSecrets('curl https://me:geheim@example.com/x')).not.toContain('geheim');
    expect(withoutSecrets(`use ghp_${'a1B2'.repeat(9)} here`)).toBe('use … here');
    expect(withoutSecrets('-----BEGIN PRIVATE KEY-----\nabc\ndef\n-----END PRIVATE KEY-----\nafter')).toBe('…\nafter');
  });
  it('leaves other words alone', () => {
    for (const plain of ['The token is read from process.env.TOKEN in src/login.ts', 'Sort `teas` by price; v1.2.3 of three stays', 'cat ./src/a-very-long-file-name-without-digits.ts', 'فهرست را بر اساس قیمت می‌چینم']) expect(withoutSecrets(plain)).toBe(plain);
  });
});

it('tells the answer from what was said on the way', () => {
  const heard: AgentEvent[] = [];
  const speech = new Speech((event) => heard.push(event));
  speech.said('I look first.');
  speech.works('read');
  speech.said('It is all done.');
  speech.works('set_steps');
  speech.said('See you.');
  expect(heard.filter((one) => one.type === 'remark')).toEqual([{ type: 'remark', text: 'I look first.' }]);
  // a tick after the answer does not make a remark of it
  expect(speech.answer(true)).toBe('It is all done.\n\nSee you.');
  speech.said('still looking', true);
  expect(speech.answer(false)).toBe('');
  expect(heard.at(-1)).toEqual({ type: 'remark', text: 'still looking' });
  speech.said('only this', true);
  expect(speech.answer(true)).toBe('only this');
});

/** Only what the CEO sees of it, short. */
const seen = (heard: AgentEvent[]): string[] => heard.flatMap((one) => (one.type === 'steps' ? [`steps ${one.steps.map((step) => `${step.text}:${step.state}`).join()}`]
  : one.type === 'thinking' ? [`thinks ${one.text ?? ''}`] : one.type === 'remark' || one.type === 'message' ? [`${one.type} ${one.text}`] : one.type === 'tool' && one.phase === 'start' ? [`${one.searched ? 'search' : one.kind} ${one.names?.join() ?? one.title}`] : []));

describe('the three tools', () => {
  it('Claude: thoughts as they come, remarks apart from the answer', () => {
    const heard: AgentEvent[] = [];
    const reader = new ClaudeReader((event) => heard.push(event), []);
    const delta = (one: object): void => reader.read({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: one }, parent_tool_use_id: null });
    const block = (one: object): void => reader.read({ type: 'assistant', message: { content: [one] }, parent_tool_use_id: null });
    delta({ type: 'thinking_delta', thinking: 'I will ' });
    delta({ type: 'thinking_delta', thinking: 'look.' });
    delta({ type: 'signature_delta', signature: 'x' });
    reader.read({ type: 'stream_event', event: { type: 'content_block_stop', index: 0 }, parent_tool_use_id: null });
    delta({ type: 'text_delta', text: 'I look first.' });
    block({ type: 'text', text: 'I look first.' });
    block({ type: 'tool_use', id: '1', name: 'Grep', input: { pattern: 'price', path: 'src' } });
    block({ type: 'text', text: 'Everything is done.' });
    block({ type: 'tool_use', id: '2', name: 'mcp__office__set_steps', input: {} });
    reader.read({ type: 'result', subtype: 'success', is_error: false, result: '', usage: {} });
    expect(seen(heard)).toEqual(['thinks I will ', 'thinks look.', 'thinks \n\n', 'remark I look first.', 'search price', 'office set_steps', 'message Everything is done.']);
  });

  it('Claude: an older version sends empty thoughts, and that is nothing', () => {
    const heard: AgentEvent[] = [];
    const reader = new ClaudeReader((event) => heard.push(event), []);
    reader.read({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: '' } } });
    reader.read({ type: 'stream_event', event: { type: 'content_block_stop' } });
    expect(seen(heard)).toEqual(['thinks ']);
    // whether it can is asked apart from the help, and the help alone never says yes
    expect(claudeCan(`${['input-format', 'output-format', 'setting-sources', 'mcp-config', 'strict-mcp-config', 'disable-slash-commands', 'tools', 'session-id', 'resume', 'thinking-display'].map((one) => ` --${one}`).join('\n')}\n --permission-mode (choices: "manual")\n  auth `)).toMatchObject({ thoughts: false });
  });

  it('Claude: what was said before a stop stays to be seen, and is no answer', () => {
    const heard: AgentEvent[] = [];
    const reader = new ClaudeReader((event) => heard.push(event), []);
    reader.read({ type: 'assistant', message: { content: [{ type: 'text', text: 'Half of' }] } });
    reader.stopping = true;
    reader.read({ type: 'result', subtype: 'error_during_execution', is_error: true });
    expect(seen(heard)).toEqual(['remark Half of']);
  });

  it('Codex: plan, summaries, remarks and what was read', () => {
    const heard: AgentEvent[] = [];
    const reader = new CodexReader((event) => heard.push(event));
    const item = (one: object, done = true): void => reader.read(done ? 'item/completed' : 'item/started', { item: one });
    reader.read('turn/plan/updated', { plan: [{ step: 'Read', status: 'completed' }, { step: 'Write', status: 'inProgress' }, { step: 'Check', status: 'pending' }] });
    item({ type: 'reasoning', id: 'r', summary: [], content: [] });
    reader.read('item/reasoning/summaryTextDelta', { delta: 'Looking', summaryIndex: 0 });
    item({ type: 'agentMessage', id: 'm', text: 'I read it.', phase: 'commentary' });
    const command = { type: 'commandExecution', id: 'c', command: "rg -n '^' shop.js", commandActions: [{ type: 'read', name: 'shop.js', path: 'D:\\\\x\\\\shop.js' }], status: 'inProgress' };
    item(command, false);
    item({ type: 'agentMessage', id: 'n', text: 'It is right.', phase: 'final_answer' });
    expect(reader.speech.answer(true)).toBe('It is right.');
    expect(seen(heard)).toEqual(['steps Read:done,Write:now,Check:open', 'thinks Looking', 'remark I read it.', 'read D:\\\\x\\\\shop.js']);
  });

  it('Antigravity: its own list is the list, and only the last words are the answer', () => {
    const heard: AgentEvent[] = [];
    const reader = new AgyReader((event) => heard.push(event), 'D:/x');
    const say = (text: string, kind = 'agent_message_chunk'): void => reader.read({ sessionUpdate: kind, content: { type: 'text', text } });
    const steps = [{ title: 'Read', status: 'in_progress' }, { title: 'Tell', status: 'pending' }];
    say('A whole paragraph.\n\n', 'agent_thought_chunk');
    reader.read({ sessionUpdate: 'tool_call', toolCallId: '1', name: 'update_steps', kind: 'other', status: 'in_progress', title: 'Run update_steps', rawInput: { steps } });
    reader.read({ sessionUpdate: 'tool_call_update', toolCallId: '1', name: 'update_steps', kind: 'other', status: 'completed', rawInput: { steps } });
    say('I will ');
    say('read it.');
    reader.read({ sessionUpdate: 'tool_call', toolCallId: '2', name: 'read_file', kind: 'read', status: 'in_progress', rawInput: { Path: 'D:/x/a.js' } });
    reader.read({ sessionUpdate: 'tool_call_update', toolCallId: '2', name: 'read_file', kind: 'read', status: 'completed', rawInput: { Path: 'D:/x/a.js' } });
    say('The answer.');
    expect(reader.answer(true)).toBe('The answer.');
    expect(seen(heard).map((one) => one.replaceAll('\\', '/'))).toEqual(['thinks A whole paragraph.\n\n', 'steps Read:now,Tell:open', 'remark I will read it.', 'read D:/x/a.js']);
  });
});

describe('in the office', () => {
  it('shows the PM at "only read" too, without any permission, and folds under the answer', async () => {
    const o = await office({ PM: async (agent) => {
      await agent.steps(['look', 'compare', 'answer'], 0);
      agent.think('a thought');
      agent.remark('I look.');
      agent.read('a.js');
      await agent.steps(['look', 'compare', 'answer'], 3);
      agent.say('the answer');
    } });
    o.engine.watching(o.chat);
    o.engine.sendToPm(o.chat, 'what is there?');
    await until(() => o.log.some((event) => event.type === 'course' && event.seq !== null));
    const [one] = all(o);
    expect(one).toMatchObject({ ended: 'done', employeeId: 'pm', taskId: null, simulated: true });
    expect(words(one!)).toEqual(['thought:a thought', 'remark:I look.', 'read:a.js=ok']);
    expect(states(one)).toBe('done,done,done');
    expect(o.log.some((event) => event.type === 'permission')).toBe(false);
    const order = o.log.filter((event) => event.seq !== null && ['message', 'course'].includes(event.type)).map((event) => event.type);
    expect(order).toEqual(['message', 'message', 'course']);
    const patches = o.log.filter((event) => event.type === 'course' && event.seq === null).flatMap((event) => event.data['patches'] as CoursePatch[]);
    expect(patches.at(-1)!.head.ended).toBe('done');
    // the log, which can never be changed, has none of it
    expect(JSON.stringify(o.engine.events({ conversationId: o.chat }))).not.toContain('a thought');
  });

  it('never ticks by itself, and says how it ended', async () => {
    const o = await office({ PM: simplePm(async (agent) => void (await give(agent, o.ids['Sara']!))), Sara: async (agent) => { await agent.steps(['a', 'b', 'c'], 1); await done(agent); } });
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o)?.status === 'accepted');
    expect(o.engine.coursesOf('T1').map((one) => [states(one), one.ended])).toEqual([['done,now,open', 'done']]);
  });

  it('keeps the list of stopped work, and goes on with it', async () => {
    const o = await office({ PM: simplePm(async (agent) => void (await give(agent, o.ids['Sara']!))), Sara: async (agent) => {
      if (agent.history.length === 1) { await agent.steps(['a', 'b', 'c'], 1); await agent.stopped; return; }
      await done(agent);
    } });
    o.engine.sendToPm(o.chat, 'go');
    await until(() => o.engine.coursesOf('T1').some((one) => one.steps.length === 3));
    await o.engine.stopEmployee(who(o, o.ids['Sara']!));
    expect(o.engine.coursesOf('T1')).toMatchObject([{ ended: 'stopped' }]);
    o.engine.continueTask('T1');
    await until(() => ['reported', 'accepted'].includes(task(o).status));
    expect(o.engine.coursesOf('T1').map((one) => [states(one), one.ended])).toEqual([['done,now,open', 'stopped'], ['done,now,open', 'done']]);
  });

  it('after a crash the list is there and says that it broke off', async () => {
    const roles = { PM: simplePm(async (agent) => void (await give(agent, first.ids['Sara']!))), Sara: async (agent: Parameters<Parameters<typeof simplePm>[0]>[0]) => { await agent.steps(['a', 'b', 'c'], 1); agent.think('half of it. '); void agent.command('npm test'); await agent.stopped; } };
    const first: Office = await office(roles);
    first.engine.sendToPm(first.chat, 'go');
    await until(() => first.engine.coursesOf('T1').some((one) => one.parts.length === 2));
    await new Promise((resolve) => setTimeout(resolve, 400));
    // a second office on the same file sees what a crash would have left
    const second = await office(roles, {}, first);
    const [one] = second.engine.coursesOf('T1');
    expect(one).toMatchObject({ ended: 'interrupted' });
    expect(states(one)).toBe('done,now,open');
    expect(words(one!)).toEqual(['thought:half of it.', 'command:npm test=not']);
  });

  it('a new question begins without the old list, "go on" keeps it', async () => {
    const o = await office({ PM: async (agent) => { if (agent.history.length === 1) await agent.steps(['a', 'b', 'c'], 1); else agent.think('hm '); agent.say('so far'); } });
    const ask = async (text: string): Promise<void> => { const before = all(o).length; o.engine.sendToPm(o.chat, text); await until(() => all(o).filter((one) => one.ended).length === before + 1); await quiet(o); };
    await ask('do it');
    await ask('ادامه بده');
    await ask('what time is it?');
    expect(all(o).map(states)).toEqual(['done,now,open', 'done,now,open', '']);
  });

  it('refuses a list that says nothing', async () => {
    const said: string[] = [];
    const o = await office({ PM: async (agent) => {
      for (const steps of [[], [{ text: 'a', state: 'open' }], [{ text: 'a', state: 'now' }, { text: 'b', state: 'now' }], [{ text: 'a', state: 'half' }, { text: 'b', state: 'open' }]]) said.push((await agent.tool('set_steps', { steps })).text);
      agent.say('ok');
    } });
    o.engine.sendToPm(o.chat, 'go');
    await until(() => said.length === 4);
    expect(said.every((one) => /Not accepted|Only one step/.test(one))).toBe(true);
  });

  it('gives nobody else any of it', async () => {
    const heard: string[] = [];
    const o = await office({
      PM: async (agent) => { heard.push(agent.text, agent.instructions); if (agent.history.length === 1) { await give(agent, o.ids['Sara']!); return; } heard.push((await agent.tool('read_report', { task_id: 'T1' })).text); await agent.tool('review_result', { task_id: 'T1', decision: 'accept' }); agent.say('ok'); },
      Sara: async (agent) => { agent.think('secret thought '); agent.remark('secret remark'); await agent.steps(['secret step', 'other'], 1); await done(agent); },
    });
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o)?.status === 'accepted');
    expect(heard.join()).not.toContain('secret');
    expect(words(o.engine.coursesOf('T1')[0]!)).toContain('remark:secret remark');
  });

  it('joins small pieces before they reach the window', async () => {
    const o = await office({ PM: async (agent) => { for (let i = 0; i < 3000; i++) { agent.think(`w${i} `); if (i % 100 === 0) await new Promise((resolve) => setTimeout(resolve, 5)); } agent.say('ok'); } });
    o.engine.watching(o.chat);
    o.engine.sendToPm(o.chat, 'go');
    await until(() => all(o)[0]?.ended === 'done');
    expect(o.log.filter((event: EngineEvent) => event.type === 'course').length).toBeLessThan(20);
    expect(all(o)[0]!.parts.length).toBeGreaterThan(3);
  });
});
