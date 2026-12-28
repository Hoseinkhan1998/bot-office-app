// The branch of a project: read from its file, changed only when nobody works there, and never with a loss. All in throwaway repositories.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Branches, commitOf, headOf, refusal, repoOf } from '../src/engine/branch';
import { Problem } from '../src/shared/problem';
import { office, pending, root, until, type Office, who } from './office';

const git = (cwd: string, ...args: string[]): string => execFileSync('git', ['-c', 'user.name=u', '-c', 'user.email=u@localhost', '-c', 'core.autocrlf=false', '-c', 'init.defaultBranch=main', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const put = (folder: string, files: Record<string, string>): void => { for (const [name, text] of Object.entries(files)) { mkdirSync(join(folder, name, '..'), { recursive: true }); writeFileSync(join(folder, name), text); } };
const commit = (folder: string, files: Record<string, string>, words = 'x'): void => { put(folder, files); git(folder, 'add', '-A'); git(folder, 'commit', '-qm', words); };
/** `main` with a.txt, and `other` with another a.txt and b.txt. */
const repo = (folder: string): string => {
  mkdirSync(folder, { recursive: true });
  git(folder, 'init', '-q', '-b', 'main');
  commit(folder, { 'a.txt': 'main\n', 'same.txt': 'same\n' });
  git(folder, 'switch', '-qc', 'other');
  commit(folder, { 'a.txt': 'other\n', 'b.txt': 'only there\n' });
  git(folder, 'switch', '-q', 'main');
  return folder;
};
const code = async (work: Promise<unknown>): Promise<Problem> => work.then(() => { throw new Error('It was not refused.'); }, (error: Problem) => { if (!(error instanceof Problem)) throw error; return error; });
const text = (folder: string, name: string): string => readFileSync(join(folder, name), 'utf8').replaceAll('\r\n', '\n');
const on = (folder: string): string => git(folder, 'branch', '--show-current');

describe('reading', () => {
  it('finds the branch from the root, from below it, detached, unborn and in a second working folder', async () => {
    const at = repo(join(root, 'project'));
    mkdirSync(join(at, 'deep', 'er'), { recursive: true });
    const branches = new Branches();
    expect(await branches.look(at)).toMatchObject({ name: 'main', detached: false });
    expect(await branches.look(join(at, 'deep', 'er'))).toMatchObject({ name: 'main' });
    git(at, 'worktree', 'add', '-q', join(root, 'second'), 'other');
    expect(await branches.look(join(root, 'second'))).toMatchObject({ name: 'other' });
    expect(commitOf((await repoOf(join(root, 'second')))!, headOf((await repoOf(join(root, 'second')))!)!)).toBe(git(at, 'rev-parse', 'other'));
    git(at, 'switch', '-q', '--detach');
    const whole = git(at, 'rev-parse', 'HEAD');
    expect(await branches.look(at)).toMatchObject({ name: whole.slice(0, 7), detached: true, at: whole });
    git(at, 'pack-refs', '--all');
    git(at, 'switch', '-q', 'main');
    expect(commitOf((await repoOf(at))!, headOf((await repoOf(at))!)!)).toBe(whole);
    const empty = join(root, 'empty');
    mkdirSync(empty);
    git(empty, 'init', '-q', '-b', 'first');
    expect(await branches.look(empty)).toMatchObject({ name: 'first' });
    expect(await branches.list(empty)).toEqual({ local: [], remote: [], changed: 0 });
  });

  it('says nothing without a repository, or where the one around it ignores the folder', async () => {
    const branches = new Branches();
    // this folder lies in the office's own repository, which ignores it
    expect(await branches.look(join(root, 'project'))).toBeNull();
    const at = repo(join(root, 'around'));
    commit(at, { '.gitignore': 'hidden/\n' });
    mkdirSync(join(at, 'hidden'));
    mkdirSync(join(at, 'seen'));
    expect(await branches.look(join(at, 'hidden'))).toBeNull();
    expect(await branches.look(join(at, 'seen'))).toMatchObject({ name: 'main' });
  });

  it('lists local ones newest first, and those of the server that have no local one', async () => {
    const from = repo(join(root, 'server'));
    git(from, 'branch', 'team/شاخه');
    git(root, 'clone', '-q', from, 'mine');
    const at = join(root, 'mine');
    execFileSync('git', ['-c', 'user.name=u', '-c', 'user.email=u@localhost', 'commit', '-q', '--allow-empty', '-m', 'late'], { cwd: at, env: { ...process.env, GIT_COMMITTER_DATE: '2040-01-01T00:00:00Z' } });
    git(at, 'branch', 'old', 'origin/main');
    put(at, { 'new.txt': 'x', 'a.txt': 'changed\n' });
    const list = await new Branches().list(at);
    expect(list.local.map((one) => one.name)).toEqual(['main', 'old']);
    expect(list.remote.map((one) => `${one.from}:${one.name}`).toSorted()).toEqual(['origin:other', 'origin:team/شاخه']);
    expect(list.changed).toBe(2);
    await new Branches().switch(at, 'refs/remotes/origin/team/شاخه').catch(() => {});
    expect(on(at)).toBe('team/شاخه');
    expect(git(at, 'rev-parse', '--symbolic-full-name', '@{u}')).toBe('refs/remotes/origin/team/شاخه');
  });
});

describe('a slow place', () => {
  // the clock moves only by hand: on a busy computer real time would make the quick drive look slow too
  afterEach(() => { vi.useRealTimers(); });

  it('holds nobody up, is asked for one thing at a time and rarely, and tells the news when it is quick again', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    const pass = (ms: number): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);
    let slow = true, asked = 0, under = 0, most = 0;
    const waiting: (() => void)[] = [];
    const branches = new Branches({
      isFolder: async (path) => { if (path.startsWith('D:') || path.startsWith('C:')) return path.endsWith('.git') ? true : false; asked++; under++; most = Math.max(most, under); if (slow) await new Promise<void>((go) => waiting.push(go)); under--; return path.endsWith('.git') ? true : false; },
      text: async (path) => (path.endsWith('commondir') ? null : path.startsWith('Z:') ? 'ref: refs/heads/far' : 'ref: refs/heads/near'),
    });
    const [near, far, other] = ['C:\\near', 'Z:\\far', 'Z:\\other'];
    const first = Promise.all([branches.glance(near), branches.glance(far)]);
    // a second is the most that anybody waits for it
    await pass(1000);
    const all = await first;
    expect(all[0]).toMatchObject({ name: 'near' });
    expect(all[1]).toBeUndefined();
    const before = asked;
    for (let i = 0; i < 20; i++) expect(await Promise.all([branches.glance(near), branches.glance(far), branches.glance(other)])).toMatchObject([{ name: 'near' }, undefined, undefined]);
    // not one more question while the first is open, also not for a neighbour on the same drive
    expect([asked, most]).toEqual([before, 1]);
    slow = false;
    waiting.splice(0).forEach((go) => go());
    await pass(50);
    expect(under).toBe(0);
    // one slow answer may only be a busy computer, so it is asked again at once
    const once = asked;
    expect(await branches.glance(far)).toMatchObject({ name: 'far' });
    expect(asked).toBeGreaterThan(once);
    // two in a row are a slow drive, which is left alone for a while
    for (let i = 0; i < 2; i++) {
      slow = true;
      const late = branches.glance(far);
      await pass(1000);
      await late;
      // clearly longer than a glance, not just at its end
      await pass(200);
      slow = false;
      waiting.splice(0).forEach((go) => go());
      await pass(50);
      expect(under).toBe(0);
    }
    const twice = asked;
    expect(await branches.glance(far)).toMatchObject({ name: 'far' });
    expect(asked).toBe(twice);
    expect(branches.now(far)).toMatchObject({ name: 'far' });
  });

  it('a busy computer is not a slow drive', async () => {
    let asked = 0;
    const branches = new Branches({
      isFolder: async (path) => { asked++; await new Promise((next) => setTimeout(next, 1100)); return path.endsWith('.git'); },
      text: async (path) => (path.endsWith('commondir') ? null : 'ref: refs/heads/near'),
    });
    for (let i = 0; i < 40; i++) {
      const before = asked;
      if (await branches.glance('Z:\\far')) break;
      await new Promise((next) => setTimeout(next, 300));
      expect(asked + i).toBeGreaterThan(before);
    }
    await new Promise((next) => setTimeout(next, 2500));
    const before = asked;
    await branches.glance('Z:\\far');
    // it does not rest, however slow everything is
    expect(asked).toBeGreaterThan(before);
    expect(branches.now('Z:\\far')).toMatchObject({ name: 'near' });
  }, 60_000);

  it('sees a repository the moment it is made, also inside one that ignores the folder', async () => {
    const at = join(root, 'project'), branches = new Branches();
    expect(await branches.look(at)).toBeNull();
    repo(at);
    expect(await branches.look(at)).toMatchObject({ name: 'main' });
  });

  it('a late answer from before does not hide a newer one', async () => {
    let head = 'old', hold: (() => void) | null = null, first = true;
    const branches = new Branches({
      isFolder: async (path) => path.endsWith('.git'),
      text: async (path) => { if (path.endsWith('commondir')) return null; const was = head; if (first) { first = false; await new Promise<void>((go) => { hold = go; }); } return `ref: refs/heads/${was}`; },
    });
    const late = branches.look('C:\\one');
    await until(() => hold !== null);
    head = 'new';
    expect(await branches.look('C:\\one')).toMatchObject({ name: 'new' });
    hold!();
    expect(await late).toMatchObject({ name: 'new' });
  });
});

describe('switching', () => {
  let at = '';
  beforeEach(() => { at = repo(join(root, 'work')); });

  it('changes the files and takes along what does not clash', async () => {
    put(at, { 'same.txt': 'mine\n', 'fresh.txt': 'new\n' });
    await new Branches().switch(at, 'refs/heads/other');
    expect([on(at), text(at, 'a.txt'), text(at, 'same.txt'), text(at, 'fresh.txt')]).toEqual(['other', 'other\n', 'mine\n', 'new\n']);
  });

  it('refuses when something not committed would be lost, and names it', async () => {
    put(at, { 'a.txt': 'mine\n' });
    expect(await code(new Branches().switch(at, 'refs/heads/other'))).toMatchObject({ code: 'branch-changes', values: { files: 'a.txt', more: 0 } });
    expect([on(at), text(at, 'a.txt')]).toEqual(['main', 'mine\n']);
  });

  it('refuses to overwrite files Git does not know, also ignored ones', async () => {
    put(at, { 'b.txt': 'mine\n' });
    expect(await code(new Branches().switch(at, 'refs/heads/other'))).toMatchObject({ code: 'branch-untracked', values: { files: 'b.txt' } });
    put(at, { '.git/info/exclude': 'b.txt\n' });
    expect(await code(new Branches().switch(at, 'refs/heads/other'))).toMatchObject({ code: 'branch-untracked', values: { files: 'b.txt' } });
    expect([on(at), text(at, 'b.txt')]).toEqual(['main', 'mine\n']);
  });

  it('names a few files and counts the rest', async () => {
    git(at, 'switch', '-q', 'other');
    commit(at, Object.fromEntries([...Array(17).keys()].map((n) => [`f${n}.txt`, 'there\n'])));
    git(at, 'switch', '-q', 'main');
    put(at, Object.fromEntries([...Array(17).keys()].map((n) => [`f${n}.txt`, 'mine\n'])));
    const { values } = await code(new Branches().switch(at, 'refs/heads/other'));
    expect(String(values['files']).split('\n')).toHaveLength(5);
    expect(values['more']).toBe(12);
  });

  it('does not speak of a switch when only the list could not be read', async () => {
    const branches = new Branches();
    await branches.look(at);
    put(at, { '.git/config': '[core\n' });
    expect((await code(branches.list(at))).code).toBe('branch-unread');
  });

  it('refuses in the middle of a merge', async () => {
    commit(at, { 'a.txt': 'main again\n' });
    try { git(at, 'merge', 'other'); } catch { /* it clashes, as it should */ }
    expect((await code(new Branches().switch(at, 'refs/heads/other'))).code).toBe('branch-merging');
  });

  it('refuses a branch that another folder has open, and a repository that is locked', async () => {
    git(at, 'worktree', 'add', '-q', join(root, 'second'), 'other');
    const { code: why, values } = await code(new Branches().switch(at, 'refs/heads/other'));
    expect([why, resolve(String(values['files'])).toLowerCase()]).toEqual(['branch-elsewhere', join(root, 'second').toLowerCase()]);
    git(at, 'worktree', 'remove', join(root, 'second'));
    put(at, { '.git/index.lock': '' });
    expect((await code(new Branches().switch(at, 'refs/heads/other'))).code).toBe('branch-lock');
    expect(existsSync(join(at, '.git', 'index.lock'))).toBe(true);
  });

  it('starts no hook, no fsmonitor and nothing the repository names, and does not switch where a filter would start', async () => {
    const proof = join(root, 'ran.txt').replaceAll('\\', '/');
    put(at, { '.git/hooks/post-checkout': `#!/bin/sh\necho hook >> '${proof}'\n`, '.git/watch.sh': `#!/bin/sh\necho watch >> '${proof}'\n` });
    git(at, 'config', 'core.fsmonitor', `${at.replaceAll('\\', '/')}/.git/watch.sh`);
    await new Branches().switch(at, 'refs/heads/other');
    await new Branches().switch(at, 'refs/heads/main');
    expect(existsSync(proof)).toBe(false);
    git(at, 'config', 'filter.trap.smudge', `sh -c "echo filter >> '${proof}'; cat"`);
    git(at, 'config', 'filter.trap.clean', `sh -c "echo filter >> '${proof}'; cat"`);
    put(at, { '.git/info/attributes': '* filter=trap\n' });
    // what goes along is not even counted, as that would start it too
    expect((await new Branches().list(at)).changed).toBe(0);
    expect((await code(new Branches().switch(at, 'refs/heads/other'))).code).toBe('branch-program');
    expect([existsSync(proof), on(at)]).toEqual([false, 'main']);
  });

  it('does not switch where the settings lead to another folder', async () => {
    const victim = join(root, 'victim');
    put(victim, { 'a.txt': 'victim\n' });
    git(at, 'config', 'core.worktree', victim);
    expect((await code(new Branches().switch(at, 'refs/heads/other'))).code).toBe('branch-outside');
    expect(text(victim, 'a.txt')).toBe('victim\n');
  });

  it('lets a filter of the user work, as Git LFS needs it', async () => {
    const home = join(root, 'home');
    put(home, { '.gitconfig': '[filter "mine"]\n\tsmudge = sed s/other/SMUDGED/\n\tclean = sed s/SMUDGED/other/\n' });
    put(at, { '.git/info/attributes': 'a.txt filter=mine\n' });
    const old = { HOME: process.env['HOME'], USERPROFILE: process.env['USERPROFILE'], XDG_CONFIG_HOME: process.env['XDG_CONFIG_HOME'] };
    Object.assign(process.env, { HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: home });
    try { await new Branches().switch(at, 'refs/heads/other'); } finally { for (const [key, value] of Object.entries(old)) if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    expect(text(at, 'a.txt')).toBe('SMUDGED\n');
  });

  it('takes any name as a name', async () => {
    const long = `feature/${'x'.repeat(120)}`;
    const names = ['-dash', '--detach', 'a.txt', 'شاخهٔ-تازه', 'refs/heads/deep', 'tagged', long, '$(x);`y`&%PATH%'];
    git(at, 'tag', 'tagged');
    for (const name of names) git(at, 'update-ref', `refs/heads/${name}`, 'other');
    const branches = new Branches();
    for (const name of names) {
      await branches.switch(at, `refs/heads/${name}`);
      expect(headOf((await repoOf(at))!)!.name).toBe(name);
      await branches.switch(at, 'refs/heads/main');
    }
    git(at, 'update-ref', 'refs/heads/-', 'other');
    expect((await code(branches.switch(at, 'refs/heads/-'))).code).toBe('branch-name');
    for (const wrong of ['refs/heads/none', 'main', '--force', 'refs/tags/tagged']) expect((await code(branches.switch(at, wrong))).code).toBe('branch-gone');
    expect(on(at)).toBe('main');
  });

  it('switches the whole repository from a folder below its root', async () => {
    mkdirSync(join(at, 'below'));
    await new Branches().switch(join(at, 'below'), 'refs/heads/other');
    expect(text(at, 'a.txt')).toBe('other\n');
  });

  it('sorts the words of Git', () => {
    expect(refusal("fatal: detected dubious ownership in repository at 'X'").code).toBe('branch-owner');
    expect(refusal('error: unable to write file a.bin: No space left on device').code).toBe('branch-disk');
    expect(refusal('error: unable to unlink old \'a\': Permission denied').code).toBe('branch-held');
    expect(refusal('fatal: something new').code).toBe('branch-failed');
  });
});

describe('the office and the branch', () => {
  let at = '';
  beforeEach(() => { at = repo(join(root, 'project')); });
  const now = (o: Office) => Object.values(o.engine.state().branches)[0]!;
  const project = (o: Office) => o.engine.state().projects[0]!.id;
  const ends = (o: Office) => o.log.filter((one) => one.type === 'direct-ended');
  const gate = (): { open: () => void; wait: Promise<void> } => { let open = (): void => {}; const wait = new Promise<void>((go) => { open = go; }); return { open, wait }; };

  it('sees a change from outside, and tells whoever has a talk there once', async () => {
    const heard: string[] = [];
    const o = await office({ PM: () => {}, Sara: (agent) => { heard.push(agent.text); agent.say('ok'); } });
    await until(() => now(o)?.name === 'main');
    const say = async (words: string): Promise<void> => { const before = ends(o).length; o.engine.send(o.chat, o.ids['Sara']!, words); await until(() => ends(o).length > before); };
    await say('one');
    git(at, 'switch', '-q', 'other');
    await until(() => now(o).name === 'other');
    await say('two');
    await say('three');
    expect(heard[0]).not.toMatch(/Git branch/);
    expect(heard[1]).toMatch(/now on the Git branch "other"/);
    expect(heard[2]).not.toMatch(/Git branch/);
  });

  it('tells a fork too: of a change before its first word, and of one after it', async () => {
    const heard: string[] = [];
    const o = await office({ PM: () => {}, Sara: (agent) => { heard.push(agent.text); agent.say('ok'); } });
    await until(() => now(o)?.name === 'main');
    const say = async (chat: string): Promise<string> => { const before = ends(o).length; o.engine.send(chat, o.ids['Sara']!, 'x'); await until(() => ends(o).length > before); return heard.at(-1)!; };
    const go = async (name: string): Promise<void> => { git(at, 'switch', '-q', name); await until(() => now(o).name === name); };
    await say(o.chat);
    const same = o.engine.fork(o.chat).id, later = o.engine.fork(o.chat).id;
    expect(await say(same)).not.toMatch(/Git branch/);
    await go('other');
    expect(await say(same)).toMatch(/now on the Git branch "other"/);
    expect(await say(later)).toMatch(/now on the Git branch "other"/);
    expect(await say(later)).not.toMatch(/Git branch/);
  });

  it('is locked while a separate copy is not joined yet, and while something is in line', async () => {
    const o = await office({ PM: () => {}, Sara: (agent) => agent.end('failed', 'broken') });
    await until(() => now(o)?.lock === null);
    // both are read from what is kept, so they also hold after a restart
    const inside = o.engine as unknown as { store: { put(table: string, one: object): void; remove(table: string, id: string): void; keep(key: string, value: unknown): void } };
    inside.store.put('places', { id: 'T1', projectId: project(o), folder: at, base: '', since: 0, state: 'open', writing: null, tries: 0 });
    expect(now(o).lock).toMatchObject({ why: 'apart' });
    inside.store.remove('places', 'T1');
    inside.store.keep('queue', [{ id: 'Q1', conversationId: o.chat, to: 'pm', text: 'x', files: [], at: 0 }]);
    expect(now(o).lock).toEqual({ why: 'line', who: [who(o, 'pm')] });
    inside.store.keep('queue', []);
    expect(now(o).lock).toBeNull();
  });

  it('is locked while somebody works, waits for a permission, or works in another project of the same repository', async () => {
    const { open, wait } = gate();
    let o!: Office;
    o = await office({ PM: () => {}, Sara: async (agent) => { if (agent.text.includes('ask')) await agent.command('node x.mjs'); else await wait; agent.say('ok'); } });
    mkdirSync(join(at, 'below'));
    const second = o.engine.addProject(join(at, 'below'), { from: o.home, alone: false, free: false });
    const other = o.engine.newConversation(second.id, 'other').id;
    await until(() => Object.keys(o.engine.state().branches).length === 2 && now(o).lock === null);
    o.engine.send(other, o.ids['Sara']!, 'long work');
    expect(now(o).lock).toEqual({ why: 'works', who: [{ projectId: second.id, id: o.ids['Sara'] }] });
    expect((await code(o.engine.switchBranch(project(o), 'refs/heads/other'))).code).toBe('branch-busy');
    expect(on(at)).toBe('main');
    open();
    await until(() => now(o).lock === null);
    o.engine.send(o.chat, o.ids['Sara']!, 'ask');
    await until(() => pending(o).length === 1);
    expect(now(o).lock).toEqual({ why: 'waits', who: [{ projectId: o.home, id: o.ids['Sara'] }] });
    o.engine.answerApproval(pending(o)[0]!.id, 'refuse');
    await until(() => now(o).lock === null);
  });

  it('lets nobody begin during a switch, and what was sent begins right after it', async () => {
    const seen: string[] = [];
    const o = await office({ PM: () => {}, Sara: (agent) => { seen.push(text(at, 'a.txt')); agent.say('ok'); } });
    await until(() => now(o)?.lock === null);
    const work = o.engine.switchBranch(project(o), 'refs/heads/other');
    await until(() => now(o).lock?.why === 'switching');
    o.engine.send(o.chat, o.ids['Sara']!, 'go');
    expect(o.engine.state().works.every((one) => one.waits !== null)).toBe(true);
    // a second one does not get between
    expect((await code(o.engine.switchBranch(project(o), 'refs/heads/main'))).code).toBe('branch-busy');
    await work;
    await until(() => seen.length === 1);
    expect(seen).toEqual(['other\n']);
  });

  it('a start and a switch at the same moment: one of them waits', async () => {
    const seen: string[] = [];
    const o = await office({ PM: () => {}, Sara: async (agent) => { const first = text(at, 'a.txt'); await new Promise((next) => setTimeout(next, 60)); seen.push(first, text(at, 'a.txt')); agent.say('ok'); } });
    await until(() => now(o)?.lock === null);
    for (let i = 0; i < 6; i++) {
      const count = ends(o).length, to = on(at) === 'main' ? 'other' : 'main';
      const work = o.engine.switchBranch(project(o), `refs/heads/${to}`).catch(() => {});
      if (i % 2) await new Promise((next) => setTimeout(next, i * 4));
      o.engine.send(o.chat, o.ids['Sara']!, 'go');
      await work;
      await until(() => ends(o).length > count && now(o).lock === null);
    }
    for (let i = 0; i < seen.length; i += 2) expect(seen[i]).toBe(seen[i + 1]);
  });

  it('does not take the files of another branch for somebody\'s work', async () => {
    let o!: Office;
    o = await office({ PM: () => {}, Sara: async (agent) => {
      await agent.edit(join(at, 'same.txt'), () => writeFileSync(join(at, 'same.txt'), 'by Sara\n'));
      git(at, 'switch', '-q', 'other');
      if (agent.text.includes('back')) { await new Promise((next) => setTimeout(next, 1300)); git(at, 'switch', '-q', 'main'); }
      agent.say('ok');
    } }, { Sara: 'trusted' });
    await until(() => now(o)?.lock === null);
    o.engine.send(o.chat, o.ids['Sara']!, 'work');
    await until(() => ends(o).length === 1);
    expect(ends(o)[0]!.data['files']).toEqual([{ path: 'same.txt', change: 'changed' }]);
    git(at, 'checkout', '-q', '--', 'same.txt');
    git(at, 'switch', '-q', 'main');
    await until(() => now(o).name === 'main' && now(o).lock === null);
    o.engine.send(o.chat, o.ids['Sara']!, 'there and back');
    await until(() => ends(o).length === 2);
    expect(ends(o)[1]!.data['files']).toEqual([{ path: 'same.txt', change: 'changed' }]);
  });

  it('has nothing to show without a repository', async () => {
    rmSync(join(at, '.git'), { recursive: true, force: true });
    const o = await office({ PM: (agent) => agent.say('ok') });
    await new Promise((next) => setTimeout(next, 200));
    expect(o.engine.state().branches).toEqual({});
    expect((await code(o.engine.switchBranch(project(o), 'refs/heads/other'))).code).toBe('branch-gone');
  });
});
