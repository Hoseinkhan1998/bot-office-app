// Copies and joins with real Git, always in throwaway projects.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Places, removeTree, type FileStep } from '../src/engine/places';

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });
let root = '';
let folder = '';
let places: Places;
const P = 'P1';
const git = (...args: string[]): string => execFileSync('git', ['-c', 'user.name=u', '-c', 'user.email=u@example.com', ...args], { cwd: folder, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const put = (path: string, text: string, at = folder): void => { mkdirSync(dirname(join(at, path)), { recursive: true }); writeFileSync(join(at, path), text); };
const read = (path: string, at = folder): string => readFileSync(join(at, path), 'utf8');
/** Everything Git knows about the user's work, and every file of its own. */
const userGit = (): string => {
  const files = (at: string): string[] => readdirSync(at, { withFileTypes: true }).flatMap((one) => (one.isDirectory() ? files(join(at, one.name)) : [`${join(at, one.name)} ${statSync(join(at, one.name)).size} ${statSync(join(at, one.name)).mtimeMs}`]));
  return files(join(folder, '.git')).sort().join('\n');
};

beforeEach(() => {
  root = resolve('out/tests', `places-${process.pid}-${Math.random().toString(36).slice(2)}`);
  folder = join(root, 'project');
  mkdirSync(folder, { recursive: true });
  places = new Places(join(root, 'data'));
  git('init', '-q');
  git('config', 'core.autocrlf', 'true');
});
afterEach(() => rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));

const LINES = Array.from({ length: 12 }, (_, i) => `line ${i + 1}`);
const text = (change: Record<number, string> = {}, end = '\n'): string => LINES.map((line, i) => change[i + 1] ?? line).join(end) + end;

async function copy(name = 'T1'): Promise<{ base: string; place: string }> {
  const base = await places.snapshot(P, folder);
  return { base, place: await places.create(P, name, folder, base) };
}
async function plan(base: string, name = 'T1'): Promise<{ steps: FileStep[]; clashes: string[]; tree: string }> {
  const now = await places.snapshot(P, folder);
  const merged = await places.merge(P, name, base, now, await places.snapshotOf(P, name, folder));
  return { ...merged, steps: await places.steps(P, now, merged.tree) };
}

describe('a separate copy', () => {
  it('has the work of now, byte for byte, and leaves the user\'s Git alone', async () => {
    put('.gitignore', 'secret.env\nout/\n');
    put('one.txt', text({}, '\r\n'));
    put('پوشه/یادداشت.md', 'سلام\r\nدنیا\n');
    git('add', '-A'); git('commit', '-qm', 'first');
    put('one.txt', text({ 2: 'staged' }, '\r\n')); git('add', 'one.txt');
    put('one.txt', text({ 2: 'staged', 9: 'typed' }, '\r\n'));
    put('new.txt', 'not added\n'); put('secret.env', 'KEY=1'); put('out/big.txt', 'x');
    const before = userGit();
    const { place } = await copy();
    expect(read('one.txt', place)).toBe(read('one.txt'));
    expect(read('پوشه/یادداشت.md', place)).toBe('سلام\r\nدنیا\n');
    expect(read('new.txt', place)).toBe('not added\n');
    expect(existsSync(join(place, 'secret.env'))).toBe(false);
    expect(await places.missing(P, folder)).toEqual(['out/', 'secret.env']);
    expect(execFileSync('git', ['status', '--short'], { cwd: place, encoding: 'utf8' })).toBe('');
    expect(userGit()).toBe(before);
  });

  it('works without any commit, and says where it cannot', async () => {
    put('a.txt', 'a');
    expect(await places.problem(folder)).toBeNull();
    const { place } = await copy();
    expect(read('a.txt', place)).toBe('a');
    put('.gitattributes', '*.psd filter=lfs diff=lfs merge=lfs -text\n');
    expect(await places.problem(folder)).toBe('lfs');
    rmSync(join(folder, '.gitattributes'));
    git('update-index', '--add', '--cacheinfo', '160000,1234567890123456789012345678901234567890,sub');
    expect(await places.problem(folder)).toBe('submodules');
    rmSync(join(folder, '.git'), { recursive: true, force: true });
    expect(await places.problem('C:\\Windows')).toBe('no-repo');
    // inside another repository, which ignores it
    expect(await places.problem(root)).toBe('no-repo');
  });

  it('keeps what the user ignores out of the join, and finds the packages of the project', async () => {
    put('.gitignore', 'out/\nnode_modules/\n'); put('package.json', '{"type":"module"}');
    put('node_modules/tool/package.json', '{"name":"tool","type":"module","main":"i.js"}'); put('node_modules/tool/i.js', 'export default 7');
    const { base, place } = await copy();
    put('use.js', "import t from 'tool'; console.log(t);", place);
    put('out/junk.txt', 'x', place);
    expect(execFileSync('node', ['use.js'], { cwd: place, encoding: 'utf8' }).trim()).toBe('7');
    expect((await plan(base)).steps.map((one) => one.path)).toEqual(['use.js']);
    expect(existsSync(join(place, 'node_modules'))).toBe(false);
  });

  it('does not share packages that lead back into the project', async () => {
    put('.gitignore', 'node_modules/\n'); put('package.json', '{"workspaces":["packages/*"]}'); put('node_modules/a/i.js', '');
    await copy();
    mkdirSync(join(folder, 'inner'));
    execFileSync('git', ['init', '-q'], { cwd: join(folder, 'inner') });
    put('inner/x.txt', 'x');
    expect(await places.missing(P, folder)).toEqual(['inner/', 'node_modules/']);
  });
});

describe('cleaning up', () => {
  it('takes links out as links; the project keeps every file they lead to', async () => {
    put('.gitignore', 'node_modules/\n'); put('a.txt', 'a');
    put('node_modules/tool/index.js', 'keep me'); put('node_modules/.bin/tool.cmd', 'keep me too');
    const { place } = await copy();
    symlinkSync(join(folder, 'node_modules'), join(place, 'node_modules'), 'junction');
    mkdirSync(join(place, 'deep', 'er'), { recursive: true });
    symlinkSync(folder, join(place, 'deep', 'er', 'whole'), 'junction');
    put('read-only.txt', 'x', place);
    execFileSync('attrib', ['+R', join(place, 'read-only.txt')]);
    await places.remove(P, 'T1');
    expect(existsSync(place)).toBe(false);
    expect(read('node_modules/tool/index.js')).toBe('keep me');
    expect(read('node_modules/.bin/tool.cmd')).toBe('keep me too');
    expect(read('a.txt')).toBe('a');
    expect(places.copies()).toEqual([]);
  });

  it('removes nothing that is not a copy of its own', async () => {
    const { place } = await copy();
    await expect(places.remove(P, '..')).rejects.toThrow(/not a copy/);
    await expect(removeTree(join(root, 'data'), folder)).rejects.toThrow(/not ours/);
    mkdirSync(join(dirname(place), 'T9'));
    expect(places.copies()).toEqual([{ project: P, name: 'T1' }]);
    // a copy that is itself a link: only the link goes
    symlinkSync(folder, join(dirname(place), 'T8'), 'junction');
    put('stay.txt', 'x');
    await removeTree(dirname(place), join(dirname(place), 'T8'));
    expect(read('stay.txt')).toBe('x');
  });

  it('forgets snapshots after 14 days and can still work', async () => {
    put('a.txt', 'a');
    const { base } = await copy();
    const now = Math.floor(Date.now() / 1000);
    await places.keep(P, `before/${now - 15 * 86400}/T1`, base);
    await places.keep(P, `before/${now - 13 * 86400}/T1`, base);
    await places.tidy(P);
    const left = execFileSync('git', [`--git-dir=${join(root, 'data', P, 'store')}`, 'for-each-ref', '--format=%(refname)', 'refs/office/before'], { encoding: 'utf8' });
    expect(left.trim().split('\n')).toHaveLength(1);
    put('a.txt', 'b');
    expect((await plan(base)).steps).toEqual([]);
  });
});

describe('a join', () => {
  it('brings two changes in one file together, beside staged and unstaged work, and leaves the user\'s Git alone', async () => {
    put('one.txt', text({}, '\r\n')); put('other.txt', 'o\r\n');
    git('add', '-A'); git('commit', '-qm', 'first'); git('branch', 'side');
    put('other.txt', 'stashed\r\n'); git('stash', '-q');
    put('one.txt', text({ 2: 'staged' }, '\r\n')); git('add', 'one.txt');
    put('one.txt', text({ 2: 'staged', 4: 'unstaged' }, '\r\n'));
    const { base, place } = await copy();
    put('one.txt', text({ 2: 'staged', 4: 'unstaged', 11: 'by the copy' }, '\r\n'), place);
    put('one.txt', text({ 2: 'staged', 4: 'unstaged', 7: 'typed later' }, '\r\n'));
    const before = userGit();
    const status = git('--no-optional-locks', 'status', '--porcelain');
    const { steps, clashes } = await plan(base);
    expect(clashes).toEqual([]);
    expect(await places.write(P, folder, steps)).toBe('done');
    expect(read('one.txt')).toBe(text({ 2: 'staged', 4: 'unstaged', 7: 'typed later', 11: 'by the copy' }, '\r\n'));
    expect(userGit()).toBe(before);
    expect(git('--no-optional-locks', 'status', '--porcelain')).toBe(status);
    expect(git('show', ':one.txt')).toBe(text({ 2: 'staged' }));
  });

  it('adds, deletes and renames, also when a file becomes a folder; a change of only the letters\' case is not taken over', async () => {
    put('gone/deep/old.txt', 'old\n'); put('Name.txt', text()); put('moved.txt', text({ 1: 'm' })); put('thing', 'file\n'); put('stay.txt', 's\n');
    git('add', '-A'); git('commit', '-qm', 'first');
    const { base, place } = await copy();
    rmSync(join(place, 'gone'), { recursive: true });
    renameSync(join(place, 'Name.txt'), join(place, 'name.txt'));
    renameSync(join(place, 'moved.txt'), join(place, 'new place.txt'));
    rmSync(join(place, 'thing')); put('thing/inside.txt', 'x\n', place);
    // the user goes on in the file that was renamed meanwhile
    put('moved.txt', text({ 1: 'm', 8: 'typed' }));
    const { steps, clashes } = await plan(base);
    expect(clashes).toEqual([]);
    expect(await places.write(P, folder, steps)).toBe('done');
    expect(readdirSync(folder).filter((one) => one !== '.git').sort()).toEqual(['Name.txt', 'new place.txt', 'stay.txt', 'thing']);
    expect(read('new place.txt')).toBe(text({ 1: 'm', 8: 'typed' }));
    expect(read('thing/inside.txt')).toBe('x\n');
    expect((await plan(base)).steps).toEqual([]);
  });

  it('finds a clash and changes nothing', async () => {
    put('one.txt', text()); put('two.txt', 'x\n');
    const { base, place } = await copy();
    put('one.txt', text({ 5: 'theirs' }), place); put('two.txt', 'fine\n', place);
    put('one.txt', text({ 5: 'mine' }));
    const { clashes, tree } = await plan(base);
    expect(clashes).toEqual(['one.txt']);
    expect(read('one.txt')).toBe(text({ 5: 'mine' }));
    expect(read('two.txt')).toBe('x\n');
    // the copy then gets both sides
    const work = await places.snapshotOf(P, 'T1', folder);
    expect(await places.write(P, place, await places.steps(P, work, tree))).toBe('done');
    expect(read('one.txt', place)).toMatch(/<<<<<<< office\/T1\/project\nmine\n=======\ntheirs\n>>>>>>> office\/T1\/task/);
  });

  const files = async (): Promise<{ steps: FileStep[]; before: Record<string, string>; after: Record<string, string> }> => {
    for (const name of ['a', 'b', 'c', 'd']) put(`${name}.txt`, `${name}\n`);
    const { base, place } = await copy();
    put('a.txt', 'A\n', place); put('b.txt', 'B\n', place); rmSync(join(place, 'c.txt')); put('e/new.txt', 'E\n', place);
    const { steps } = await plan(base);
    const all = (at: string): Record<string, string> => Object.fromEntries((readdirSync(at, { recursive: true, withFileTypes: true })).filter((one) => one.isFile() && !one.parentPath.includes('.git') && one.name !== '.git').map((one) => [join(one.parentPath, one.name).slice(at.length + 1), readFileSync(join(one.parentPath, one.name), 'utf8')]).sort());
    return { steps, before: all(folder), after: all(place) };
  };
  const all = (): Record<string, string> => Object.fromEntries((readdirSync(folder, { recursive: true, withFileTypes: true })).filter((one) => one.isFile() && !one.parentPath.includes('.git')).map((one) => [join(one.parentPath, one.name).slice(folder.length + 1), readFileSync(join(one.parentPath, one.name), 'utf8')]).sort());

  it('writes all or nothing when the user types in the middle', async () => {
    const { steps, before } = await files();
    for (const [n, step] of steps.entries()) {
      const victim = steps.filter((one) => one.to !== null && one.from !== null).at(-1)!.path;
      let count = 0;
      const result = await places.write(P, folder, steps, false, () => { if (count++ === n) put(victim, 'typed\n'); });
      const typedLate = result === 'done';
      if (!typedLate) expect({ step, now: all() }).toEqual({ step, now: { ...before, [victim]: 'typed\n' } });
      // as before for the next round
      for (const one of Object.keys(all())) if (!(one in before)) rmSync(join(folder, one));
      for (const [name, content] of Object.entries(before)) put(name, content);
    }
  });

  it('is finished after a crash at any point', async () => {
    const { steps, before, after } = await files();
    for (let n = 0; n <= steps.length; n++) {
      let count = 0;
      if (n < steps.length) await expect(places.write(P, folder, steps, false, () => { if (count++ === n) throw new Error('crash'); })).rejects.toThrow('crash');
      else await places.write(P, folder, steps);
      put('a.txt.bot-office-new', 'half written');
      expect(await places.write(P, folder, steps, true)).toBe('done');
      expect(all()).toEqual(after);
      rmSync(join(folder, 'e'), { recursive: true });
      for (const [name, content] of Object.entries(before)) put(name, content);
    }
  });

  it('is taken back after a crash when the user changed one of the files since', async () => {
    const { steps, before } = await files();
    let count = 0;
    await expect(places.write(P, folder, steps, false, () => { if (count++ === 2) throw new Error('crash'); })).rejects.toThrow('crash');
    put('b.txt', 'typed after the crash\n');
    expect(await places.write(P, folder, steps, true)).toBe('changed');
    expect(all()).toEqual({ ...before, 'b.txt': 'typed after the crash\n' });
  });

  it('never writes through a link that leads out of the project', async () => {
    put('a.txt', 'a');
    const { base, place } = await copy();
    put('way/x.txt', 'x', place);
    mkdirSync(join(root, 'elsewhere'));
    symlinkSync(join(root, 'elsewhere'), join(folder, 'way'), 'junction');
    const { steps } = await plan(base);
    await expect(places.write(P, folder, steps)).rejects.toThrow(/leads out/);
    expect(readdirSync(join(root, 'elsewhere'))).toEqual([]);
  });
});
