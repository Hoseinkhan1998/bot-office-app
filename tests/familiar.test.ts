// What a message can carry, planning first, taking work back, and skills.
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { FakeAgent } from '../src/engine/adapters/fake';
import { decide, pathsIn, type Ask } from '../src/engine/rules';
import { codexPlugins, headOf } from '../src/engine/skills';
import { readFile } from 'node:fs/promises';
import { give, office, pending, root, done, task, until, type Office } from './office';

const ends = (o: Office) => o.log.filter((one) => one.type === 'direct-ended').map((one) => one.data);
const put = (path: string, text = 'x'): string => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); return path; };
const skill = (folder: string, name: string, description = `does ${name} well`): string => put(join(folder, name, 'SKILL.md'), `---\nname: ${name}\ndescription: ${description}\n---\n\nHow to ${name}.\n`);

describe('files and folders of a message', () => {
  it('opens exactly the attached file, only for reading, and only in this conversation', async () => {
    const seen: Record<string, boolean> = {};
    let text = '';
    const o = await office({ PM: () => {}, Sara: async (agent) => {
      if (/^elsewhere/.test(agent.text)) { seen['elsewhere'] = await agent.look(seen['path'] as unknown as string); return agent.say('x'); }
      text = agent.text;
      const path = /copy of it here:\n(.+)\n/.exec(agent.text)![1]!;
      (seen as Record<string, unknown>)['path'] = path;
      seen['file'] = await agent.look(path);
      seen['folder'] = await agent.look(dirname(path));
      seen['neighbour'] = await agent.look(join(dirname(path), 'neighbour.txt'));
      seen['around'] = await agent.look(`${path}\\..\\neighbour.txt`);
      seen['write'] = await agent.edit(path, () => {});
      agent.say('read');
    } });
    const kept = o.engine.keepFile(put(join(root, 'mine', "plan's (of) 1405.pdf"), '%PDF'));
    expect(kept).toMatchObject({ name: "plan's (of) 1405.pdf", size: 4 });
    o.engine.send(o.chat, o.ids['Sara']!, 'look at it', [{ name: kept.name, mime: 'application/octet-stream', data: '', kept: kept.kept }]);
    await until(() => ends(o).length === 1);
    expect(text).toContain("plan's (of) 1405.pdf");
    expect(text).not.toContain(join(root, 'mine'));
    expect(text).toContain('plan_s _of_ 1405.pdf');
    expect(seen).toMatchObject({ file: true, folder: false, neighbour: false, around: false, write: false });
    const chat = o.engine.newConversation(o.engine.state().projects[0]!.id, 'two').id;
    o.engine.send(chat, o.ids['Sara']!, 'elsewhere');
    await until(() => ends(o).length === 2);
    expect(seen['elsewhere']).toBe(false);
    // it can be sent once more, and a made-up one cannot
    expect(() => o.engine.send(o.chat, o.ids['Sara']!, 'again', [{ name: 'x', mime: 'application/octet-stream', data: '', kept: kept.kept }])).not.toThrow();
    expect(() => o.engine.send(o.chat, o.ids['Sara']!, 'again', [{ name: 'x', mime: 'application/octet-stream', data: '', kept: '../../x' }])).toThrow(/not there/);
    expect(() => o.engine.keepFile(root)).toThrow(/no file/);
  });

  it('reads a second folder freely and asks before writing there', async () => {
    const seen: Record<string, boolean> = {};
    const other = join(root, 'other');
    put(join(other, 'a.txt'));
    const o = await office({ PM: () => {}, Sara: async (agent) => {
      seen['read'] = await agent.look(join(other, 'a.txt'));
      seen['beside'] = await agent.look(join(root, 'secret.txt'));
      seen['write'] = await agent.edit(join(other, 'b.txt'), () => {});
      agent.say('done');
    } });
    expect(() => o.engine.changeConversation(o.chat, { folders: [other] })).toThrow(/not picked/);
    const folder = o.engine.offerFolder(other);
    o.engine.changeConversation(o.chat, { folders: [folder] });
    expect(o.engine.state().conversations[0]!.folders).toEqual([folder]);
    o.engine.send(o.chat, o.ids['Sara']!, 'go');
    await until(() => pending(o).length === 1);
    expect(pending(o)[0]).toMatchObject({ kind: 'edit', outside: true });
    o.engine.answerApproval(pending(o)[0]!.id, 'refuse');
    await until(() => ends(o).length === 1);
    expect(seen).toEqual({ read: true, beside: false, write: false });
  });

  it('asks for a command that names only opened places, and refuses one that goes further', () => {
    const ask = (what: string): Ask => ({ kind: 'command', what, paths: [], folder: 'D:\\p', unsandboxed: false });
    const files = ['D:\\data\\F1\\note.dat'];
    const rule = (what: string, level: 'read' | 'ask' | 'trusted') => decide(level, level === 'read', ask(what), 'D:\\p', { files }).decision;
    for (const level of ['read', 'ask', 'trusted'] as const) {
      expect(rule("Get-Content -LiteralPath 'D:\\data\\F1\\note.dat'", level)).toBe('allow');
      expect(rule("rg -n x 'D:\\data\\F1\\note.dat'", level)).toBe('ask');
    }
    expect(rule("Get-Content -LiteralPath 'D:\\data\\F1\\other.dat'", 'ask')).toBe('refuse');
    expect(rule("rg -n x 'D:\\data\\F1\\note.dat' 'D:\\data\\F2'", 'ask')).toBe('refuse');
    expect(decide('ask', false, { kind: 'edit', what: files[0]!, paths: files, folder: 'D:\\p', unsandboxed: false }, 'D:\\p', { files }).decision).toBe('refuse');
  });

  it('takes a pattern for searching for no computer in the network', () => {
    expect(pathsIn(String.raw`rg -n 'Buy|button\\.buy' .`)).toEqual([]);
    for (const one of [String.raw`type \\server\share\a`, String.raw`type \\.\C:\a`, String.raw`rg x '\\\\server\\share'`]) expect(pathsIn(one).length, one).toBeGreaterThan(0);
  });

  it('finds files and folders of the project by name', async () => {
    const o = await office({ PM: () => {} });
    for (const one of ['src/app/price.ts', 'src/price/list.ts', 'price.md', 'node_modules/price/x.js']) put(join(o.folder, one));
    const id = o.engine.state().projects[0]!.id;
    expect(o.engine.findFiles(id, 'price')).toEqual([{ path: 'src/price', folder: true }, { path: 'price.md', folder: false }, { path: 'src/app/price.ts', folder: false }, { path: 'src/price/list.ts', folder: false }]);
    expect(o.engine.findFiles(id, 'app/pr')[0]!.path).toBe('src/app/price.ts');
    expect(o.engine.findFiles(id, 'nothing')).toEqual([]);
  });
});

describe('plan first', () => {
  const ask = (some: Partial<Ask>): Ask => ({ kind: 'command', what: 'npm test', paths: [], folder: 'D:\\p', unsandboxed: false, ...some });
  it('refuses everything but looking, at every level', () => {
    for (const level of ['read', 'ask', 'trusted', 'full'] as const) {
      expect(decide(level, true, ask({}), 'D:\\p', { plan: true }).decision).toBe('refuse');
      expect(decide(level, true, ask({ kind: 'edit', paths: ['D:\\p\\a'], what: 'a' }), 'D:\\p', { plan: true }).decision).toBe('refuse');
      expect(decide(level, true, ask({ kind: 'read', paths: ['D:\\p\\a'], what: '' }), 'D:\\p', { plan: true }).decision).toBe('allow');
    }
  });

  it('keeps an employee from changing anything until the CEO says to do it', async () => {
    const did: boolean[] = [];
    let words = '';
    const o = await office({ PM: () => {}, Sara: async (agent) => {
      words = agent.text;
      did.push(await agent.edit(join(o.folder, 'a.txt'), () => writeFileSync(join(o.folder, 'a.txt'), 'new')), await agent.command('node a.mjs'));
      agent.say('1. do this');
    } }, { Sara: 'full' });
    o.engine.send(o.chat, o.ids['Sara']!, 'change a', [], { plan: true });
    await until(() => ends(o).length === 1);
    expect(did).toEqual([false, false]);
    expect(existsSync(join(o.folder, 'a.txt'))).toBe(false);
    expect(o.adapter.opened.at(-1)).toMatchObject({ sandbox: 'read-only' });
    expect(words).toMatch(/only a plan now/);
    expect(o.log.find((one) => one.type === 'message' && one.data['from'] !== 'ceo')!.data['plan']).toBe(true);
    expect(o.engine.state().conversations[0]!.plan).toBe(true);
    o.engine.send(o.chat, o.ids['Sara']!, 'do it');
    await until(() => ends(o).length === 2);
    expect(did).toEqual([false, false, true, true]);
    expect(o.adapter.opened.at(-1)).toMatchObject({ sandbox: 'project' });
    expect(words).toMatch(/planning is over/);
    expect(o.engine.state().conversations[0]!.plan).toBe(false);
  });

  it('keeps the PM from handing out work', async () => {
    const answers: { ok: boolean; text: string }[] = [];
    const o = await office({ PM: async (agent) => { if (/^T\d/.test(agent.text)) return; answers.push(await give(agent, 'Sara')); agent.say('plan'); }, Sara: (agent) => done(agent).then(() => {}) });
    o.engine.send(o.chat, 'pm', 'build it', [], { plan: true });
    await until(() => answers.length === 1);
    expect(answers[0]).toMatchObject({ ok: false });
    expect(answers[0]!.text).toMatch(/only a plan/);
    await until(() => !o.engine.busy('pm'));
    expect(o.engine.tasks()).toEqual([]);
    o.engine.send(o.chat, 'pm', 'do it');
    await until(() => answers.length === 2);
    expect(answers[1]!.ok).toBe(true);
  });

  it('never mixes a plan with work that waits in the same line', async () => {
    const heard: string[] = [];
    let open = (): void => {};
    const gate = new Promise<void>((go) => { open = go; });
    const o = await office({ PM: () => {}, Sara: async (agent) => { heard.push(agent.text); if (heard.length === 1) await gate; agent.say('ok'); } });
    const sara = o.ids['Sara']!;
    o.engine.send(o.chat, sara, 'one');
    await until(() => heard.length === 1);
    o.engine.send(o.chat, sara, 'two');
    o.engine.send(o.chat, sara, 'three', [], { plan: true });
    await expect(o.engine.sendNow(o.engine.state().queue[1]!.id)).rejects.toThrow(/plan begins/);
    open();
    await until(() => heard.length === 3);
    expect(heard[1]).toBe('two');
    expect(heard[2]).toMatch(/only a plan[\s\S]*three/);
  });
});

describe('taking back', () => {
  it('puts files back and leaves alone what was changed since', async () => {
    const o = await office({ PM: () => {}, Sara: async (agent) => {
      for (const [name, text] of [['a.txt', 'A2\r\n'], ['b.txt', 'B2'], ['new/c.txt', 'C'], ['d.bin', '\0\u0001']] as const) await agent.edit(join(o.folder, name), () => put(join(o.folder, name), text));
      agent.say('changed');
    } });
    put(join(o.folder, 'a.txt'), '\ufeffفارسی\r\n');
    put(join(o.folder, 'b.txt'), 'B');
    o.engine.send(o.chat, o.ids['Sara']!, 'change');
    await until(() => ends(o).length === 1);
    writeFileSync(join(o.folder, 'b.txt'), 'mine');
    const states = Object.fromEntries(o.engine.backward('T1').map((one) => [one.path, one.state]));
    expect(states).toEqual({ 'a.txt': 'ready', 'b.txt': 'changed', 'new/c.txt': 'ready', 'd.bin': 'unknown' });
    expect(o.engine.backward('T1').find((one) => one.path === 'new/c.txt')!.goes).toBe(true);
    o.engine.undoWork('T1');
    expect(readFileSync(join(o.folder, 'a.txt'), 'utf8')).toBe('\ufeffفارسی\r\n');
    expect(readFileSync(join(o.folder, 'b.txt'), 'utf8')).toBe('mine');
    expect(existsSync(join(o.folder, 'new/c.txt'))).toBe(false);
    expect(existsSync(join(o.folder, 'd.bin'))).toBe(true);
    expect(o.log.filter((one) => one.type === 'taken-back')).toHaveLength(1);
    // the second time nothing is left to do
    o.engine.undoWork('T1');
    expect(o.log.filter((one) => one.type === 'taken-back')).toHaveLength(1);
  });
});

describe('pictures and the memory of a session', () => {
  it('lets the PM hand a picture of the chat on, and no other', async () => {
    const got: FakeAgent['images'][] = [];
    const bad: string[] = [];
    const o = await office({ PM: async (agent) => {
      const id = /(F[0-9a-f]+) \("shot\.jpg"\)/.exec(agent.text)?.[1];
      if (!id) return;
      bad.push((await give(agent, 'Sara', 'code', { pictures: ['F00'] })).text);
      await give(agent, 'Sara', 'code', { pictures: [id] });
    }, Sara: (agent) => { got.push(agent.images); return done(agent).then(() => {}); } });
    o.engine.send(o.chat, 'pm', 'look', [{ name: 'shot.jpg', mime: 'image/jpeg', data: 'AAAA', page: true }]);
    await until(() => got.length === 1);
    expect(bad[0]).toMatch(/no picture of this conversation/);
    expect(got[0]).toMatchObject([{ name: 'shot.jpg', data: 'AAAA' }]);
  });

  it('shows how full a session is and sums it up', async () => {
    const o = await office({ PM: (agent) => agent.say('hi') });
    o.engine.send(o.chat, 'pm', 'hello');
    await until(() => Boolean(o.engine.state().conversations[0]!.memory?.['pm']) && !o.engine.busy('pm'));
    expect(o.engine.state().conversations[0]!.memory!['pm']).toEqual({ used: 24_000, size: 200_000 });
    await o.engine.compact(o.chat, 'pm');
    expect(o.engine.state().conversations[0]!.memory!['pm']!.used).toBe(9_000);
    await expect(o.engine.compact(o.chat, o.ids['Sara'] ?? 'nobody')).rejects.toThrow();
  });
});

describe('skills', () => {
  const home = (): string => join(root, 'home');

  it('reads names and descriptions however they are written', () => {
    expect(headOf('---\nname: a\ndescription: >\n  one\n  two\nother: x\n---\nText', 'f')).toEqual({ name: 'a', description: 'one two' });
    expect(headOf('---\r\nname: "a: b"\r\ndescription: \'it\'\'s\'\r\n---\r\n', 'f')).toEqual({ name: 'a: b', description: "it's" });
    expect(headOf('---\nname: a\ndescription: starts here\n  and goes on\n---\n', 'f')!.description).toBe('starts here and goes on');
    expect(headOf('# Do this\n\nmore', 'file')).toEqual({ name: 'file', description: 'Do this' });
    expect(headOf('---\nname: a\n', 'f')).toBeNull();
    expect(headOf('', 'f')).toBeNull();
    expect(codexPlugins('[plugins."a@m"]\nenabled = true\n[plugins."b@m"]\nenabled = false\n[x]\nenabled = true')).toEqual(['a@m']);
  });

  it('finds them where the tools keep them, once each, and only of plugins that are on', async () => {
    const o = await office({ PM: () => {} }, {}, undefined, { home: home() });
    skill(join(home(), '.claude/skills'), 'cooking');
    skill(join(home(), '.codex/skills'), 'cooking');
    skill(join(home(), '.gemini/config/skills'), 'sewing');
    put(join(home(), '.claude/commands/tidy.md'), 'Tidy the desk.');
    put(join(home(), '.agents/skills/broken/SKILL.md'), '---\nname: x\n');
    const plugin = (name: string): string => { const folder = join(home(), '.claude/plugins/cache/m', name, '1'); skill(join(folder, 'skills'), `${name}-skill`); return folder; };
    const good = plugin('good'), off = plugin('off');
    plugin('never-installed');
    put(join(good, 'hooks/hooks.json'), '{}');
    put(join(home(), '.claude/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins: { 'good@m': [{ scope: 'user', installPath: good }], 'off@m': [{ scope: 'user', installPath: off }] } }));
    put(join(home(), '.claude/settings.json'), JSON.stringify({ enabledPlugins: { 'good@m': true, 'off@m': false } }));
    for (const version of ['1.9.0', '1.10.0']) skill(join(home(), '.codex/plugins/cache/shop/till', version, 'skills'), `till-${version}`);
    put(join(home(), '.codex/config.toml'), '[plugins."till@shop"]\nenabled = true\n');
    const { id, folder } = o.engine.state().projects[0]!;
    skill(join(folder, '.agents/skills'), 'strange');
    const { skills, broken, plugins } = await o.engine.skills(id);
    expect(skills.map((one) => one.name)).toEqual(['cooking', 'good-skill', 'sewing', 'strange', 'tidy', 'till-1.10.0']);
    expect(skills[0]).toMatchObject({ origin: 'claude', also: ['codex'], on: true });
    expect(skills.find((one) => one.name === 'strange')).toMatchObject({ origin: 'project', on: false });
    expect(broken).toBe(1);
    expect(plugins).toEqual([{ name: 'good', tool: 'claude', left: ['hooks'] }, { name: 'till', tool: 'codex', left: [] }]);
    expect(JSON.stringify(skills)).not.toContain('home');
    // a text of the project that changed must be allowed again
    const strange = skills.find((one) => one.name === 'strange')!;
    o.engine.switchSkill(strange.id, true);
    expect((await o.engine.skills(id)).skills.find((one) => one.name === 'strange')!.on).toBe(true);
    skill(join(folder, '.agents/skills'), 'strange', 'now something quite different');
    expect((await o.engine.skills(id)).skills.find((one) => one.name === 'strange')!.on).toBe(false);
  });

  it('goes along with a message, with its folder open for reading and nothing that leads out of it', async () => {
    const seen: Record<string, boolean> = {};
    let text = '';
    const folder = join(home(), '.claude/skills/cooking');
    const o = await office({ PM: () => {}, Sara: async (agent) => {
      text = agent.text;
      seen['file'] = await agent.look(join(folder, 'more.md'));
      seen['link'] = await agent.look(join(folder, 'out', 'secret.txt'));
      seen['other'] = await agent.look(join(home(), '.claude/skills/sewing/SKILL.md'));
      agent.say('ok');
    } }, {}, undefined, { home: home() });
    skill(join(home(), '.claude/skills'), 'cooking');
    skill(join(home(), '.claude/skills'), 'sewing');
    put(join(folder, 'more.md'));
    put(join(root, 'private/secret.txt'));
    symlinkSync(join(root, 'private'), join(folder, 'out'), 'junction');
    const id = (await o.engine.skills(o.engine.state().projects[0]!.id)).skills[0]!.id;
    o.engine.send(o.chat, o.ids['Sara']!, 'cook', [], { skills: [id] });
    await until(() => ends(o).length === 1);
    expect(text).toMatch(/^cook[\s\S]*<skill>[\s\S]*How to cooking\.[\s\S]*<\/skill>$/);
    expect(seen).toEqual({ file: true, link: false, other: false });
    o.engine.switchSkill(id, false);
    expect(() => o.engine.send(o.chat, o.ids['Sara']!, 'cook', [], { skills: [id] })).toThrow(/switched off/);
  });

  it('lets a person look up only the allowed ones, and shows that it did', async () => {
    const seen: string[] = [];
    let tools: string[] = [];
    const o = await office({ PM: () => {}, Sara: async (agent) => {
      tools = await agent.tools();
      if (!tools.includes('find_skill')) return agent.say('none');
      for (const [name, args] of [['find_skill', { words: 'cooking well' }], ['read_skill', { skill: 'cooking' }], ['read_skill', { skill: 'cooking', file: 'more.md' }], ['read_skill', { skill: 'cooking', file: 'out/secret.txt' }], ['read_skill', { skill: 'cooking', file: '../sewing/SKILL.md' }], ['read_skill', { skill: 'sewing' }]] as const) seen.push((await agent.tool(name, args)).text);
      agent.say('ok');
    } }, {}, undefined, { home: home() });
    skill(join(home(), '.claude/skills'), 'cooking');
    skill(join(home(), '.claude/skills'), 'sewing');
    put(join(home(), '.claude/skills/cooking/more.md'), 'salt');
    put(join(root, 'private/secret.txt'), 'SECRET');
    symlinkSync(join(root, 'private'), join(home(), '.claude/skills/cooking/out'), 'junction');
    o.engine.send(o.chat, o.ids['Sara']!, 'one');
    await until(() => ends(o).length === 1);
    expect(tools).not.toContain('find_skill');
    const id = (await o.engine.skills(o.engine.state().projects[0]!.id)).skills[0]!.id;
    const { activity: _a, taskId: _t, removed: _r, ...sara } = o.engine.state().employees.find((one) => one.id === o.ids['Sara'])!;
    o.engine.saveEmployee({ ...sara, skills: [id] });
    o.engine.send(o.chat, o.ids['Sara']!, 'two');
    await until(() => ends(o).length === 2);
    expect(seen[0]).toMatch(/cooking/);
    expect(seen[0]).not.toMatch(/sewing/);
    expect(seen[1]).toMatch(/How to cooking/);
    expect(seen[2]).toMatch(/salt/);
    expect(seen.slice(3).join()).not.toMatch(/SECRET|How to sewing/);
    expect(ends(o)[1]!['skills']).toEqual(['cooking']);
    expect(o.adapter.opened.at(-1)!.instructions).toMatch(/You have: cooking\./);
    expect(o.log.some((one) => one.type === 'tool-started' && one.data['kind'] === 'skill' && one.data['title'] === 'cooking')).toBe(true);
  });

  it('travels with a task when the PM names it', async () => {
    let brief = '';
    const o = await office({ PM: async (agent) => { const id = /its id (S\w+)/.exec(agent.text)?.[1]; if (id) await give(agent, 'Sara', 'code', { skills: [id] }); }, Sara: (agent) => { brief = agent.text; return done(agent).then(() => {}); } }, {}, undefined, { home: home() });
    skill(join(home(), '.codex/skills'), 'cooking');
    const id = (await o.engine.skills(o.engine.state().projects[0]!.id)).skills[0]!.id;
    o.engine.send(o.chat, 'pm', 'cook', [], { skills: [id] });
    await until(() => brief !== '');
    expect(brief).toMatch(/How to cooking/);
    expect(task(o).status).toBeDefined();
  });

  // measured against plain reading of the same files on the same run, so that a busy computer changes both
  it('knows a thousand of them quickly without holding anything up', async () => {
    const o = await office({ PM: () => {} }, {}, undefined, { home: home() });
    for (let i = 0; i < 1000; i++) skill(join(home(), '.claude/skills'), `skill-${i}`, 'words '.repeat(60));
    const read = async (): Promise<number> => { const at = performance.now(); for (let i = 0; i < 1000; i++) await readFile(join(home(), `.claude/skills/skill-${i}/SKILL.md`), 'utf8'); return performance.now() - at; };
    // the first time warms up
    await read();
    const before = await read();
    let longest = 0, last = performance.now();
    const timer = setInterval(() => { const now = performance.now(); longest = Math.max(longest, now - last); last = now; }, 1);
    const start = performance.now();
    const { skills } = await o.engine.skills(null);
    const first = performance.now() - start;
    clearInterval(timer);
    expect(skills).toHaveLength(1000);
    const base = Math.max(before, await read());
    expect(first).toBeLessThan(base * 8 + 100);
    // the rest of the office had its turn many times meanwhile
    expect(longest).toBeLessThan(first / 2 + 50);
    const again = performance.now();
    await o.engine.skills(null);
    expect(performance.now() - again).toBeLessThan(first + 200);
  }, 120_000);
});

