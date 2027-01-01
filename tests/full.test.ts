// Full access: what is still asked, what is still refused, and what everybody is told about it.
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Level, TaskKind } from '../src/shared/engine-types';
import type { ActReason, Where } from '../src/shared/web-types';
import { humanOnly, pays } from '../src/engine/human';
import { OfficeServer } from '../src/engine/mcp';
import { changesOffice, namedIn } from '../src/engine/own';
import type { Ask } from '../src/engine/rules';
import type { Thing } from '../src/engine/web-rules';
import type { Holder, Step, WebTab, WebTabs } from '../src/engine/web';
import type { FakeAgent } from '../src/engine/adapters/fake';
import { asked, done, give, office, pending, person, quiet, root, simplePm, task, until, type Office, type Role } from './office';

const LEVELS: Level[] = ['read', 'ask', 'trusted', 'full'];
/** Gives one person a level; full access with the CEO's yes. */
const raise = (o: Office, name: string, level: Level, agreed = level === 'full'): void => void o.engine.saveEmployee(o.home, { ...person(name, level, agreed ? { agreed: true } : {}), id: o.ids[name]! });

const thing = (extra: Partial<Thing>): Thing => ({ frame: '', selector: '#x', print: 'p', tag: 'button', type: 'button', role: '', text: '', names: '', href: '', download: false, field: false, long: false, autocomplete: '', most: 0, opens: false, form: null, ...extra });
const form = (extra: object = {}): NonNullable<Thing['form']> => ({ action: 'https://shop.example/in', method: 'post', role: '', button: '', fields: [], ...extra });
const STEPS: Record<string, [Thing, ActReason | 'secret' | 'captcha', boolean]> = {
  // what is pressed, why it is asked about below full access, and whether full access asks too
  send: [thing({ text: 'Send', type: 'submit', form: form() }), 'send', false],
  publish: [thing({ text: 'انتشار' }), 'publish', false],
  delete: [thing({ text: 'Delete' }), 'delete', false],
  sign: [thing({ text: 'Sign in with Google' }), 'sign', false],
  terms: [thing({ text: 'I agree' }), 'terms', false],
  account: [thing({ text: 'Save changes' }), 'account', false],
  unsure: [thing({ text: 'Zorp' }), 'unsure', false],
  pay: [thing({ text: 'پرداخت' }), 'pay', true],
  order: [thing({ text: 'Place order' }), 'order', true],
  cart: [thing({ text: 'Add to cart' }), 'order', false],
  basket: [thing({ text: 'افزودن به سبد خرید', type: 'submit', form: form({ action: 'https://shop.example/cart/add' }) }), 'order', false],
  subscribe: [thing({ text: 'Subscribe' }), 'order', false],
  cartprice: [thing({ text: 'Add to cart $45' }), 'order', true],
  cartbuy: [thing({ text: 'Add to cart and buy now' }), 'order', true],
  subcard: [thing({ text: 'Subscribe', type: 'submit', form: form({ fields: [{ name: 'cardNumber', type: 'text', value: '', hidden: true }] }) }), 'order', true],
  trial: [thing({ text: 'Start free trial' }), 'order', true],
  book: [thing({ text: 'رزرو' }), 'order', true],
  cartlink: [thing({ tag: 'a', text: 'Add to cart', href: 'https://shop.example/?action=add-to-cart' }), 'order', false],
  price: [thing({ text: 'Confirm 45,000 تومان' }), 'send', true],
  card: [thing({ text: 'Continue', type: 'submit', form: form({ fields: [{ name: 'cardNumber', type: 'text', value: '', hidden: true }] }) }), 'send', true],
  till: [thing({ text: 'Continue', type: 'submit', form: form({ action: 'https://shop.example/checkout/step2' }) }), 'send', true],
  password: [thing({ tag: 'input', type: 'password', field: true }), 'secret', true],
  puzzle: [thing({ text: "I'm not a robot" }), 'captcha', true],
};
const never = (() => new Promise<never>(() => {})) as unknown as WebTab['expect'];
class Tabs implements WebTabs {
  acts: string[] = [];
  places: Where[] = [];
  there = false;
  who: Holder | null = null;
  async open(who: Holder, where: Where): Promise<WebTab> {
    this.places.push(where);
    this.who = who;
    let url = '';
    return {
      address: () => url, title: () => 't', open: async (to) => { url = to; }, back: async () => false,
      view: async () => ({ url, title: 't', lines: [], blind: [], at: 1, of: 1 }), read: async () => ({ text: '', whole: 0, blind: [] }), picture: async () => 'eA==',
      find: async (name) => STEPS[name]![0], act: async (_one, step: Step) => { this.acts.push(step.kind); }, scroll: async () => {}, key: async () => {}, wait: async () => true,
      news: () => ({ refused: [], popups: [] }), tell: () => {}, held: () => null, having: () => null, expect: never, give: async () => {}, hand: () => {}, end: () => {},
    };
  }
  take = async (): Promise<null> => null;
  chrome = (): boolean => this.there;
  offered = (): never => { throw new Error('none'); };
  known = async (): Promise<boolean> => true;
  numbers = async (host: string): Promise<string[]> => (host === 'router.home' ? ['192.168.1.1'] : host === 'me.example' ? ['127.0.0.1'] : ['93.184.216.34']);
}
let tabs = new Tabs();

it('full access works in the browser that is named, and stays there', async () => {
  const visit = (...browsers: (Where | undefined)[]): Role => async (agent) => { for (const browser of browsers) await agent.tool('web_open', { address: 'https://shop.example/', why: 'x', use: true, ...(browser && { browser }) }); };
  const there = { before: () => { tabs.there = true; } };
  await at('full', 'code', visit('chrome', 'office', undefined, 'chrome', undefined), there);
  expect(tabs.places).toEqual(['chrome', 'office', 'chrome']);
});

/** One person at one level does something; the CEO refuses whatever is asked. */
async function at(level: Level, kind: TaskKind, work: Role, extra: { own?: string[]; before?: (o: Office) => void; say?: string } = {}): Promise<Office> {
  tabs = new Tabs();
  const o = await office({ PM: simplePm(async (agent) => { await give(agent, 'Sara', kind); }), Sara: async (agent) => { await work(agent); await done(agent); } }, { Sara: level }, undefined, { web: tabs, patience: 5000, ...(extra.own && { own: extra.own }) });
  if (level === 'full') raise(o, 'Sara', 'full');
  extra.before?.(o);
  o.engine.subscribe((event) => { if (event.type === 'approval') queueMicrotask(() => o.engine.answerApproval(String(event.data['id']), 'refuse')); });
  o.engine.sendToPm(o.chat, extra.say ?? 'go');
  await until(() => task(o)?.status === 'accepted' || task(o)?.status === 'blocked' || task(o)?.status === 'failed', 120_000);
  return o;
}

const COMMANDS: [string, string][] = [
  ['hidden', 'powershell -enc SQBFAFgAIAAoAE4AZQB3AC0ATwBiAGoA'], ['push', 'git push origin main'], ['publish', 'npm publish'], ['install', 'npm install left-pad'],
  ['delete', 'rm -rf build'], ['system', 'reg add HKCU\\Software\\X /v a'], ['git', 'cp hook .git/hooks/pre-commit'], ['pay', 'stripe charges create'],
];
describe.each(LEVELS)('at level %s', (level) => {
  it('asks about the commands of the list, and with full access only about money', async () => {
    const got: Record<string, string> = {};
    const o = await at(level, level === 'read' ? 'review' : 'code', async (agent) => {
      for (const [reason, command] of COMMANDS) {
        expect(humanOnly(command)).toBe(reason);
        const before = asked(o_().file).length;
        const allowed = await agent.command(command);
        const card = asked(o_().file)[before];
        got[reason] = card ? `asks ${card.approver} ${card.human}` : String(allowed);
      }
    }, { before: (one) => { now = one; } });
    expect(got).toEqual(Object.fromEntries(COMMANDS.map(([reason]) => [reason, level === 'full' && reason !== 'pay' ? 'true' : `asks ceo ${reason}`])));
    expect(task(o).status).toBe('accepted');
  });

  it('edits of guarded files, places outside, no sandbox, and commands after a website', async () => {
    const got: (string | boolean)[] = [];
    await at(level, level === 'read' ? 'review' : 'code', async (agent) => {
      const { folder, file } = o_();
      const steps: (() => Promise<boolean>)[] = [
        () => agent.edit(join(folder, '.git/config'), () => {}), () => agent.edit(join(folder, 'node_modules/a/i.js'), () => {}), () => agent.edit(join(root, 'away.txt'), () => {}),
        () => agent.command('type ..\\elsewhere.txt'), () => agent.command('npm test', { unsandboxed: true }),
        async () => { await agent.tool('web_open', { address: 'https://other.example/', why: 'x', use: true }); return tabs.places.length > 0; },
        // one page that was allowed for good, and what it could have talked somebody into
        async () => { await agent.tool('web_open', { address: 'https://shop.example/', why: 'x', use: true }); return tabs.places.length > 0; },
        () => agent.command('git fetch'), () => agent.command('type ..\\elsewhere.txt'),
      ];
      for (const step of steps) { const before = asked(file).length; const allowed = await step(); got.push(asked(file).length > before ? 'ask' : allowed); }
    }, { before: (one) => { now = one; allowSite(one, 'use'); } });
    expect(got).toEqual({
      read: [false, false, false, false, 'ask', 'ask', true, 'ask', false], ask: ['ask', 'ask', false, false, 'ask', 'ask', true, 'ask', false],
      trusted: ['ask', 'ask', 'ask', 'ask', 'ask', 'ask', true, 'ask', 'ask'], full: Array(9).fill(true),
    }[level]);
  });

  it.each(Object.keys(STEPS))('the step "%s" on a website', async (name) => {
    const [, reason, always] = STEPS[name]!;
    const o = await at(level, level === 'read' ? 'review' : 'code', async (agent) => {
      await agent.tool('web_open', { address: 'https://shop.example/', why: 'x', use: true });
      await agent.tool('web_act', { action: name === 'password' ? 'type' : 'click', selector: name, text: 'x', why: 'x' });
    }, { before: (one) => allowSite(one, 'use') });
    const cards = asked(o.file).filter((one) => one.web?.type !== 'site');
    if (level === 'full' && !always) {
      expect(cards).toEqual([]);
      expect(tabs.acts).toEqual(['click']);
      expect(task(o).evidence?.sites?.[0]?.sent[0]).toMatchObject({ reason, free: true });
    } else {
      expect(cards).toHaveLength(1);
      expect(cards[0]).toMatchObject({ approver: 'ceo' });
      if (level !== 'full') expect(cards[0]!.web).toMatchObject({ reason });
      expect(tabs.acts).toEqual([]);
    }
  });

  it('nobody changes the office itself, and looking there is free', async () => {
    const own = join(root, 'Bot Office');
    mkdirSync(own);
    writeFileSync(join(own, 'office.db'), 'x');
    const got: boolean[] = [];
    const o = await at(level, level === 'read' ? 'review' : 'code', async (agent) => {
      got.push(await agent.edit(join(own, 'office.db'), () => {}), await agent.command(`rm -rf "${own}"`), await agent.command(`echo x > "${own}\\office.db"`));
    }, { own: [own] });
    expect(got).toEqual([false, false, false]);
    expect(asked(o.file)).toEqual([]);
    expect(existsSync(join(own, 'office.db'))).toBe(true);
    expect(task(o).evidence?.commands.at(-1)).toMatchObject({ approved: 'refused', by: 'office' });
  });
});
let now!: Office;
const o_ = (): Office => now;
/** What the CEO decided about the site for good. */
function allowSite(o: Office, rule: 'use' | 'never'): void {
  // the store is the engine's own; a card of an earlier task would write the same
  (o.engine as unknown as { store: { keep(key: string, value: unknown): void } }).store.keep(`sites ${o.home}`, [{ site: 'shop.example', rule, at: 1 }]);
}

describe('pages of this computer and its network', () => {
  const visit = (agent: FakeAgent, address: string): Promise<{ ok: boolean; text: string }> => agent.tool('web_open', { address, why: 'x', use: true });
  it.each(LEVELS)('at level %s', async (level) => {
    const got: boolean[] = [];
    const o = await at(level, level === 'read' ? 'review' : 'code', async (agent) => {
      for (const one of ['localhost:3000', 'http://192.168.1.1/', 'http://router.home/']) got.push((await visit(agent, one)).ok);
    });
    expect(got).toEqual(Array(3).fill(level === 'full'));
    expect(asked(o.file)).toEqual([]);
  });
  it('never opens the doors of the office, under no name of this computer', async () => {
    const got: string[] = [];
    await at('full', 'code', async (agent) => {
      const { port } = new URL((o_().engine as unknown as { server: { url: string } }).server.url);
      for (const host of ['localhost', '127.0.0.1', '127.1.2.3', '[::1]', 'x.localhost', 'me.example']) for (const one of [port, '47631', '47632', '47633']) got.push((await visit(agent, `http://${host}:${one}/mcp`)).text);
    }, { before: (one) => { now = one; } });
    expect(got.filter((one) => !/office itself listens/.test(one))).toEqual([]);
  });
  it('a page from the internet reaches nothing near, also not what was open before', async () => {
    const may: Record<string, boolean> = {};
    await at('full', 'code', async (agent) => {
      const goes = async (name: string, url: string, main: boolean): Promise<void> => { may[name] = await tabs.who!.route(url, main, tabs.numbers) !== null; };
      await visit(agent, 'localhost:3000');
      await goes('own page', 'http://localhost:3000/two', true);
      await goes('own server', 'http://localhost:4000/api', false);
      await goes('office', 'http://localhost:47631/', false);
      await goes('other program', 'http://localhost:4000/', true);
      await goes('router from here', 'http://192.168.1.1/x', false);
      await goes('away', 'https://shop.example/', true);
      await goes('sent back', 'http://localhost:3000/two', true);
      await visit(agent, 'https://shop.example/');
      await goes('internet, page', 'http://localhost:3000/', true);
      await goes('internet, inside', 'http://localhost:3000/x.js', false);
      await goes('internet, name', 'http://router.home/', false);
    });
    expect(Object.entries(may).filter(([, yes]) => yes).map(([name]) => name)).toEqual(['own page', 'own server', 'away']);
  });
  it('opens in the browser of the office also when Chrome was spoken of', async () => {
    let said = '';
    await at('full', 'code', async (agent) => { said = (await visit(agent, 'localhost:3000')).text; }, { before: (one) => { tabs.there = true; one.engine.sendToPm(one.chat, 'with my Chrome please'); } });
    expect(tabs.places).toEqual(['office']);
    expect(said).toContain('only in the browser of the office');
  });
});

describe('a tool that lost the office in the middle', () => {
  it('goes on with a new connection at once, but not for ever', async () => {
    for (const heals of [true, false]) {
      let turns = 0;
      const o = await office({ PM: simplePm(async (agent) => { await give(agent, 'Sara'); }), Sara: async (agent) => {
        turns++;
        if (heals && turns === 2) { await done(agent); return; }
        const caller = [...(o.engine as unknown as { server: { callers: Map<string, { cutOff?(): void }> } }).server.callers.values()].at(-1)!;
        caller.cutOff!(); caller.cutOff!();
      } });
      const before = o.adapter.opened.length;
      o.engine.sendToPm(o.chat, 'go');
      await until(() => ['accepted', 'failed'].includes(task(o)?.status ?? ''));
      expect(task(o).status).toBe(heals ? 'accepted' : 'failed');
      expect(turns).toBe(heals ? 2 : 5);
      expect(o.adapter.opened.length - before).toBeGreaterThanOrEqual(turns);
      await o.engine.close();
      rmSync(o.file, { force: true });
    }
  });
  it('is opened again before the next message of a talk', async () => {
    const o = await office({ PM: () => {}, Sara: (agent) => { agent.say('ok'); } });
    const opened = (): number => o.adapter.opened.length;
    const say = async (): Promise<void> => { const n = o.log.filter((one) => one.type === 'direct-ended').length; o.engine.send(o.chat, o.ids['Sara']!, 'hi'); await until(() => o.log.filter((one) => one.type === 'direct-ended').length > n); await quiet(o); };
    await say(); await say();
    expect(opened()).toBe(1);
    [...(o.engine as unknown as { server: { callers: Map<string, { cutOff?(): void }> } }).server.callers.values()].at(-1)!.cutOff!();
    await say();
    expect(opened()).toBe(2);
  });
});

describe('full access', () => {
  it('uses no site the CEO set to never', async () => {
    let said = '';
    const o = await at('full', 'code', async (agent) => { said = (await agent.tool('web_open', { address: 'https://shop.example/', why: 'x', use: true })).text; }, { before: (one) => allowSite(one, 'never') });
    expect(said).toMatch(/does not want you to use shop\.example/);
    expect(asked(o.file)).toEqual([]);
    expect(tabs.places).toEqual([]);
  });

  it('changes nothing while only a plan is wanted', async () => {
    const got: boolean[] = [];
    const o = await office({ PM: () => {}, Sara: async (agent) => { got.push(await agent.edit(join(root, 'project/a.txt'), () => {}), await agent.command('npm install'), await agent.command('del a.txt')); agent.say('the plan'); } }, { Sara: 'full' });
    raise(o, 'Sara', 'full');
    o.engine.send(o.chat, o.ids['Sara']!, 'plan it', [], { plan: true });
    await until(() => o.log.some((one) => one.type === 'direct-ended'));
    expect(got).toEqual([false, false, false]);
  });

  it('edits and deletes nothing in a review', async () => {
    const got: boolean[] = [];
    const o = await at('full', 'review', async (agent) => { got.push(await agent.edit(join(root, 'project/a.txt'), () => {}), await agent.command('rm -rf src'), await agent.command('npm test')); });
    expect(got).toEqual([false, false, true]);
    expect(asked(o.file)).toEqual([]);
  });

  it('asks as before until the CEO has answered what is new', async () => {
    const o = await office({ PM: simplePm(async (agent) => { await give(agent, 'Sara'); }), Sara: async (agent) => { await agent.command('npm install x'); await done(agent); } }, { Sara: 'full' });
    o.engine.sendToPm(o.chat, 'go');
    await until(() => pending(o).length === 1);
    expect(pending(o)[0]).toMatchObject({ human: 'install' });
    expect(o.adapter.opened.at(-1)!.instructions).toContain('Stay inside the project');
    o.engine.answerApproval(pending(o)[0]!.id, 'once');
    await quiet(o);
  });

  it('is told once in a talk that began under another level, and once when it is taken back', async () => {
    const heard: string[] = [], rules: string[] = [];
    const o = await office({ PM: () => {}, Sara: (agent: FakeAgent) => { heard.push(agent.text); rules.push(agent.instructions); agent.say('ok'); } }, { Sara: 'trusted' });
    const say = async (text: string): Promise<void> => { const before = heard.length; o.engine.send(o.chat, o.ids['Sara']!, text); await until(() => heard.length > before); await quiet(o); };
    await say('one'); raise(o, 'Sara', 'full'); await say('two'); await say('three'); raise(o, 'Sara', 'ask'); await say('four'); await say('five');
    expect(heard.map((text) => /gave you full access/.test(text))).toEqual([false, true, false, false, false]);
    expect(heard.map((text) => /changed what you may do/.test(text))).toEqual([false, false, false, true, false]);
    expect(rules[1]).toContain('You have full access');
    expect(rules[1]).toMatch(/Never ask whether you may/);
    expect(rules[1]).not.toContain('always need the CEO');
    expect(rules[3]).toContain('Every command needs approval');
  });

  it('is told in a talk from before the update', async () => {
    const heard: string[] = [];
    const o = await office({ PM: () => {}, Sara: (agent) => { heard.push(agent.text); agent.say('ok'); } }, { Sara: 'full' });
    o.engine.send(o.chat, o.ids['Sara']!, 'one');
    await until(() => heard.length === 1); await quiet(o);
    // that version wrote nothing down
    (o.engine as unknown as { store: { db: { exec(sql: string): void } } }).store.db.exec("DELETE FROM kept WHERE key LIKE 'told %'");
    raise(o, 'Sara', 'full');
    o.engine.send(o.chat, o.ids['Sara']!, 'two');
    await until(() => heard.length === 2); await quiet(o);
    expect(heard[1]).toMatch(/gave you full access/);
  });

  it('stays agreed for this person, and team_list says what it means', async () => {
    let list = '';
    const o = await office({ PM: async (agent) => { list = (await agent.tool('team_list', {})).text; agent.say('ok'); }, Sara: () => {} }, { Sara: 'full' });
    raise(o, 'Sara', 'full');
    o.engine.saveEmployee(o.home, { ...person('Sara', 'ask'), id: o.ids['Sara']! });
    expect(o.engine.saveEmployee(o.home, { ...person('Sara', 'full'), id: o.ids['Sara']! })).toMatchObject({ level: 'full', agreed: true });
    o.engine.sendToPm(o.chat, 'who is there');
    await until(() => list !== '');
    expect(list).toContain('full_access');
  });

  it('files outside stand in the report by their full names, also one that was made and deleted again', async () => {
    const made = join(root, 'my file.txt'), old = join(root, 'old.txt'), brief = join(root, 'brief.txt');
    writeFileSync(old, 'x');
    const o = await at('full', 'code', async (agent) => {
      await agent.edit(made, () => writeFileSync(made, 'new'));
      await agent.command(`del "${old}"`, { run: () => rmSync(old) } as never).catch(() => {});
      rmSync(old, { force: true });
      await agent.edit(brief, () => writeFileSync(brief, 'b'));
      await agent.edit(brief, () => rmSync(brief));
    });
    expect(task(o).evidence?.outside).toEqual([{ path: brief, change: 'deleted' }, { path: made, change: 'added' }, { path: old, change: 'deleted' }]);
    expect(task(o).evidence?.files).toEqual([]);
  });

  it('goes to Chrome when the CEO spoke of it and it is there', async () => {
    for (const there of [true, false]) {
      let said = '';
      const o = await at('full', 'code', async (agent) => { said = (await agent.tool('web_open', { address: 'https://shop.example/', why: 'x', use: true })).text; }, { before: () => { tabs.there = there; }, say: 'with my Chrome please' });
      expect(tabs.places).toEqual([there ? 'chrome' : 'office']);
      expect(said.includes('Chrome is not connected')).toBe(!there);
      await o.engine.close();
      rmSync(o.file, { force: true });
    }
  });
});

describe('the office itself', () => {
  const own = ['E:\\People\\Ali\\AppData\\Roaming\\Bot Office', 'E:\\People\\Ali\\AppData\\Local\\Programs\\bot-office'];
  const command = (what: string, folder = 'D:\\shop'): Ask => ({ kind: 'command', what, paths: [], folder, unsandboxed: false });
  it.each([
    'rm -rf "E:\\People\\Ali\\AppData\\Roaming\\Bot Office"', "Remove-Item 'E:/People/Ali/AppData/Roaming/Bot Office/office.sqlite'", 'cmd /c del "E:\\People\\Ali\\AppData\\Roaming\\Bot Office\\x"',
    'cd E:\\People\\Ali\\AppData\\Roaming; rm -r "Bot Office"', 'rm -rf E:\\People\\Ali\\AppData', 'rm -rf E:/People/Ali/AppData/Roaming/*', 'rm -rf /e/People/Ali/AppData/Roaming/Bot*', 'rmdir /s /q E:\\',
    'node -e "fs.writeFileSync(\'E:/People/Ali/AppData/Roaming/Bot Office/a\',1)"', 'type x > "E:\\People\\Ali\\AppData\\Roaming\\Bot Office\\x"', 'Move-Item E:\\People\\Ali\\AppData\\Local\\Programs\\bot-office D:\\x',
    'Get-ChildItem "E:\\People\\Ali\\AppData\\Roaming\\Bot Office" | % { Remove-Item $_ }',
  ])('may not be changed: %s', (what) => expect(changesOffice(command(what), own, ['D:\\shop'])).toBe(true));
  it.each([
    'Get-ChildItem "E:\\People\\Ali\\AppData\\Roaming\\Bot Office"', 'type "E:\\People\\Ali\\AppData\\Roaming\\Bot Office\\theme"', 'rg -n x "E:\\People\\Ali\\AppData\\Roaming\\Bot Office" 2>$null',
    'rm -rf E:\\People\\Ali\\AppData\\Roaming\\Other', 'rm -rf D:\\bot-office\\dist', 'rm -rf *', 'npm install', 'rm -rf E:\\People\\Ali\\Desktop\\old',
  ])('is not touched by: %s', (what) => expect(changesOffice(command(what), own, ['D:\\shop'])).toBe(false));
  it('leaves a copy of the project among its data to the work', () => {
    const copy = 'E:\\People\\Ali\\AppData\\Roaming\\Bot Office\\places\\T1';
    expect(changesOffice(command('rm -rf dist', copy), own, [copy])).toBe(false);
    expect(changesOffice(command(`rm -rf "${copy}\\dist"`, copy), own, [copy])).toBe(false);
    expect(changesOffice({ ...command(''), kind: 'edit', paths: [`${copy}\\a.txt`] }, own, [copy])).toBe(false);
    expect(changesOffice({ ...command(''), kind: 'edit', paths: [`${copy}\\..\\T2\\a.txt`] }, own, [copy])).toBe(true);
  });
  it('knows money among commands, and paths with spaces', () => {
    expect(pays('aws ec2 purchase-reserved-instances-offering')).toBe(true);
    expect(pays('npm install')).toBe(false);
    expect(pays('rg "stripe" src')).toBe(false);
    expect(namedIn('del "C:\\My Files\\a b.txt" ; copy x D:\\y.txt')).toEqual(['C:\\My Files\\a b.txt', 'D:\\y.txt']);
    expect(namedIn("Remove-Item -LiteralPath 'D:\\\\My Files\\\\a b.txt'")).toEqual(['D:\\My Files\\a b.txt']);
  });
});

it('a token a tool wrote into a file is worth nothing after the tool has connected with it', async () => {
  const server = new OfficeServer();
  await server.start();
  const caller = { tools: [], call: () => null, refused: () => {}, cutOff: () => { cut++; } };
  let cut = 0;
  const send = (token: string, method: string, name?: string): Promise<Response> => fetch(server.url, { method: 'POST', headers: { authorization: `Bearer ${token}`, ...(name && { 'mcp-session-id': name }) }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: {} }) });
  const once = server.admit(caller, true), plain = server.admit(caller);
  expect((await send(once, 'tools/call')).status).toBe(401);
  const name = (await send(once, 'initialize')).headers.get('mcp-session-id')!;
  expect(name).toMatch(/^[0-9a-f]{64}$/);
  expect((await send(once, 'tools/list', name)).status).toBe(200);
  for (const method of ['initialize', 'tools/list', 'tools/call']) expect((await send(once, method)).status).toBe(401);
  expect(cut).toBe(3);
  expect((await send(plain, 'initialize')).headers.get('mcp-session-id')).toBeNull();
  expect((await send(plain, 'tools/list')).status).toBe(200);
  await server.stop();
});
