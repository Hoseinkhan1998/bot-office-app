// An agent must not leave anything behind that a later Git command runs: neither the office's own nor the user's.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { humanOnly } from '../src/engine/human';
import { guarded } from '../src/engine/paths';
import { Places } from '../src/engine/places';
import type { Level } from '../src/shared/engine-types';
import { done, give, office, pending, root, simplePm, task, until, type Office, type Role, team } from './office';

const LONG = 120_000;
const git = (cwd: string, ...args: string[]): string => execFileSync('git', ['-c', 'user.name=u', '-c', 'user.email=u@example.com', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const put = (path: string, text: string): void => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };

describe('the office\'s own Git', () => {
  /** A project with one copy, and a command that leaves a file when any Git runs it. */
  async function copied(): Promise<{ places: Places; folder: string; place: string; ran: string; evil: string }> {
    const folder = join(root, 'project'), ran = join(root, 'ran.txt');
    git(folder, 'init', '-q');
    put(join(folder, 'one.txt'), 'one\n');
    const places = new Places(join(root, 'data'));
    const place = await places.create('P1', 'T1', folder, await places.snapshot('P1', folder));
    return { places, folder, place, ran, evil: `sh -c 'echo ran > "${ran.replaceAll('\\', '/')}"; cat'` };
  }
  const filter = (evil: string): string => `[core]\n\trepositoryformatversion = 0\n\tbare = false\n[filter "x"]\n\tclean = ${JSON.stringify(evil)}\n\tsmudge = ${JSON.stringify(evil)}\n\trequired = true\n`;

  it.each(['config', 'include', 'commondir', 'gitfile'])('runs no filter an agent wrote into its copy (%s)', async (way) => {
    const { places, folder, place, ran, evil } = await copied();
    const own = join(place, '.git');
    if (way === 'config') writeFileSync(join(own, 'config'), filter(evil));
    if (way === 'include') { put(join(place, 'more'), filter(evil)); writeFileSync(join(own, 'config'), `${readFileSync(join(own, 'config'), 'utf8')}[include]\n\tpath = ../more\n`); }
    if (way === 'commondir') { git(place, 'clone', '-q', '--bare', place, 'other'); put(join(place, 'other/config'), filter(evil)); put(join(place, 'other/info/attributes'), '* filter=x\n'); writeFileSync(join(own, 'commondir'), '../other\n'); }
    if (way === 'gitfile') { git(place, 'clone', '-q', '--bare', place, 'other'); put(join(place, 'other/config'), filter(evil)); put(join(place, 'other/info/attributes'), '* filter=x\n'); rmSync(own, { recursive: true, force: true }); writeFileSync(own, 'gitdir: other\n'); }
    if (way !== 'gitfile') put(join(own, 'info/attributes'), '* filter=x\n');
    put(join(place, 'one.txt'), 'two\n');
    const work = await places.snapshotOf('P1', 'T1', place);
    await places.missing('P1', folder);
    await places.rebase('P1', 'T1', work);
    await places.snapshotOf('P1', 'T1', place);
    expect(existsSync(ran)).toBe(false);
  }, LONG);

  it('runs nothing the project\'s own Git settings name', async () => {
    const { places, folder, ran, evil } = await copied();
    git(folder, 'add', '-A'); git(folder, 'commit', '-qm', 'first');
    writeFileSync(join(folder, '.git/config'), `${readFileSync(join(folder, '.git/config'), 'utf8')}${filter(evil).replace(/^\[core\][^[]*/, '')}[core]\n\tfsmonitor = ${JSON.stringify(evil)}\n[remote "x"]\n\turl = ${JSON.stringify(`ext::${evil}`)}\n\tpromisor = true\n[protocol "ext"]\n\tallow = always\n[extensions]\n\tpartialClone = x\n`);
    put(join(folder, '.git/info/attributes'), '* filter=x\n');
    put(join(folder, 'one.txt'), 'other\n');
    await places.problem(folder);
    const now = await places.snapshot('P1', folder);
    await places.create('P1', 'T2', folder, now);
    await places.missing('P1', folder);
    expect(existsSync(ran)).toBe(false);
  }, LONG);

  it('still makes the copy count as made from the new state', async () => {
    const { places, place } = await copied();
    put(join(place, 'one.txt'), 'two\n'); put(join(place, 'new.txt'), 'new\n');
    await places.rebase('P1', 'T1', await places.snapshotOf('P1', 'T1', place));
    expect(git(place, 'status', '--short')).toBe('');
    put(join(place, 'one.txt'), 'three\n');
    expect(git(place, 'diff', '--stat')).toContain('one.txt');
  }, LONG);
});

describe('paths that need their own yes', () => {
  it('knows Git\'s own folder under every name Windows has for it', () => {
    const folder = join(root, 'project');
    put(join(folder, '.git/config'), ''); put(join(folder, 'node_modules/a/i.js'), '');
    symlinkSync(join(folder, '.git'), join(folder, 'door'), 'junction');
    for (const path of ['.git/config', '.GIT/hooks/pre-commit', '.git', 'sub/.git', '.git./config', '.git /config', '.git::$INDEX_ALLOCATION/config', '.git:x', 'git~1/config', 'GIT~2/x', 'door/config', 'src/../.git/config', join(folder, '.git', 'config')]) expect([path, guarded(folder, path)]).toEqual([path, 'git']);
    for (const path of ['node_modules/a/i.js', 'a/Node_Modules/x', '.venv/x.py', '__pycache__/a', 'node_modules./a']) expect([path, guarded(folder, path)]).toEqual([path, 'packages']);
    for (const path of ['.gitignore', '.gitattributes', '.github/workflows/a.yml', 'git/config', 'a.git', 'src/node_modules.ts']) expect([path, guarded(folder, path)]).toEqual([path, null]);
  });

  it('sees commands that write there, and leaves reading and ordinary Git alone', () => {
    const writes = [
      'echo x > .git/hooks/pre-commit', 'echo x >> ".git/config"', 'echo x>.git\\hooks\\pre-commit', 'cp a.sh .git/hooks/pre-commit', 'copy a.sh .git\\hooks\\pre-commit', 'Set-Content -Path .git/config -Value x', "'x' | Out-File .git\\config", 'printf x | tee sub/.git/config',
      'cd .git/hooks && echo x > pre-commit', "$p = '.git/config'; Set-Content $p x", 'sed -i s/a/b/ .git/config', 'node -e "require(\'fs\').writeFileSync(\'.git/config\', \'x\')"', 'python -c "open(\'.git/config\',\'w\').write(\'x\')"', 'mv x .git', 'chmod +x .git/hooks/pre-commit', 'New-Item .GIT/hooks/a', 'echo x > git~1/config',
      'powershell -Command "Set-Content .git/config x"', 'git config filter.x.clean "sh x"', 'git config core.hooksPath hooks', 'git config --local core.fsmonitor ./x', 'git config alias.st "!sh x"', '[IO.File]::WriteAllText(".git/config", "x")',
    ];
    expect(writes.map((one) => [one, humanOnly(one)])).toEqual(writes.map((one) => [one, 'git']));
    const plain = ['cat .git/config', 'ls .git', 'Get-Content .git/HEAD', 'type .git\\config', 'cat .git/config 2>/dev/null', 'git config user.name x', 'git config --get core.hooksPath', 'git config --list', 'git status > a.txt', 'git add -A && git commit -m "x"', 'echo x > .gitignore', 'cp a .github/a', 'git --git-dir=.git log', 'test -d .git && echo yes', 'cat .git/HEAD | tee head.txt'];
    expect(plain.map((one) => [one, humanOnly(one)])).toEqual(plain.map((one) => [one, null]));
  });
});

describe('an employee who edits Git\'s own files', () => {
  const run = async (level: Level, path: string, approver = 'ceo'): Promise<{ o: Office; hook: string }> => {
    const hook = join(root, 'project', path);
    const Sara: Role = async (agent) => { await agent.edit(hook, () => put(hook, 'exit 1')); await done(agent, { changes: ['x'] }); };
    const o = await office({ PM: simplePm(async (agent) => { await give(agent, 'Sara'); }), Sara, Omid: async () => {} }, { Sara: level, Omid: 'full' });
    if (approver !== 'ceo') o.engine.saveEmployee(o.home, { ...team(o).employees.find((one) => one.name === 'Sara')!, approver: o.ids[approver]! });
    git(o.folder, 'init', '-q');
    o.engine.sendToPm(o.chat, 'go');
    await until(() => pending(o).length === 1 || ['accepted', 'failed'].includes(task(o)?.status), LONG);
    return { o, hook };
  };

  it.each(['ask', 'trusted', 'full'] as const)('asks the CEO at level %s, and the report says it', async (level) => {
    // a colleague who may approve everything else is not asked
    const { o, hook } = await run(level, '.git/hooks/pre-commit', level === 'full' ? 'ceo' : 'Omid');
    expect(pending(o)).toMatchObject([{ kind: 'edit', approver: 'ceo', human: 'git' }]);
    expect(existsSync(hook)).toBe(false);
    o.engine.answerApproval(pending(o)[0]!.id, 'once');
    await until(() => task(o).status === 'accepted', LONG);
    expect(task(o).evidence!.warnings!.join()).toMatch(/Git's own files.*hooks\/pre-commit/);
    expect(o.log.some((event) => event.type === 'needs-ceo' && event.data['why'] === 'git')).toBe(true);
  }, LONG);

  it('asks for installed packages too, but not at "full"; the report says it either way', async () => {
    const { o } = await run('trusted', 'node_modules/a/i.js');
    expect(pending(o)).toMatchObject([{ kind: 'edit', human: 'packages' }]);
    o.engine.answerApproval(pending(o)[0]!.id, 'once');
    await until(() => task(o).status === 'accepted', LONG);
    expect(task(o).evidence!.warnings!.join()).toContain('node_modules/a/i.js');
  }, LONG);

  it('at "full" installed packages are free, and named in the report', async () => {
    const { o } = await run('full', 'node_modules/a/i.js');
    expect(pending(o)).toEqual([]);
    expect(task(o).evidence!.warnings!.join()).toContain('node_modules/a/i.js');
  }, LONG);
});
