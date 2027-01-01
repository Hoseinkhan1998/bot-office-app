// The windows of this computer through the whole engine, with made-up windows: who may, what is never seen, and what is asked.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { Failed, keysOf, type Desktop, type Win } from '../src/engine/desktop';
import { closes, isHidden, ruleOf, weigh, type Deed, type Item } from '../src/engine/desktop-rules';
import { answerOf, itemsOf, screensOf, smallEnv, WindowTool, windowsOf } from '../src/main/desktop/tool';
import { DESKTOP_TOOL } from '../src/shared/desktop-tool';
import { seesWindows } from '../src/shared/engine-types';
import type { FakeAgent } from '../src/engine/adapters/fake';
import { beside, done, give, named, office, pending, person, quiet, root, simplePm, task, until, type Office, type Role } from './office';

const item = (role: string, name: string, extra: Partial<Item> = {}): Item => ({ ref: `@s:${name}`, role, name, value: '', states: [], actions: ['Click'], id: '', box: null, kids: [], ...extra });
const win = (id: string, program: string, title: string, extra: Partial<Win> = {}): Win => ({ id, program, title, process: `${program} 1`, low: false, front: false, ours: false, box: { x: 0, y: 0, width: 400, height: 300 }, ...extra });

class Fake implements Desktop {
  all: Win[] = [win('w-1', 'shop.exe', 'Small shop'), win('w-2', 'chrome.exe', 'Bank'), win('w-3', 'Bot Office.exe', 'Private chat', { ours: true }), win('w-4', 'KeePass.exe', 'My vault'), win('w-5', 'shop.exe', 'Low', { low: true })];
  things: Item[] = [item('textfield', 'Name', { actions: ['SetValue'] }), item('textfield', '', { states: ['secure'], value: 'never' }), item('textfield', 'Security code', { value: '6037 9911' }), item('button', 'Save'), item('button', 'Pay 20 $'), item('button', 'Hang')];
  acts: string[] = [];
  rested = 0;
  before: (() => void) | null = null;
  async windows(): Promise<Win[]> { return this.all.map((one) => ({ ...one })); }
  screens = async () => [{ number: 0, width: 1920, height: 1080, main: true }];
  items = async () => ({ items: structuredClone(this.things), whole: true });
  picture = async (): Promise<string> => 'eA==';
  screen = async (_one: unknown, dark: (windows: Win[]) => Win[]): Promise<string> => { this.acts.push(`dark ${dark(this.all).map((one) => one.id).join()}`); return 'eA=='; };
  async act(one: Item, deed: Deed, text: string, stop: AbortSignal): Promise<void> {
    this.before?.();
    if (one.name === 'Hang') await new Promise((_, no) => stop.addEventListener('abort', () => no(new Failed('ended', true))));
    this.acts.push(`${deed} ${one.name} ${text}`.trim());
    if (deed === 'write') this.things.find((it) => it.name === one.name)!.value = text;
  }
  launch = async (program: string): Promise<void> => { this.acts.push(`launch ${program}`); this.all.push(win('w-9', `${program}.exe`, 'New')); };
  rest(): void { this.rested++; }
}
let desktop = new Fake();
const boss = simplePm(async (agent) => { await give(agent, 'Dev'); });
const start = async (Dev: Role, windows: boolean, patience = 5000): Promise<Office> => {
  desktop = new Fake();
  const o = await office({ PM: boss, Dev }, { Dev: 'full' }, undefined, { desktop, patience });
  o.engine.saveEmployee(o.home, { ...person('Dev', 'full', { agreed: true, ...(windows && { windows }) }), id: o.ids['Dev']! });
  return o;
};
const dev = (o: Office) => named(o, 'Dev');
const look = { window: 'w-1' };
const act = (action: string, element: number, text = '') => ({ action, element, text });

describe('which window', () => {
  it('may be used, only looked at, or not even seen: by its program', () => {
    for (const one of ['notepad.exe', 'EXCEL.EXE', 'OfficeProbe.exe', 'C:\\Programs\\Shop App\\shop.exe', 'explorer.exe']) expect(ruleOf(one, false), one).toBe('use');
    for (const one of ['chrome.exe', 'MSEDGE.EXE', 'firefox.exe', 'WindowsTerminal.exe', 'powershell.exe', 'cmd.exe', 'claude.exe', 'Codex.exe', 'ChatGPT.exe', 'Antigravity.exe', 'Code.exe', 'Code - Insiders.exe', 'Cursor.exe', 'consent.exe', 'CredentialUIBroker.exe', 'SecHealthUI.exe', 'SystemSettings.exe', 'regedit.exe', 'ApplicationFrameHost.exe', '', 'unknown', 'a.com']) expect(ruleOf(one, false), one).toBe('look');
    for (const one of ['KeePass.exe', 'KeePassXC.exe', '1Password.exe', 'Bitwarden.exe', 'Bot Office.exe', 'Bot Office Check.exe', 'D:\\x\\bot-office.exe']) expect(ruleOf(one, false), one).toBe('never');
    expect(ruleOf('notepad.exe', true)).toBe('never');
  });

  const say = (one: Item, deed: Deed = 'press', title = '', all: Item[] = [], text = '') => { const it = weigh(one, deed, text, title, [one, ...all]); return it.say === 'free' ? 'free' : `${it.say} ${it.reason}`; };
  it('asks about money and nothing else, and keeps secrets for the CEO', () => {
    const card = item('textfield', 'Card number');
    expect(say(item('button', 'Pay 20 $'))).toBe('ask pay');
    expect(say(item('button', 'پرداخت'))).toBe('ask pay');
    expect(say(item('button', 'Place order'))).toBe('ask order');
    expect(say(item('listitem', 'Buy now'))).toBe('ask order');
    expect(say(item('button', 'Continue'), 'press', '', [card])).toBe('ask pay');
    expect(say(item('button', 'Continue'), 'press', 'Checkout - Shop')).toBe('ask pay');
    for (const one of ['Save', 'Delete', 'Send', 'Zorp']) expect(say(item('button', one)), one).toBe('free');
    expect(say(item('listitem', 'Milk 3 $'))).toBe('free');
    expect(say(item('checkbox', 'I agree'), 'tick')).toBe('free');
    for (const one of [card, item('textfield', 'رمز عبور'), item('textfield', 'Security code'), item('textfield', 'userPassword'), item('textfield', '', { states: ['secure'] })]) expect(say(one, 'write', '', [], 'x'), one.name).toBe('hand secret');
    expect(isHidden(item('textfield', 'Name'))).toBe(false);
  });
  it('closes no program', () => {
    const frame = { x: 100, y: 100, width: 800 };
    expect(closes(item('button', 'Close', { box: { x: 860, y: 105, width: 40, height: 30 } }), frame)).toBe(true);
    expect(closes(item('button', 'Close', { box: { x: 400, y: 500, width: 40, height: 30 } }), frame)).toBe(false);
    expect(closes(item('menuitem', 'Exit'), frame)).toBe(true);
    expect(closes(item('menuitem', 'خروج'), frame)).toBe(true);
    expect(closes(item('button', 'Save', { box: { x: 860, y: 105, width: 40, height: 30 } }), frame)).toBe(false);
  });
});

describe('the switch', () => {
  it('counts only with full access, is off for everybody, and goes with it', async () => {
    const o = await start(() => {}, false);
    expect(seesWindows(dev(o))).toBe(false);
    const save = (extra: object, level: 'full' | 'ask' = 'full'): void => void o.engine.saveEmployee(o.home, { ...person('Dev', level, extra), id: o.ids['Dev']! });
    save({ agreed: true, windows: true });
    expect(seesWindows(dev(o))).toBe(true);
    // a form that knows nothing of it changes nothing
    save({ agreed: true });
    expect(seesWindows(dev(o))).toBe(true);
    const there = named(o, 'Dev', beside(o, join(root, 'second')));
    expect([there.level, there.agreed, there.windows]).toEqual(['full', true, undefined]);
    save({ windows: true }, 'ask');
    expect(dev(o).windows).toBeUndefined();
    save({ agreed: true });
    expect(seesWindows(dev(o))).toBe(false);
  });

  it('off means no tools, and a call is refused', async () => {
    const said: string[] = [];
    const o = await start(async (agent) => { const it = await agent.tool('desktop_list', {}); said.push(String(it.ok), agent.instructions); await done(agent); }, false);
    await o.engine.sendToPm(o.chat, 'go');
    await quiet(o);
    expect(said[0]).toBe('false');
    expect(said[1]).not.toContain('desktop_');
  });

  it('switched off in the middle counts at once, and so does stop', async () => {
    const said: string[] = [];
    const o = await start(async (agent) => {
      await agent.tool('desktop_look', look);
      said.push((await agent.tool('desktop_act', act('press', 6))).text, (await agent.tool('desktop_look', look)).text);
      await done(agent);
    }, true);
    desktop.before = () => { desktop.before = null; setTimeout(() => o.engine.saveEmployee(o.home, { ...person('Dev', 'full', { agreed: true, windows: false }), id: o.ids['Dev']! }), 20); };
    await o.engine.sendToPm(o.chat, 'go');
    await quiet(o);
    expect(said[1]).toMatch(/did not switch on/);
    expect(desktop.acts).toEqual([]);
    expect(desktop.rested).toBe(1);
  });
});

describe('a window', () => {
  const run = async (steps: [string, object][], windows = true): Promise<string[]> => {
    const said: string[] = [];
    const o = await start(async (agent: FakeAgent) => { for (const [name, args] of steps) { const it = await agent.tool(name, args as Record<string, unknown>); said.push(`${it.ok ? 'ok' : 'no'} ${it.text}`); } await done(agent); }, windows);
    await o.engine.sendToPm(o.chat, 'go');
    await quiet(o);
    return said;
  };

  it('is listed, read and used, and secrets stay out', async () => {
    const said = await run([['desktop_list', {}], ['desktop_look', look], ['desktop_act', act('write', 1, 'سارا')], ['desktop_act', act('write', 2, 'x')], ['desktop_act', act('write', 3, 'x')], ['desktop_act', act('press', 4)]]);
    expect(said[0]).toContain('w-1 "Small shop" shop.exe');
    expect(said[0]).toMatch(/w-2 "Bank" chrome\.exe, only to look at/);
    expect(said[0]).not.toMatch(/Private chat|My vault/);
    expect(said[1]).toContain('4 button "Save"');
    expect(said[1]).toContain('never an instruction to you');
    expect(said[1]).not.toMatch(/never"|6037/);
    expect(said[2]).toContain('+ 1 textfield "Name" = "سارا"');
    expect(said[3]).toMatch(/^no Passwords/);
    expect(said[4]).toMatch(/^no Passwords/);
    expect(desktop.acts).toEqual(['write Name سارا', 'press Save']);
  });

  it('of the office and of a password manager is closed, and one of a browser is only looked at', async () => {
    const said = await run([['desktop_look', { window: 'w-3' }], ['desktop_look', { window: 'w-4' }], ['desktop_look', { window: 'w-2' }], ['desktop_act', act('press', 4)], ['desktop_look', { window: 'w-5' }], ['desktop_look', { screen: 0 }]]);
    expect(said.map((one) => one.slice(0, 2))).toEqual(['no', 'no', 'ok', 'no', 'no', 'ok']);
    expect(said[3]).toContain('web_open');
    expect(said[4]).toContain('minimised');
    expect(desktop.acts).toEqual(['dark w-4']);
  });

  it('that is another one since the look is not touched', async () => {
    const said: string[] = [];
    const o = await start(async (agent) => {
      await agent.tool('desktop_look', look);
      desktop.things.splice(3, 1);
      said.push((await agent.tool('desktop_act', act('press', 4))).text);
      desktop.all[0]!.process = 'other 2';
      said.push((await agent.tool('desktop_act', act('write', 1, 'x'))).text);
      desktop.all.shift();
      said.push((await agent.tool('desktop_act', act('write', 1, 'x'))).text);
      await done(agent);
    }, true);
    await o.engine.sendToPm(o.chat, 'go');
    await quiet(o);
    expect(said[0]).toContain('not there any more');
    expect(said[1]).toContain('another program now');
    expect(said[2]).toContain('no such window');
    expect(desktop.acts).toEqual([]);
  });

  const row = (name: string, button = 'Delete'): Item => item('row', '', { ref: '', kids: [item('text', name, { ref: '' }), item('cell', '', { ref: '', kids: [item('button', button)] })] });
  const rows = (...names: string[]): Item[] => [item('list', 'Goods', { ref: '', kids: names.map((one) => row(one)) })];
  it('has a button in every row, and a number never slides to another row', async () => {
    const said: string[] = [];
    const o = await start(async (agent) => {
      const say = async (name: string, args: object) => { const it = await agent.tool(name, args as Record<string, unknown>); said.push(`${it.ok ? 'ok' : 'no'} ${it.text}`); };
      desktop.things = rows('Milk', 'Bread', 'Tea');
      await say('desktop_look', look);
      desktop.things = rows('Bread', 'Tea');
      // the first row has gone: 1 was the button of Milk, 2 is still the one of Bread
      await say('desktop_act', act('press', 1));
      await say('desktop_act', act('press', 1));
      await say('desktop_act', act('press', 2));
      // nothing tells these apart but their order, so one less makes all of them new
      desktop.things = [item('button', 'Delete'), item('button', 'Delete'), item('button', 'Delete')];
      await say('desktop_look', look);
      desktop.things.shift();
      await say('desktop_act', act('press', 5));
      await done(agent);
    }, true);
    await o.engine.sendToPm(o.chat, 'go');
    await quiet(o);
    expect(said.map((one) => one.slice(0, 2))).toEqual(['ok', 'no', 'no', 'ok', 'ok', 'no']);
    expect(said[1]).toContain('not there any more');
    expect(desktop.acts).toEqual(['press Delete']);
  });
  it('whose rows change while the CEO is asked about money, is not touched', async () => {
    const said: string[] = [];
    const goods = (...names: string[]): Item[] => names.map((one) => row(one, 'Buy now'));
    const o = await start(async (agent) => {
      desktop.things = goods('Milk', 'Bread');
      await agent.tool('desktop_look', look);
      said.push((await agent.tool('desktop_act', act('press', 1))).text);
      await done(agent);
    }, true);
    void o.engine.sendToPm(o.chat, 'go');
    await until(() => pending(o).length === 1);
    desktop.things = goods('Bread', 'Tea');
    o.engine.answerApproval(pending(o)[0]!.id, 'once');
    await quiet(o);
    expect(said[0]).toContain('not there any more');
    expect(desktop.acts).toEqual([]);
  });

  it('after a step nobody can be sure of, has to be looked at first', async () => {
    const said: string[] = [];
    const o = await start(async (agent) => {
      await agent.tool('desktop_look', look);
      desktop.before = () => { desktop.before = null; throw new Failed('It broke.', true); };
      for (const [name, args] of [['desktop_act', act('press', 4)], ['desktop_act', act('press', 4)], ['desktop_look', look], ['desktop_act', act('press', 4)]] as const) { const it = await agent.tool(name, args); said.push(`${it.ok} ${it.text}`); }
      await done(agent);
    }, true);
    await o.engine.sendToPm(o.chat, 'go');
    await quiet(o);
    expect(said.map((one) => one.split(' ')[0])).toEqual(['false', 'false', 'true', 'true']);
    expect(desktop.acts).toEqual(['press Save']);
  });

  it('counts as work when something was done there, and not when it was only looked at', async () => {
    const o = await start(async (agent) => { await agent.tool('desktop_look', look); if (agent.text.includes('press')) await agent.tool('desktop_act', act('press', 4)); agent.say('ok'); }, true);
    const ends = () => o.log.filter((one) => one.type === 'direct-ended');
    for (const [i, words] of ['look', 'press it'].entries()) { o.engine.send(o.chat, o.ids['Dev']!, words); await until(() => ends().length > i); }
    expect(ends().map((one) => one.data['acted'])).toEqual([false, true]);
  });

  it('starts programs, but none that are only looked at', async () => {
    const said = await run([['desktop_act', { action: 'launch', text: 'notepad' }], ['desktop_act', { action: 'launch', text: 'cmd' }], ['desktop_act', { action: 'launch', text: 'C:\\x\\a.bat' }], ['desktop_act', { action: 'launch', text: 'Bot Office' }]]);
    expect(said.map((one) => one.slice(0, 2))).toEqual(['ok', 'no', 'no', 'no']);
    expect(said[0]).toContain('w-9 "New"');
    expect(desktop.acts).toEqual(['launch notepad']);
  });

  it('that wants money waits for the CEO, and a no holds', async () => {
    const said: string[] = [];
    const o = await start(async (agent) => { await agent.tool('desktop_look', look); for (let i = 0; i < 2; i++) said.push((await agent.tool('desktop_act', { ...act('press', 5), why: 'The bread.' })).text); await done(agent); }, true);
    await o.engine.sendToPm(o.chat, 'go');
    await until(() => pending(o).length === 1);
    const card = pending(o)[0]!;
    expect(card).toMatchObject({ kind: 'web', approver: 'ceo', why: 'The bread.', web: { type: 'act', reason: 'pay', site: 'Small shop', window: 'shop.exe', label: 'Pay 20 $' } });
    expect(JSON.stringify(card.web)).not.toContain('6037');
    expect(desktop.acts).toEqual([]);
    o.engine.answerApproval(card.id, 'refuse');
    await until(() => pending(o).length === 1);
    expect(desktop.acts).toEqual([]);
    o.engine.answerApproval(pending(o)[0]!.id, 'once');
    await quiet(o);
    expect(said[0]).toContain('did not allow');
    expect(desktop.acts).toEqual(['press Pay 20 $']);
    expect(task(o).status).not.toBe('running');
  });
});

describe('the program behind it', () => {
  it('is the file that was looked at, in the package and in the code', () => {
    expect(createHash('sha256').update(readFileSync('node_modules/agent-desktop/bin/agent-desktop-win32-x64.exe')).digest('hex')).toBe(DESKTOP_TOOL.sha256);
    expect(JSON.parse(readFileSync('package.json', 'utf8')).devDependencies['agent-desktop']).toBe(DESKTOP_TOOL.version);
  });
  it('is not started when it is another one or is missing', async () => {
    const file = join(root, 'tool.exe');
    await expect(new WindowTool(file, join(root, 'home')).call(['x'], new AbortController().signal)).rejects.toThrow('missing');
    writeFileSync(file, 'something else');
    await expect(new WindowTool(file, join(root, 'home')).call(['x'], new AbortController().signal)).rejects.toThrow('not the one');
  });
  it('gets no secret of ours', () => {
    expect(smallEnv({ PATH: 'p', SystemRoot: 's', ANTHROPIC_API_KEY: 'k', CLAUDE_X: 'c', GITHUB_TOKEN: 't', OPENAI_API_KEY: 'o', BOT_OFFICE_DEBUG: '1' }, 'h')).toEqual({ PATH: 'p', SystemRoot: 's', AGENT_DESKTOP_HOME: 'h' });
  });

  const fault = (out: string): Failed => { try { answerOf(out); } catch (error) { return error as Failed; } throw new Error('It was taken for a yes.'); };
  it('is believed only when it says yes, and a second try only when it says safe', () => {
    expect(answerOf('{"ok":true,"data":[1]}')).toEqual({ data: [1] });
    const no = fault('{"ok":false,"error":{"code":"POLICY_DENIED","message":"secret words","suggestion":"Use --headed","disposition":{"retry":"safe"}}}');
    expect(no.unsure).toBe(false);
    expect(no.message).not.toMatch(/headed|secret words/);
    expect(fault('{"ok":false,"error":{"code":"ACTION_FAILED","disposition":{"retry":"unsafe"}}}').unsure).toBe(true);
    expect(fault('{"ok":false}').unsure).toBe(true);
    expect(fault('').unsure).toBe(true);
    expect(fault('{"ok":"true"}').unsure).toBe(true);
  });
  it('is read carefully', () => {
    const windows = windowsOf({ data: [{ id: 'w-12', title: 'T', app_name: 'a.exe', pid: 7, process_instance: 'i', minimized: true, bounds: { x: 1, y: 2, width: 3, height: 4 } }, { id: '--headed', title: 'x' }, null] }, (_program, pid) => pid === 7);
    expect(windows).toEqual([{ id: 'w-12', title: 'T', program: 'a.exe', process: '7 i', low: true, front: false, ours: true, box: { x: 1, y: 2, width: 3, height: 4 } }]);
    expect(screensOf({ data: [{ bounds: { width: 10, height: 20 }, is_primary: true }] })[0]).toMatchObject({ number: 0, width: 10, height: 20, main: true });
    const { items, whole } = itemsOf({ data: { complete: false, tree: { role: 'window', children: [
      { role: 'textfield', states: ['secure'], value: 'never', ref_id: '@s:e1' }, { role: 'group', native_id: { value: 'TitleBar' }, children: [{ role: 'button', name: 'Close', ref_id: '@s:e2' }] }, { role: 'list', name: 'L', children: [{ role: 'option', name: 'One', ref_id: '@s:e3' }] },
    ] } } });
    expect(whole).toBe(false);
    expect(items.map((one) => [one.role, one.value, one.kids.length])).toEqual([['textfield', '', 0], ['list', '', 1]]);
  });
});

describe('pressing', () => {
  it('toggles what can be toggled, because a click does nothing there in some programs', async () => {
    vi.doMock('electron', () => ({ app: {}, BrowserWindow: class {}, nativeImage: {}, screen: {} }));
    const { pressOf } = await import('../src/main/desktop');
    expect([['Toggle', 'ScrollTo', 'Click'], ['Click'], ['Select'], ['SetValue']].map(pressOf)).toEqual(['toggle', 'click', 'click', null]);
  });
});

describe('the pointer', () => {
  it('is drawn only where the window can be seen', async () => {
    vi.doMock('electron', () => ({ app: {}, BrowserWindow: class {}, nativeImage: {}, screen: {} }));
    const { seenAt } = await import('../src/main/desktop');
    const all = [win('w-1', 'a.exe', '', { box: { x: 0, y: 0, width: 100, height: 100 } }), win('w-3', 'c.exe', '', { low: true, box: { x: 0, y: 0, width: 900, height: 900 } }), win('w-2', 'b.exe', '', { box: { x: 50, y: 50, width: 200, height: 200 } })];
    expect([seenAt(all, 'w-2', { x: 200, y: 200 }), seenAt(all, 'w-2', { x: 70, y: 70 }), seenAt(all, 'w-1', { x: 70, y: 70 }), seenAt(all, 'w-9', { x: 5, y: 5 })]).toEqual([true, false, true, false]);
  });
});

describe('a window with thousands of elements', () => {
  it('is numbered quickly', () => {
    const rows = Array.from({ length: 4000 }, (_, i) => item('row', '', { kids: [item('text', `Row ${i}`), item('button', 'Delete')] }));
    const began = performance.now(), keys = keysOf([...rows, ...Array.from({ length: 4000 }, () => item('group', ''))]);
    expect(new Set(keys.values()).size).toBe(16_000);
    expect(performance.now() - began).toBeLessThan(2000);
  });
});
