// Separate copies of a project, so that several people can write at once. All Git work of the office is here.
//
// The project's own `.git` is only ever read. Snapshots, copies and joins live in a store of our own in the app's data folder,
// so nothing an agent does with Git in its copy (stash, branch, commit) can reach the user's repository.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmdirSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import type { NoPlaces } from '../shared/engine-types';
import { findExe } from './adapters/common';
import { isInside } from './paths';
import { cleanEnv } from './process';

/** One file on its way: the blob it must have now and the blob it gets. Null means that there is no file. */
export interface FileStep { path: string; from: string | null; to: string | null }
export interface Merged { tree: string; clashes: string[] }

/** Never part of a copy unless the user's Git tracks them. */
const SKIP = /(^|\/)(node_modules|\.venv|__pycache__)(\/|$)/;
/** The oldest Git with `merge-tree --merge-base`. */
const OLDEST = [2, 40];
const KEEP = 14 * 24 * 3600;
const NEW = '.bot-office-new';
const WHO = { GIT_AUTHOR_NAME: 'Bot Office', GIT_AUTHOR_EMAIL: 'office@localhost', GIT_COMMITTER_NAME: 'Bot Office', GIT_COMMITTER_EMAIL: 'office@localhost' };
/** Files are kept byte for byte: no line endings changed, no filter of the user started. */
const EXACT = '* -text -eol -filter -ident -working-tree-encoding\n';

interface Call { cwd?: string; index?: string; input?: string | Buffer; fine?: number[] }

export class Places {
  private git: string | null | undefined;
  private old: boolean | undefined;

  readonly root: string;

  constructor(root: string) {
    mkdirSync(root, { recursive: true });
    // Windows may keep the data of an app somewhere else than its name says; the sandbox of Codex does not start in a folder with two names
    this.root = realpathSync.native(root);
  }

  private async run(args: string[], { cwd, index, input, fine = [0] }: Call = {}): Promise<{ code: number; out: Buffer }> {
    this.git ??= findExe('git', [join(process.env['ProgramFiles'] ?? 'C:\\Program Files', 'Git', 'cmd', 'git.exe')]);
    if (!this.git) throw new Error('Git is not installed.');
    const env = Object.fromEntries(Object.entries(cleanEnv()).filter(([key]) => !/^GIT_/i.test(key)));
    return new Promise((done, fail) => {
      // Reading must not refresh the user's index, and no program of any settings may start: an agent may have written them.
      // So nothing is ever fetched, and a folder that only looks like a repository is not taken for one.
      const child = spawn(this.git!, ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-c', 'safe.bareRepository=explicit', ...args], {
        cwd, windowsHide: true, env: { ...env, ...WHO, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: 'none', LC_ALL: 'C', ...(index && { GIT_INDEX_FILE: index }) },
      });
      const out: Buffer[] = [];
      const err: Buffer[] = [];
      child.stdout.on('data', (part: Buffer) => out.push(part));
      child.stderr.on('data', (part: Buffer) => err.push(part));
      child.on('error', fail);
      child.on('close', (code) => {
        if (code !== null && fine.includes(code)) done({ code, out: Buffer.concat(out) });
        else fail(new Error(`git ${args.find((one) => !one.startsWith('-') && !one.includes('='))} failed: ${Buffer.concat(err).toString('utf8').trim().slice(0, 500)}`));
      });
      child.stdin.on('error', () => {});
      child.stdin.end(input ?? '');
    });
  }

  private async list(args: string[], call?: Call): Promise<string[]> {
    return (await this.run(args, call)).out.toString('utf8').split('\0').filter(Boolean);
  }

  private async line(args: string[], call?: Call): Promise<string> {
    return (await this.run(args, call)).out.toString('utf8').trim();
  }

  private home(project: string): string { return join(this.root, project); }
  private store(project: string): string { return join(this.home(project), 'store'); }
  private index(project: string, name: string): string { return join(this.store(project), `office-${name}.index`); }
  folderOf(project: string, name: string): string { return join(this.home(project), name); }
  private in(project: string, ...args: string[]): string[] { return [`--git-dir=${this.store(project)}`, ...args]; }

  /** Why people cannot work in separate copies of this folder; null when they can. */
  async problem(folder: string): Promise<NoPlaces | null> {
    try {
      if (this.old === undefined) {
        const [major = 0, minor = 0] = (/(\d+)\.(\d+)/.exec(await this.line(['--version'])) ?? []).slice(1).map(Number);
        this.old = major < OLDEST[0]! || (major === OLDEST[0] && minor < OLDEST[1]!);
      }
    } catch { return 'no-git'; }
    if (this.old) return 'old-git';
    try {
      if ((await this.line(['rev-parse', '--is-inside-work-tree'], { cwd: folder })) !== 'true') return 'no-repo';
      // a folder that the repository around it ignores has no list of files
      if ((await this.run(['check-ignore', '-q', '.'], { cwd: folder, fine: [0, 1, 128] })).code === 0) return 'no-repo';
      const staged = await this.list(['ls-files', '-z', '-s'], { cwd: folder });
      if (staged.some((one) => one.startsWith('160000 '))) return 'submodules';
      const rules = [...new Set([...staged.map((one) => one.slice(one.indexOf('\t') + 1)).filter((path) => basename(path) === '.gitattributes'), '.gitattributes'])];
      if (rules.some((path) => existsSync(join(folder, path)) && /filter\s*=\s*lfs/.test(readFileSync(join(folder, path), 'utf8')))) return 'lfs';
      return null;
    } catch { return 'no-repo'; }
  }

  private async prepare(project: string): Promise<void> {
    const store = this.store(project);
    if (existsSync(join(store, 'info', 'attributes'))) return;
    mkdirSync(store, { recursive: true });
    await this.run(['init', '-q', '--template=', '--bare', '--object-format=sha1', store]);
    settle(store);
  }

  // ---------------------------------------------------------------- snapshots

  /** A commit of the project's folder as it is now, with everything not committed. */
  async snapshot(project: string, folder: string): Promise<string> {
    await this.prepare(project);
    const tracked = await this.list(['ls-files', '-z', '-c'], { cwd: folder });
    const others = await this.list(['ls-files', '-z', '-o', '--exclude-standard'], { cwd: folder });
    const commit = await this.record(project, folder, 'folder', [...tracked, ...others.filter((path) => !SKIP.test(path))]);
    await this.keep(project, 'last/folder', commit);
    return commit;
  }

  /** A commit of a copy as it is now. What the project's Git ignores is left out here too. */
  async snapshotOf(project: string, name: string, folder: string): Promise<string> {
    const place = this.folderOf(project, name);
    const call = { cwd: place, index: this.index(project, name) };
    const own = this.in(project, `--work-tree=${place}`);
    const tracked = await this.list([...own, 'ls-files', '-z', '-c'], call);
    const others = (await this.list([...own, 'ls-files', '-z', '-o', '--exclude-standard'], call)).filter((path) => !SKIP.test(path));
    const ignored = new Set(others.length ? await this.list(['check-ignore', '-z', '--stdin'], { cwd: folder, input: others.join('\0'), fine: [0, 1] }) : []);
    const commit = await this.record(project, place, name, [...tracked, ...others.filter((path) => !ignored.has(path))]);
    await this.keep(project, `work/${name}`, commit);
    return commit;
  }

  private async record(project: string, folder: string, name: string, listed: string[]): Promise<string> {
    const call = { cwd: folder, index: this.index(project, name) };
    const own = this.in(project, `--work-tree=${folder}`);
    const now = new Set(listed.filter((path) => !path.endsWith('/')));
    const gone = (await this.list([...own, 'ls-files', '-z', '-c'], call)).filter((path) => !now.has(path));
    if (gone.length) await this.run([...own, 'update-index', '--force-remove', '-z', '--stdin'], { ...call, input: gone.join('\0') });
    const add = (paths: string[]): Promise<unknown> => this.run([...own, 'update-index', '--add', '--remove', '--replace', '-z', '--stdin'], { ...call, input: paths.join('\0') });
    if (now.size) {
      try { await add([...now]); } catch {
        // something is not a plain file any more, or is being written this moment
        await new Promise((next) => setTimeout(next, 150));
        await add([...now].filter((path) => { try { return !lstatSync(join(folder, path)).isDirectory(); } catch { return true; } }));
      }
    }
    // links are no files of ours: a copy would hold a text with the way to them
    const links = (await this.list([...own, 'ls-files', '-z', '-s'], call)).filter((one) => !one.startsWith('100')).map((one) => one.slice(one.indexOf('\t') + 1));
    if (links.length) await this.run([...own, 'update-index', '--force-remove', '-z', '--stdin'], { ...call, input: links.join('\0') });
    const tree = await this.line([...own, 'write-tree'], call);
    return this.commit(project, tree);
  }

  commit(project: string, tree: string): Promise<string> {
    return this.line(this.in(project, 'commit-tree', '-m', 'office', tree));
  }

  /** A name for a commit, so that it is not thrown away. Ours, in our own store. */
  async keep(project: string, name: string, commit: string): Promise<void> {
    await this.run(this.in(project, 'update-ref', `refs/office/${name}`, commit));
  }

  async treeOf(project: string, commit: string): Promise<string> {
    return this.line(this.in(project, 'rev-parse', `${commit}^{tree}`));
  }

  // ---------------------------------------------------------------- copies

  /** Makes a copy of the project as it was at a snapshot. */
  async create(project: string, name: string, folder: string, commit: string): Promise<string> {
    const place = this.folderOf(project, name);
    await this.remove(project, name);
    await this.keep(project, `base/${name}`, commit);
    // this file is also the proof that the folder is ours
    await this.run(this.in(project, 'read-tree', commit), { index: this.index(project, name) });
    // A small repository of its own that reads from the store. Not a worktree: worktrees share branches, stash and settings,
    // so people in two copies could still disturb each other.
    mkdirSync(place, { recursive: true });
    await this.run(['init', '-q', '--template=', '--object-format=sha1', place]);
    const own = join(place, '.git');
    mkdirSync(join(own, 'objects', 'info'), { recursive: true });
    writeFileSync(join(own, 'objects', 'info', 'alternates'), `${join(this.store(project), 'objects').replaceAll('\\', '/')}\n`);
    settle(own);
    await this.run(['update-ref', '--no-deref', 'HEAD', commit], { cwd: place });
    await this.run(['reset', '-q', '--hard', commit], { cwd: place });
    this.share(project, folder);
    return place;
  }

  /**
   * Installed packages are ignored by Git and too many to copy. Node looks for them in every folder above, so one link next to
   * the copies is enough, and no copy has a link of ours inside. Removing a copy can never reach what the user installed.
   */
  private share(project: string, folder: string): void {
    const link = join(this.home(project), 'node_modules');
    const target = join(folder, 'node_modules');
    const there = isLink(link);
    if (there && resolve(readlinkSync(link)) === resolve(target) && existsSync(target)) return;
    if (there) unlinkSync(link);
    if (existsSync(target) && !linkedPackages(folder)) symlinkSync(target, link, 'junction');
  }

  /** What is in the project's folder and not in a copy, in few names. Installed packages count only when a copy cannot find them. */
  async missing(project: string, folder: string): Promise<string[]> {
    const shared = existsSync(join(this.home(project), 'node_modules'));
    const ignored = await this.list(['ls-files', '-z', '-o', '-i', '--exclude-standard', '--directory'], { cwd: folder });
    // other repositories inside, and links, are not copied either
    const inner = (await this.list(['ls-files', '-z', '-o', '--exclude-standard'], { cwd: folder })).filter((path) => path.endsWith('/'));
    const links = (await this.list(['ls-files', '-z', '-s'], { cwd: folder })).filter((one) => one.startsWith('120000')).map((one) => one.slice(one.indexOf('\t') + 1));
    return [...inner, ...links, ...ignored.filter((path) => !(shared && path === 'node_modules/'))].slice(0, 25);
  }

  /**
   * From now on the copy counts as made from this state. Only what Git shows in it depends on that.
   * An agent can write to the `.git` of its copy, and `reset` there would run what its settings name. So no Git is started
   * in the copy: the list of files is made in our own store and put there.
   */
  async rebase(project: string, name: string, commit: string): Promise<void> {
    await this.keep(project, `base/${name}`, commit);
    const place = this.folderOf(project, name), own = join(place, '.git');
    const made = this.index(project, `show-${name}`);
    try {
      await this.run(this.in(project, 'read-tree', commit), { index: made });
      // a file or a link in its place leads somewhere that is not ours
      if (isLink(own) || !statSync(own).isDirectory() || realpathSync.native(own).toLowerCase() !== join(realpathSync.native(place), '.git').toLowerCase()) return;
      copyFileSync(made, `${made}${NEW}`);
      renameSync(`${made}${NEW}`, join(own, 'index'));
      writeFileSync(`${made}${NEW}`, `${commit}\n`);
      renameSync(`${made}${NEW}`, join(own, 'HEAD'));
    } catch { /* Git in the copy shows more than is new; nothing of the office depends on it */ } finally {
      for (const one of [made, `${made}${NEW}`]) if (existsSync(one)) unlinkSync(one);
    }
  }

  /** Removes a copy, and never anything a link in it leads to. */
  async remove(project: string, name: string): Promise<void> {
    if (!/^[TP]\d+$/.test(name)) throw new Error(`"${name}" is not a copy of the office.`);
    await removeTree(this.home(project), this.folderOf(project, name));
    if (!existsSync(this.store(project))) return;
    if (existsSync(this.index(project, name))) unlinkSync(this.index(project, name));
    for (const kind of ['base', 'work']) await this.run(this.in(project, 'update-ref', '-d', `refs/office/${kind}/${name}`));
  }

  /** Copies in the data folder that belong to our store. */
  copies(): { project: string; name: string }[] {
    if (!existsSync(this.root)) return [];
    return readdirSync(this.root, { withFileTypes: true }).filter((one) => one.isDirectory()).flatMap(({ name: project }) => {
      if (!existsSync(this.store(project))) return [];
      return readdirSync(this.home(project), { withFileTypes: true })
        .filter((one) => one.isDirectory() && /^[TP]\d+$/.test(one.name) && existsSync(this.index(project, one.name)))
        .map((one) => ({ project, name: one.name }));
    });
  }

  /** Forgets old snapshots. Runs only while nobody works. */
  async tidy(project: string, now = Date.now()): Promise<void> {
    if (!existsSync(join(this.store(project), 'info', 'attributes'))) return;
    const refs = (await this.line(this.in(project, 'for-each-ref', '--format=%(refname)', 'refs/office/before'))).split('\n').filter(Boolean);
    const old = refs.filter((ref) => Number(ref.split('/')[3]) < now / 1000 - KEEP);
    for (const ref of old) await this.run(this.in(project, 'update-ref', '-d', ref));
    if (old.length) await this.run(this.in(project, 'gc', '--quiet'));
  }

  // ---------------------------------------------------------------- joining

  /** Joins two states outside every folder. Nothing on disk changes. */
  async merge(project: string, name: string, base: string, folder: string, work: string): Promise<Merged> {
    // these names stand beside the marks of a clash
    await this.keep(project, `${name}/project`, folder);
    await this.keep(project, `${name}/task`, work);
    try {
      const { code, out } = await this.run(this.in(project, 'merge-tree', '--write-tree', '--no-messages', '--name-only', '-z', `--merge-base=${base}`, `office/${name}/project`, `office/${name}/task`), { fine: [0, 1] });
      const [tree, ...clashes] = out.toString('utf8').split('\0').filter(Boolean);
      return { tree: tree!, clashes: code ? [...new Set(clashes)] : [] };
    } finally {
      for (const kind of ['project', 'task']) await this.run(this.in(project, 'update-ref', '-d', `refs/office/${name}/${kind}`));
    }
  }

  /** What must be written to get from one state to the other. */
  async steps(project: string, from: string, to: string): Promise<FileStep[]> {
    const parts = await this.list(this.in(project, 'diff-tree', '-r', '-z', '--no-renames', '--raw', from, to));
    const steps: FileStep[] = [];
    for (let i = 0; i + 1 < parts.length; i += 2) {
      const [, , was, is] = parts[i]!.split(' ');
      const blob = (oid: string): string | null => (/^0+$/.test(oid) ? null : oid);
      steps.push({ path: parts[i + 1]!, from: blob(was!), to: blob(is!) });
    }
    return steps;
  }

  /** The changes in some files as text, for whoever must bring two sides together. */
  async patch(project: string, from: string, to: string, path: string): Promise<string> {
    return (await this.line(this.in(project, 'diff', '--no-color', '--no-ext-diff', '--no-textconv', '--no-renames', from, to, '--', `:(literal)${path}`))).split('\n').slice(4).join('\n');
  }

  private async blobs(project: string, oids: string[]): Promise<Map<string, Buffer>> {
    const wanted = [...new Set(oids)];
    const found = new Map<string, Buffer>();
    if (!wanted.length) return found;
    const { out } = await this.run(this.in(project, 'cat-file', '--batch'), { input: `${wanted.join('\n')}\n` });
    let at = 0;
    for (const oid of wanted) {
      const end = out.indexOf(10, at);
      const size = Number(out.subarray(at, end).toString('latin1').split(' ')[2]);
      if (!Number.isInteger(size)) throw new Error(`The office's copy of a file is missing (${oid}).`);
      found.set(oid, out.subarray(end + 1, end + 1 + size));
      at = end + 1 + size + 1;
    }
    return found;
  }

  /**
   * Writes all files or none. The same call also ends what a crash cut off: whatever already has its new content counts as written.
   * `changed`: somebody else changed one of the files, or holds it open; everything is as it was.
   * `half`: it could not be taken back either, for now. Call it again.
   */
  async write(project: string, folder: string, steps: FileStep[], again = false, before: (path: string) => void = () => {}): Promise<'done' | 'changed' | 'half'> {
    // what goes away goes first, so that a name can change only its letters' case and a file can become a folder
    const order = [...steps.filter((one) => one.to === null), ...steps.filter((one) => one.to !== null)];
    for (const { path } of order) if (!isInside(folder, join(folder, path)) || path.split('/').includes('.git')) throw new Error(`"${path}" leads out of the project.`);
    const data = await this.blobs(project, order.flatMap((one) => [one.from, one.to]).filter((one) => one !== null));
    if (again) for (const { path } of order) if (isFile(`${join(folder, path)}${NEW}`)) unlinkSync(`${join(folder, path)}${NEW}`);
    const state = (step: FileStep): 'old' | 'new' | 'other' => {
      const now = hashAt(join(folder, step.path));
      return now === step.to ? 'new' : now === step.from ? 'old' : 'other';
    };
    const goes = new Set(order.filter((one) => one.to === null).map((one) => one.path.toLowerCase()));
    // a new name that differs from an old one only in case is free once the old one is gone
    const ready = order.every((step) => { const now = state(step); return now === 'old' || (again && now === 'new') || (step.from === null && goes.has(step.path.toLowerCase())); });
    let fine = ready;
    const written: FileStep[] = [];
    for (const [i, step] of order.entries()) {
      if (!fine) break;
      if (i % 20 === 19) await new Promise((next) => setImmediate(next));
      before(step.path);
      const now = state(step);
      if (now === 'new' && again) { written.push(step); continue; }
      fine = now === 'old' && put(folder, step.path, step.from, step.to === null ? null : data.get(step.to)!);
      if (fine) written.push(step);
    }
    if (fine) return 'done';
    // after a crash we no longer know who wrote what, but the content tells
    const back = again ? order.filter((step) => state(step) === 'new') : written;
    let clean = true;
    for (const step of back.toReversed()) {
      // someone went on with a file we wrote; theirs stays, and the next join takes both together
      if (state(step) !== 'new') continue;
      clean = put(folder, step.path, step.to, step.from === null ? null : data.get(step.from)!) && clean;
    }
    return clean ? 'changed' : 'half';
  }
}

/** The settings of a repository of ours. Written in one go, the attributes last: with them it is complete. */
function settle(git: string): void {
  const config = join(git, 'config');
  writeFileSync(config, `${readFileSync(config, 'utf8')}[core]
\tautocrlf = false
\tsafecrlf = false
\tlongpaths = true
\tfileMode = false
\tsymlinks = false
\tlogAllRefUpdates = false
[gc]
\tauto = 0
\tpruneExpire = 14.days.ago
[commit]
\tgpgSign = false
`);
  mkdirSync(join(git, 'info'), { recursive: true });
  writeFileSync(join(git, 'info', 'attributes'), EXACT);
}

/** Packages that lead back into the project: a copy would test the project's files instead of its own. */
export function linkedPackages(folder: string): boolean {
  if (existsSync(join(folder, 'pnpm-workspace.yaml'))) return true;
  try { return Boolean((JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as { workspaces?: unknown }).workspaces); } catch { return false; }
}

const isLink = (path: string): boolean => { try { return lstatSync(path).isSymbolicLink(); } catch { return false; } };
const isFile = (path: string): boolean => { try { return statSync(path).isFile(); } catch { return false; } };

/** The Git name of a file's content; null when there is no file with exactly this name. Windows would also find it in other letters. */
function hashAt(path: string): string | null {
  try {
    if (!readdirSync(dirname(path)).includes(basename(path))) return null;
    if (!lstatSync(path).isFile()) return 'no file';
    const data = readFileSync(path);
    return createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');
  } catch (error) {
    return ['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '') ? null : 'closed';
  }
}

/** Gives a file its new content in one step, right after a last look at it. False when it is not as expected or cannot be changed. */
function put(folder: string, path: string, expected: string | null, data: Buffer | null): boolean {
  const full = join(folder, path);
  try {
    if (data === null) {
      if (hashAt(full) !== expected) return false;
      unlinkSync(full);
      for (let above = dirname(full); resolve(above) !== resolve(folder); above = dirname(above)) {
        try { rmdirSync(above); } catch { break; }
      }
      return true;
    }
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(`${full}${NEW}`, data);
    if (hashAt(full) !== expected) { unlinkSync(`${full}${NEW}`); return false; }
    renameSync(`${full}${NEW}`, full);
    return true;
  } catch {
    try { unlinkSync(`${full}${NEW}`); } catch { /* was not made */ }
    return false;
  }
}

/**
 * Removes a folder of ours. Links go first and only as links; a folder whose real place is somewhere else is never entered.
 * Nothing at all is removed while a link is left.
 */
export async function removeTree(home: string, folder: string): Promise<void> {
  if (dirname(resolve(folder)) !== resolve(home)) throw new Error('This folder is not ours to remove.');
  if (!existsSync(folder) && !isLink(folder)) return;
  if (isLink(folder)) { unlinkSync(folder); return; }
  const real = realpathSync.native(folder);
  const walk = (at: string, each: (path: string, kind: 'link' | 'file' | 'folder') => void): void => {
    // a mount point need not look like a link, but it is really somewhere else
    if (realpathSync.native(at).toLowerCase() !== (at === folder ? real : join(real, at.slice(folder.length))).toLowerCase()) throw new Error(`"${at}" leads out of the copy.`);
    for (const entry of readdirSync(at)) {
      const path = join(at, entry);
      if (isLink(path)) each(path, 'link');
      else if (lstatSync(path).isDirectory()) { walk(path, each); each(path, 'folder'); }
      else each(path, 'file');
    }
  };
  for (let tries = 0; ; tries++) {
    try {
      walk(folder, (path, kind) => { if (kind === 'link') try { unlinkSync(path); } catch { rmdirSync(path); } });
      walk(folder, (path, kind) => { if (kind === 'link') throw new Error(`The link "${path}" could not be taken out.`); });
      walk(folder, (path, kind) => { if (kind === 'folder') rmdirSync(path); else if (kind === 'file') { try { unlinkSync(path); } catch { /* read-only */ chmodSync(path, 0o666); unlinkSync(path); } } else throw new Error(`"${path}" became a link.`); });
      rmdirSync(folder);
      return;
    } catch (error) {
      // a program that just ended may still hold the folder for a moment
      if (tries >= 20 || !['EBUSY', 'EPERM', 'ENOTEMPTY', 'EACCES'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
      await new Promise((next) => setTimeout(next, 250));
    }
  }
}
