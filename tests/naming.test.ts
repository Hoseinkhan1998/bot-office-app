// A chat gets a short name from whoever answers in it, once, and never over one the CEO typed.
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import type { FakeAgent } from '../src/engine/adapters/fake';
import { madeFrom, nameFrom, nameWish, readHead, withoutWish } from '../src/engine/naming';
import { FIRST_NAME, firstName, hasSubject } from '../src/shared/naming';
import { office, team, until, type Office } from './office';

const mark = (name: string): string => `<chat-name>${name}</chat-name>`;
const chat = (o: Office, id = o.chat) => o.engine.state().conversations.find((one) => one.id === id)!;
const open = (o: Office, words: string): string => o.engine.newConversation(o.home, firstName(words)).id;
/** Nobody works. Each chat keeps a person of its own alive. */
const quiet = (o: Office) => until(() => team(o).employees.every((one) => one.activity !== 'thinking' && !one.taskId) && o.engine.state().works.length === 0);
const ends = (o: Office): number => o.log.filter((one) => one.type === 'turn-ended').length;
const say = async (o: Office, id: string, text: string, to = 'pm'): Promise<void> => {
  const before = ends(o);
  o.engine.send(id, to, text);
  await until(() => ends(o) > before);
  await quiet(o);
};
const events = (o: Office, id: string, type: string) => o.engine.events({ conversationId: id, limit: 5000 }).filter((one) => one.type === type);
const said = (o: Office, id: string): string[] => events(o, id, 'message').map((one) => String(one.data['text']));
/** Changes what is stored, as an older version would have left it. */
const older = (o: Office, id: string, title: string): void => {
  const db = new DatabaseSync(o.file);
  const { data } = db.prepare('SELECT data FROM conversations WHERE id = ?').get(id) as { data: string };
  const { named: _n, ...rest } = JSON.parse(data) as Record<string, unknown>;
  db.prepare('UPDATE conversations SET data = ? WHERE id = ?').run(JSON.stringify({ ...rest, title }), id);
  db.close();
};

describe('until there is a name', () => {
  it('the first message serves, without its greeting and cut at a word', () => {
    const long = firstName('سلام خوبی ببین یه کاری میخوام برام بکنی که صفحهٔ سفارش مغازه درست کار کند و قیمت‌ها را نشان بدهد');
    expect(long.startsWith('یه کاری میخوام')).toBe(true);
    expect(long.endsWith('…')).toBe(true);
    expect(long.length).toBeLessThanOrEqual(FIRST_NAME + 1);
    expect('سلام خوبی ببین یه کاری میخوام برام بکنی که صفحهٔ سفارش مغازه درست کار کند'.split(' ')).toContain(long.slice(0, -1).split(' ').at(-1));
    expect(firstName('Hi there, how are you? Please repair the order page')).toBe('Please repair the order page');
    expect(firstName('Good morning!\n\n  The order page is slow')).toBe('The order page is slow');
    expect(firstName('سلام، صبح بخیر!\nصفحهٔ سفارش کند است')).toBe('صفحهٔ سفارش کند است');
    expect(firstName('---\n```\nfix it')).toBe('fix it');
    // words that only begin like a greeting
    expect(firstName('History of the shop')).toBe('History of the shop');
    expect(firstName('Hello world in Rust')).toBe('Hello world in Rust');
    expect(firstName('سلامت سرور را ببین')).toBe('سلامت سرور را ببین');
    expect(firstName('خوبی این طرح چیست')).toBe('خوبی این طرح چیست');
    // nothing but a greeting is still better than nothing
    expect(firstName('سلام')).toBe('سلام');
    expect(firstName('a'.repeat(90))).toBe(`${'a'.repeat(FIRST_NAME)}…`);
    expect(firstName('report.pdf')).toBe('report.pdf');
  });

  it('knows a mere greeting', () => {
    for (const one of ['سلام', 'سلام خوبی؟', 'hello', 'Hi!', 'hey there 👋', 'خسته نباشید', 'صبح بخیر', 'Good morning, how are you?']) expect(hasSubject(one), one).toBe(false);
    for (const one of ['سلام، صفحه را درست کن', 'hello, the page is slow', 'تست', '404?']) expect(hasSubject(one), one).toBe(true);
  });

  it('knows the names older versions made', () => {
    const words = 'please make the order page of the shop work on a phone as well and show prices';
    expect(madeFrom(words.slice(0, 60), words, [])).toBe(true);
    expect(madeFrom(firstName(words), words, [])).toBe(true);
    expect(madeFrom('hello', '  hello ', [])).toBe(true);
    expect(madeFrom('plan.pdf', '', ['plan.pdf', 'b.txt'])).toBe(true);
    expect(madeFrom('Order page', words, [])).toBe(false);
    expect(madeFrom('plan.pdf', 'look at this', ['plan.pdf'])).toBe(false);
  });
});

describe('the mark', () => {
  const all = `${mark('Order page')}\nHere it is.`;
  it('is found however the stream is cut, and nothing of it is passed on', () => {
    for (let a = 0; a <= all.length; a++) for (let b = a; b <= all.length; b++) {
      let held = '', out = '', name: string | null = null, waits = true;
      for (const piece of [all.slice(0, a), all.slice(a, b), all.slice(b)]) {
        if (!waits) { out += piece; continue; }
        held += piece;
        const head = readHead(held);
        if (!head) continue;
        waits = false; name = head.name; out = head.rest;
      }
      expect(name).toBe('Order page');
      expect(out.trim()).toBe('Here it is.');
    }
  });

  it('is only ours at the very beginning', () => {
    for (const one of [`Look: ${mark('x')}`, `\`\`\`\n${mark('x')}\n\`\`\``, '<chat-room>', '<b>bold</b>', `${mark('x'.repeat(300))} rest`]) {
      expect(readHead(one)).toEqual({ name: null, rest: one });
    }
    expect(readHead('\n <CHAT-NAME>Tea</Chat-Name>  \n\nyes')).toEqual({ name: 'Tea', rest: 'yes' });
  });

  it('loses no answer when it was never closed', () => {
    expect(readHead('<chat-name>Tea\nThe answer', true)).toEqual({ name: null, rest: 'The answer' });
    const words = `The whole answer stands here, ${'and goes on '.repeat(8)}`;
    expect(readHead(`<chat-name>${words}`, true)!.rest).toBe(words);
    expect(readHead('<chat-na', true)!.rest).toBe('');
    expect(readHead('<', true)!.rest).toBe('<');
  });

  it('gives only what can be a name', () => {
    expect(nameFrom(' "Order page for the shop." ')).toBe('Order page for the shop');
    expect(nameFrom('«صفحهٔ سفارش فروشگاه»')).toBe('صفحهٔ سفارش فروشگاه');
    expect(nameFrom('🚀 **Order** page\n')).toBe('Order page');
    expect(nameFrom('می‌خواهم')).toBe('می‌خواهم');
    expect(nameFrom('CI/CD for C++')).toBe('CI/CD for C++');
    expect(nameFrom('Upgrade to Node.js 22')).toBe('Upgrade to Node.js 22');
    expect(nameFrom('Order\u202e page\u0000')).toBe('Order page');
    for (const bad of ['', '…', 'NAME', 'New chat', 'سلام', 'گفت‌وگوی تازه', 'D:\\work\\shop', 'fix /etc/hosts', 'src/a/b.ts', 'https://x.example', 'mail a@b.example', 'shop.example.com', '10.0.0.1 down', 'password: Tea!2026x', `sk-proj-${'a1B2'.repeat(6)}`, 'word '.repeat(20), 'x'.repeat(61)]) expect(nameFrom(bad), bad).toBeNull();
  });

  it('is asked for in words that can be taken out again', () => {
    for (const from of [null, 'Tea "shop"\n(2)']) expect(withoutWish(`do it${nameWish(from)}`)).toBe('do it');
  });
});

describe('a chat', () => {
  const namer = (name: () => string, asked: boolean[] = []) => (agent: FakeAgent): void => { asked.push(agent.nameless); agent.say(`${agent.nameless ? `${mark(name())}\n` : ''}Done: ${agent.text}`); };

  it('is named once by the PM, and the mark is nowhere', async () => {
    const asked: boolean[] = [];
    const o = await office({ PM: namer(() => 'Order page', asked) });
    const id = open(o, 'make the order page');
    expect(chat(o, id).title).toBe('make the order page');
    await say(o, id, 'make the order page');
    expect(chat(o, id).title).toBe('Order page');
    expect(chat(o, id)).not.toHaveProperty('named');
    await say(o, id, 'and the prices');
    expect(asked).toEqual([true, false]);
    expect(said(o, id)).toEqual(['make the order page', 'Done: make the order page', 'and the prices', 'Done: and the prices']);
    expect(o.log.filter((one) => one.type === 'named').map((one) => one.data)).toEqual([{ title: 'Order page' }]);
    expect(JSON.stringify(o.log)).not.toContain('chat-name');
    expect(JSON.stringify(o.engine.talk(id))).not.toContain('chat-name');
  });

  it('is named by an employee in a direct talk, also before the work', async () => {
    const o = await office({ PM: () => {}, Dev: (agent) => { agent.remark(`${mark('Shop title')}\nI look first.`); agent.say('Changed.'); } });
    const id = open(o, 'change the title');
    await say(o, id, 'change the title', o.ids['Dev']);
    expect(chat(o, id).title).toBe('Shop title');
    expect(said(o, id)).toEqual(['change the title', 'Changed.']);
    expect(JSON.stringify([o.log, o.engine.courses(id)])).not.toContain('chat-name');
  });

  it('shows no half of a mark while it is written, wherever the pieces end', async () => {
    const whole = `${mark('Order page')}\nHere it is.`;
    let at = 0;
    const o = await office({ PM: (agent) => agent.write([whole.slice(0, at), whole.slice(at, at + 3), whole.slice(at + 3)]) });
    for (at = 0; at < whole.length; at += 3) {
      const id = open(o, 'the order page');
      await say(o, id, 'the order page');
      expect(chat(o, id).title).toBe('Order page');
      expect(o.log.filter((one) => one.type === 'delta' && one.conversationId === id).map((one) => one.data['text']).join('').trim()).toBe('Here it is.');
      expect(said(o, id)).toEqual(['the order page', 'Here it is.']);
    }
  });

  it('leaves a mark that is part of the answer', async () => {
    const words = `Write it so:\n\`\`\`\n${mark('Tea')}\n\`\`\``;
    const o = await office({ PM: (agent) => agent.say(words) });
    const id = open(o, 'how is it written');
    await say(o, id, 'how is it written');
    expect(said(o, id)[1]).toBe(words);
    expect(chat(o, id).title).toBe('how is it written');
  });

  it('is not asked for a name after a mere hello, and is after the next message', async () => {
    const asked: boolean[] = [];
    const o = await office({ PM: namer(() => 'Order page', asked) });
    const id = open(o, 'hello');
    await say(o, id, 'hello');
    expect(chat(o, id).title).toBe('hello');
    await say(o, id, 'the order page is slow');
    expect(chat(o, id).title).toBe('Order page');
    expect(asked).toEqual([false, true]);
  });

  it('is asked again when no useful name came, without a fault', async () => {
    const asked: boolean[] = [], names = ['New chat', 'C:\\shop', 'Order page'];
    const o = await office({ PM: namer(() => names[asked.length - 1]!, asked) });
    const id = open(o, 'the order page');
    for (const words of ['the order page', 'more', 'and more']) await say(o, id, words);
    expect(asked).toEqual([true, true, true]);
    expect(chat(o, id).title).toBe('Order page');
    expect(events(o, id, 'problem')).toEqual([]);
  });

  it('keeps the name of the CEO, also when the other is under way', async () => {
    let go = (): void => {};
    const gate = new Promise<void>((done) => { go = done; });
    const o = await office({ PM: async (agent) => { await gate; agent.say(`${mark('From the PM')}\nyes`); } });
    const id = open(o, 'the order page');
    o.engine.send(id, 'pm', 'the order page');
    await until(() => o.engine.state().works.length > 0);
    o.engine.changeConversation(id, { title: 'Mine' });
    go();
    await quiet(o);
    expect(chat(o, id).title).toBe('Mine');
    expect(said(o, id)).toEqual(['the order page', 'yes']);
    // typed the same as the automatic one: still typed
    const other = open(o, 'tea');
    o.engine.changeConversation(other, { title: 'tea' });
    await say(o, other, 'tea');
    expect(chat(o, other).title).toBe('tea');
  });

  it('does not ask on turns that begin with news of the office', async () => {
    const asked: [string, boolean][] = [];
    const o = await office({
      PM: async (agent) => { asked.push([agent.text.slice(0, 5), agent.nameless]); if (/^T\d/m.test(agent.text)) { await agent.tool('review_result', { task_id: 'T1', decision: 'accept' }); return agent.say('all done'); } await agent.tool('assign_task', { to: o.ids['Dev'], title: 'x', brief: 'x', acceptance_criteria: ['x'], kind: 'research', why: 'x' }); agent.say('handed out'); },
      Dev: async (agent) => { asked.push(['dev', agent.nameless]); await agent.tool('submit_report', { status: 'done', verdict: 'pass', summary: 'finished' }); },
    });
    const id = open(o, 'the order page');
    o.engine.send(id, 'pm', 'the order page');
    await until(() => said(o, id).includes('all done'));
    await quiet(o);
    expect(asked.map(([, one]) => one)).toEqual([true, false, false]);
  });

  it('that is a fork gets a name of its own, but not that of its source', async () => {
    let name = 'Order page';
    const asked: boolean[] = [];
    const o = await office({ PM: namer(() => name, asked) });
    const id = open(o, 'the order page');
    await say(o, id, 'the order page');
    const fork = o.engine.fork(id).id;
    expect(chat(o, fork).title).toBe('Order page (2)');
    await say(o, fork, 'now for phones');
    expect(chat(o, fork).title).toBe('Order page (2)');
    name = 'Order page on phones';
    await say(o, fork, 'go on');
    expect(chat(o, fork).title).toBe('Order page on phones');
    expect(chat(o, id).title).toBe('Order page');
    const second = o.engine.fork(id).id;
    o.engine.changeConversation(second, { title: 'Mine' });
    await say(o, second, 'go on');
    expect(chat(o, second).title).toBe('Mine');
    expect(asked).toEqual([true, true, true, false]);
  });

  it('from before gets one with its next message, when nobody named it', async () => {
    const asked: boolean[] = [];
    const words = 'please make the order page of the shop work on a phone as well and show prices';
    let o = await office({ PM: namer(() => 'Order page', asked) });
    const [auto, byHand] = [open(o, 'x'), open(o, 'x')];
    for (const id of [auto, byHand]) { o.engine.changeConversation(id, { title: 'y' }); await say(o, id, words); }
    await o.engine.close();
    older(o, auto, words.slice(0, 60)); older(o, byHand, 'Phones');
    o = await office(o.roles, {}, o);
    asked.length = 0;
    expect(chat(o, auto).title).toBe(words.slice(0, 60));
    await say(o, auto, 'go on'); await say(o, byHand, 'go on');
    expect(asked).toEqual([true, false]);
    expect([chat(o, auto).title, chat(o, byHand).title]).toEqual(['Order page', 'Phones']);
    expect(team(o).employees).toHaveLength(1);
  });

  it('takes its name along when it is deleted', async () => {
    const o = await office({ PM: namer(() => 'Pineapple stand') });
    const id = open(o, 'the order page');
    await say(o, id, 'the order page');
    await o.engine.deleteConversations([id], false);
    const db = new DatabaseSync(o.file, { readOnly: true });
    const rows = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).flatMap(({ name }) => db.prepare(`SELECT * FROM "${name}"`).all());
    db.close();
    expect(JSON.stringify(rows)).not.toContain('Pineapple');
  });
});
