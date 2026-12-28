// Several writers at once through the whole engine, with real Git projects and scripted people.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { lineOf } from '../src/shared/flow';
import type { FakeAgent } from '../src/engine/adapters/fake';
import { done, give, office, pending, quiet, root, simplePm, task, until, type Office, type Role, who } from './office';

const LINES = Array.from({ length: 12 }, (_, i) => `line ${i + 1}`);
const text = (change: Record<number, string> = {}): string => `${LINES.map((line, i) => change[i + 1] ?? line).join('\n')}\n`;
const git = (o: Office, ...args: string[]): string => execFileSync('git', ['-c', 'user.name=u', '-c', 'user.email=u@example.com', ...args], { cwd: o.folder, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const put = (at: string, path: string, content: string): void => { mkdirSync(dirname(join(at, path)), { recursive: true }); writeFileSync(join(at, path), content); };
const read = (o: Office, path: string): string => readFileSync(join(o.folder, path), 'utf8');
const copies = (o: Office): string[] => { const at = join(root, 'places', o.engine.state().projects[0]!.id); return existsSync(at) ? readdirSync(at).filter((one) => /^T/.test(one)) : []; };
const states = (o: Office, id = 'T1'): string[] => o.log.filter((event) => event.type === 'apart' && event.taskId === id).map((event) => String(event.data['state']));
/** The first test starts 96 Git programs one after the other: about 8 s alone and three times that beside all other files. */
const LONG = 120_000;

/** Where a person works, as their tool was told. */
const at = (o: Office, name: string): string => o.adapter.opened.findLast((one) => one.instructions.includes(`You are ${name},`))!.folder;

async function team(roles: Record<string, Role>, repo = true): Promise<Office> {
  const o = await office(roles);
  o.engine.setRoutes(o.home, Object.values(o.ids).map((to) => lineOf({ from: 'pm', to, together: true })));
  if (repo) git(o, 'init', '-q');
  put(o.folder, 'one.txt', text());
  return o;
}
const both: Role = async (agent) => { await give(agent, 'Sara'); await give(agent, 'Omid'); };
const writes = (o: () => Office, name: string, path: string, content: (agent: FakeAgent) => string, wait: () => Promise<void> = async () => {}): Role => async (agent) => {
  const file = join(at(o(), name), path);
  await wait();
  await agent.edit(file, () => put(dirname(file), path.split('/').at(-1)!, content(agent)));
  await done(agent, { changes: [path] });
};

describe('several writers', () => {
  it('work at the same time in own copies; both changes of one file reach the project before the PM hears of them', async () => {
    let o!: Office;
    let now = 0, most = 0;
    const meet = async (): Promise<void> => { now++; most = Math.max(most, now); await until(() => most === 2, LONG); };
    let heard = '';
    o = await team({
      PM: simplePm(both),
      Sara: writes(() => o, 'Sara', 'one.txt', () => text({ 2: 'Sara' }), meet),
      Omid: writes(() => o, 'Omid', 'one.txt', () => text({ 11: 'Omid' }), meet),
    });
    const pm = o.roles['PM']!;
    o.roles['PM'] = async (agent) => { if (agent.history.length > 1) heard = `${read(o, 'one.txt')}|${agent.text}`; await pm(agent); };
    git(o, 'add', '-A');
    const before = [git(o, 'ls-files', '-s'), git(o, 'for-each-ref')];
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o, 'T2')?.status === 'accepted' && task(o).status === 'accepted', LONG);
    expect(most).toBe(2);
    expect(read(o, 'one.txt')).toBe(text({ 2: 'Sara', 11: 'Omid' }));
    expect(heard.split('|')[0]).toBe(text({ 2: 'Sara', 11: 'Omid' }));
    expect(heard).toMatch(/now joined into the project folder \(1 files\)/);
    expect([git(o, 'ls-files', '-s'), git(o, 'for-each-ref')]).toEqual(before);
    expect(states(o)).toEqual(['separate', 'joining', 'joined']);
    expect(task(o).evidence).toMatchObject({ files: [{ path: 'one.txt', change: 'changed' }], shared: false });
    expect(task(o).apart).toEqual({ state: 'joined', files: 1 });
    await until(() => copies(o).length === 0, LONG);
  }, LONG);

  it('get both sides after a clash, and must take out the marks', async () => {
    let o!: Office;
    let refused = '';
    let second = '';
    o = await team({
      PM: simplePm(both),
      Sara: writes(() => o, 'Sara', 'one.txt', () => text({ 5: 'Sara' })),
      Omid: async (agent) => {
        const file = join(at(o, 'Omid'), 'one.txt');
        if (agent.history.length === 1) {
          await agent.edit(file, () => writeFileSync(file, text({ 5: 'Omid' })));
          await until(() => states(o).includes('joined'), LONG);
          return void (await done(agent));
        }
        second = `${agent.text}|${readFileSync(file, 'utf8')}`;
        refused = (await done(agent)).text;
        await agent.edit(file, () => writeFileSync(file, text({ 5: 'Sara and Omid' })));
        await done(agent);
      },
    });
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o, 'T2')?.status === 'accepted', LONG);
    expect(second).toMatch(/clashed: one\.txt with Sara's work/);
    expect(second).toMatch(/changed by Sara's work:[\s\S]*\+Sara[\s\S]*changed in this task:[\s\S]*\+Omid/);
    expect(second.split('|')[1]).toMatch(/<{7}[^\n]*\nSara\n={7}\nOmid\n>{7}/);
    expect(refused).toMatch(/one\.txt still has the marks/);
    expect(read(o, 'one.txt')).toBe(text({ 5: 'Sara and Omid' }));
    expect(states(o, 'T2')).toEqual(['separate', 'joining', 'clash', 'joining', 'joined']);
    expect(task(o, 'T2')).toMatchObject({ returns: 1, apart: { state: 'joined', clashes: [{ path: 'one.txt', with: o.ids['Sara'] }] } });
  }, LONG);

  it('start the join again when the user changes a file in the middle of it', async () => {
    let o!: Office;
    o = await team({ PM: simplePm(async (agent) => { await give(agent, 'Sara'); }), Sara: writes(() => o, 'Sara', 'one.txt', () => text({ 2: 'Sara' })) });
    const { places } = o.engine as unknown as { places: import('../src/engine/places').Places };
    const write = places.write.bind(places);
    let tries = 0;
    places.write = async (...args) => {
      if (tries++ === 0) put(o.folder, 'one.txt', text({ 11: 'typed' }));
      return write(...args);
    };
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o)?.apart?.state === 'joined', LONG);
    expect(tries).toBe(2);
    expect(read(o, 'one.txt')).toBe(text({ 2: 'Sara', 11: 'typed' }));
  }, LONG);

  it('leave the decision to the CEO after too many clashes, and can go on or be thrown away', async () => {
    let o!: Office;
    let round = 0;
    o = await team({
      PM: simplePm(async (agent) => { await give(agent, 'Sara'); }),
      Sara: async (agent) => {
        const file = join(at(o, 'Sara'), 'one.txt');
        await agent.edit(file, () => writeFileSync(file, text({ 5: `Sara ${++round}` })));
        put(o.folder, 'one.txt', text({ 5: `the user ${round}` }));
        await done(agent);
      },
    });
    o.engine.setSettings({ retryLimit: 1 });
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o)?.status === 'failed', LONG);
    expect(task(o)).toMatchObject({ cause: { code: 'clash' }, returns: 1, apart: { state: 'kept', clashes: [{ path: 'one.txt', with: null }, { path: 'one.txt', with: null }] } });
    expect(o.log.some((event) => event.type === 'needs-ceo' && event.data['why'] === 'clash')).toBe(true);
    expect(read(o, 'one.txt')).toBe(text({ 5: 'the user 2' }));
    await quiet(o);
    expect(() => o.engine.removeProject(o.engine.state().projects[0]!.id)).toThrow(/not joined/);
    await o.engine.dropWork('T1');
    expect(task(o).apart?.state).toBe('lost');
    expect(copies(o)).toEqual([]);
    expect(read(o, 'one.txt')).toBe(text({ 5: 'the user 2' }));
  }, LONG);

  it('do the whole chain in one copy; the reviewer sees the work before the project has it', async () => {
    let o!: Office;
    let seen = '';
    let folder = '';
    o = await team({
      PM: simplePm(async (agent) => { await give(agent, 'Sara'); }),
      Sara: writes(() => o, 'Sara', 'one.txt', (agent) => text({ 3: `try ${agent.history.length}` })),
      Omid: async (agent) => {
        folder = at(o, 'Omid');
        seen += `${readFileSync(join(folder, 'one.txt'), 'utf8').split('\n')[2]}, project: ${read(o, 'one.txt').split('\n')[2]}; `;
        await done(agent, agent.history.length === 1 && !seen.includes('try 2') ? { verdict: 'fail', problems: ['again'] } : {});
      },
    });
    o.engine.setRoutes(o.home, [lineOf({ from: 'pm', to: o.ids['Sara']!, together: true }), lineOf({ from: o.ids['Sara']!, to: o.ids['Omid']!, kind: 'pass' }), lineOf({ from: o.ids['Omid']!, to: o.ids['Sara']!, kind: 'pass', when: 'failure' })]);
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o)?.apart?.state === 'joined', LONG);
    expect(seen).toBe('try 1, project: line 3; try 2, project: line 3; ');
    expect(folder).toContain('places');
    expect(read(o, 'one.txt')).toBe(text({ 3: 'try 2' }));
  }, LONG);

  it('show paths of the project, never of the copy', async () => {
    let o!: Office;
    o = await team({
      PM: simplePm(async (agent) => { await give(agent, 'Sara'); }),
      Sara: async (agent) => {
        const folder = at(o, 'Sara');
        await agent.edit(join(folder, 'one.txt'), () => writeFileSync(join(folder, 'one.txt'), 'x\n'));
        await agent.command(`node "${join(folder, 'check.mjs')}" ${folder.replaceAll('\\', '/')}`);
        await done(agent, { summary: `Changed ${join(folder, 'one.txt')} in ${folder}.`, changes: [join(folder, 'one.txt')], checks: [{ command: `node ${join(folder, 'check.mjs')} ${folder}`, result: 'ok' }] });
      },
    });
    o.engine.sendToPm(o.chat, 'go');
    await until(() => pending(o).length === 1, LONG);
    expect(pending(o)[0]!.what).toBe(`node "check.mjs" ${o.folder}`);
    o.engine.answerApproval(pending(o)[0]!.id, 'once');
    await until(() => task(o)?.apart?.state === 'joined', LONG);
    const all = JSON.stringify([o.engine.state(), o.engine.tasks(), o.engine.events({ taskId: 'T1', limit: 2000 })]);
    expect(all).not.toMatch(/places[\\/]+[^"]*T1/);
    expect(task(o).report).toMatchObject({ summary: `Changed one.txt in ${o.folder}.`, changes: ['one.txt'] });
    expect(task(o).evidence?.warnings ?? []).toEqual([]);
  }, LONG);

  it('take turns in the project itself without Git, and say why', async () => {
    let o!: Office;
    let now = 0, most = 0;
    const slow = async (): Promise<void> => { now++; most = Math.max(most, now); await new Promise((next) => setTimeout(next, 60)); now--; };
    o = await team({ PM: simplePm(both), Sara: writes(() => o, 'Sara', 'a.txt', () => 'a', slow), Omid: writes(() => o, 'Omid', 'b.txt', () => 'b', slow) }, false);
    // the test's folder is itself inside a repository; an empty .git that is no repository hides it
    writeFileSync(join(o.folder, '.git'), 'gitdir: nowhere\n');
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o)?.status === 'accepted' && task(o, 'T2')?.status === 'accepted', LONG);
    expect(most).toBe(1);
    expect([read(o, 'a.txt'), read(o, 'b.txt')]).toEqual(['a', 'b']);
    expect(task(o).apart).toEqual({ state: 'alone', why: 'no-repo' });
    expect(await o.engine.apart(o.engine.state().projects[0]!.id)).toBe('no-repo');
  }, LONG);

  it('never beside a writer in the project itself', async () => {
    let o!: Office;
    let inside = '';
    const seen: string[] = [];
    const slow = (name: string) => async (): Promise<void> => { seen.push(`${name}${inside && `+${inside}`}`); inside = name; await new Promise((next) => setTimeout(next, 80)); inside = ''; };
    o = await team({ PM: simplePm(both), Sara: writes(() => o, 'Sara', 'a.txt', () => 'a', slow('Sara')), Omid: writes(() => o, 'Omid', 'b.txt', () => 'b', slow('Omid')) });
    o.engine.setRoutes(o.home, [lineOf({ from: 'pm', to: o.ids['Sara']!, together: true }), lineOf({ from: 'pm', to: o.ids['Omid']! })]);
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o)?.status === 'accepted' && task(o, 'T2')?.status === 'accepted', LONG);
    expect(seen.sort()).toEqual(['Omid', 'Sara']);
    expect([task(o).apart?.state, task(o, 'T2').apart]).toEqual(['joined', undefined]);
  }, LONG);
});

describe('after a stop or a crash', () => {
  it('stopped work stays in its copy and goes on there', async () => {
    let o!: Office;
    o = await team({
      PM: simplePm(async (agent) => { await give(agent, 'Sara'); }),
      Sara: async (agent) => {
        const folder = at(o, 'Sara');
        if (!existsSync(join(folder, 'half.txt'))) {
          await agent.edit(join(folder, 'half.txt'), () => writeFileSync(join(folder, 'half.txt'), 'half'));
          return agent.stopped;
        }
        writeFileSync(join(folder, 'half.txt'), 'whole');
        await done(agent);
      },
    });
    o.engine.sendToPm(o.chat, 'go');
    await until(() => copies(o).length === 1 && existsSync(join(root, 'places', o.engine.state().projects[0]!.id, 'T1', 'half.txt')), LONG);
    o.engine.stopEmployee(who(o, o.ids['Sara']!));
    await until(() => task(o).status === 'stopped', LONG);
    expect(task(o).apart?.state).toBe('kept');
    expect(existsSync(join(o.folder, 'half.txt'))).toBe(false);
    // also over a restart
    await o.engine.close();
    const again = await office(o.roles, {}, o);
    o = again;
    await until(() => copies(o).length === 1, LONG);
    expect(task(o).apart?.state).toBe('kept');
    o.engine.continueTask('T1');
    await until(() => task(o).apart?.state === 'joined', LONG);
    expect(read(o, 'half.txt')).toBe('whole');
  }, LONG);

  it.each([['before', 0], ['during', 1], ['after', 2]])('a join that was cut off %s writing is finished at the next start, and what nobody owns is removed', async (_when, written) => {
    let o!: Office;
    o = await team({
      PM: simplePm(async (agent) => { await give(agent, 'Sara'); }),
      Sara: async (agent) => {
        const folder = at(o, 'Sara');
        await agent.edit(join(folder, 'one.txt'), () => writeFileSync(join(folder, 'one.txt'), text({ 2: 'Sara' })));
        writeFileSync(join(folder, 'two.txt'), 'new\n');
        return agent.stopped;
      },
    });
    o.engine.sendToPm(o.chat, 'go');
    await until(() => copies(o).length === 1 && existsSync(join(root, 'places', o.engine.state().projects[0]!.id, 'T1', 'two.txt')), LONG);
    const project = o.engine.state().projects[0]!.id;
    await o.engine.close();
    // as a crash in the middle of writing leaves it: reported, both files planned, one written
    const { Places } = await import('../src/engine/places');
    const places = new Places(join(root, 'places'));
    const now = await places.snapshot(project, o.folder);
    const work = await places.snapshotOf(project, 'T1', o.folder);
    const steps = await places.steps(project, now, work);
    expect(steps.map((one) => one.path)).toEqual(['one.txt', 'two.txt']);
    if (written > 0) put(o.folder, 'one.txt', text({ 2: 'Sara' }));
    if (written > 1) put(o.folder, 'two.txt', 'new\n');
    const db = new DatabaseSync(o.file);
    const change = (table: string, id: string, more: object): void => {
      const old = JSON.parse((db.prepare(`SELECT data FROM ${table} WHERE id = ?`).get(id) as { data: string }).data) as object;
      db.prepare(`UPDATE ${table} SET data = ? WHERE id = ?`).run(JSON.stringify({ ...old, ...more }), id);
    };
    change('tasks', 'T1', { status: 'reported', cause: null, reason: null, delivered: false, report: { status: 'done', verdict: null, summary: 's', changes: [], checks: [], problems: [], next: '' } });
    change('places', 'T1', { state: 'joining', writing: written ? { into: 'project', steps, base: now } : null });
    db.close();
    await places.create(project, 'T77', o.folder, now);
    const turns = o.adapter.opened.length;
    o = await office(o.roles, {}, o);
    await until(() => task(o).apart?.state === 'joined', LONG);
    await until(() => copies(o).length === 0, LONG);
    expect([read(o, 'one.txt'), read(o, 'two.txt')]).toEqual([text({ 2: 'Sara' }), 'new\n']);
    // nobody starts to work by itself; the PM hears of it with the next message
    await until(() => (o.engine as unknown as { chores: Set<unknown> }).chores.size === 0, LONG);
    expect(o.adapter.opened.length).toBe(turns);
    let heard = '';
    o.roles['PM'] = (agent) => { heard += agent.text; };
    o.engine.sendToPm(o.chat, 'hello');
    await until(() => heard !== '', LONG);
    expect(heard).toMatch(/came to its end[\s\S]*T1[\s\S]*now joined/);
  }, LONG);
});

it('cleans up nothing of the project when a copy has a link to its packages', async () => {
  let o!: Office;
  o = await team({
    PM: simplePm(async (agent) => { await give(agent, 'Sara'); }),
    Sara: async (agent) => {
      const folder = at(o, 'Sara');
      execFileSync('cmd', ['/c', 'mklink', '/J', join(folder, 'node_modules'), join(o.folder, 'node_modules')], { stdio: 'ignore' });
      await agent.edit(join(folder, 'one.txt'), () => writeFileSync(join(folder, 'one.txt'), 'x\n'));
      await done(agent);
    },
  });
  put(o.folder, '.gitignore', 'node_modules/\n');
  put(o.folder, 'node_modules/tool/index.js', 'stay');
  o.engine.sendToPm(o.chat, 'go');
  await until(() => task(o)?.apart?.state === 'joined' && copies(o).length === 0, LONG);
  expect(read(o, 'node_modules/tool/index.js')).toBe('stay');
  expect(read(o, 'one.txt')).toBe('x\n');
  rmSync(join(o.folder, 'node_modules'), { recursive: true });
}, LONG);
