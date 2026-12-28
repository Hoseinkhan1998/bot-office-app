// The branch a project's folder is on, and switching to another one. This only reads and switches: nothing of the repository is
// made, deleted, joined or committed here, except the local branch that follows one of the server.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { dirname, join, parse, resolve } from 'node:path';
import type { BranchList } from '../shared/engine-types';
import { Problem, type ProblemCode } from '../shared/problem';
import { findGit, gitNow, runGit, type Answer, type Call } from './git';
import { isInside } from './paths';

/** Where a repository lies: its working folder, the `.git` of that folder, and the one all its working folders share. */
export interface Repo { top: string; own: string; common: string }
/** `name`: the branch, or a short commit when there is none. */
export interface Head { name: string; detached: boolean; /** What `HEAD` stands on, whole. */ at: string }

const read = (path: string): string | null => { try { return readFileSync(path, 'utf8').trim(); } catch { return null; } };
/** Reading that does not hold the engine, however long the place takes. */
export interface Files { text(path: string): Promise<string | null>; isFolder(path: string): Promise<boolean | null> }
const FILES: Files = {
  text: (path) => readFile(path, 'utf8').then((words) => words.trim(), () => null),
  isFolder: (path) => stat(path).then((one) => one.isDirectory(), () => null),
};
const COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const HEADS = 'refs/heads/';

/** The repository this folder lies in, by its files alone: a `.git` that is a folder, or a file that says where the real one is. */
export async function repoOf(folder: string, files: Files = FILES): Promise<Repo | null> {
  for (let top = resolve(folder); ; top = dirname(top)) {
    const at = join(top, '.git');
    const there = await files.isFolder(at);
    const link = there === false ? /^gitdir:\s*(.+)$/m.exec((await files.text(at)) ?? '')?.[1]?.trim() : undefined;
    const own = there ? at : link ? resolve(top, link) : null;
    if (own && (await files.isFolder(join(own, 'HEAD'))) === false) {
      const shared = await files.text(join(own, 'commondir'));
      return { top, own, common: shared ? resolve(own, shared) : own };
    }
    if (dirname(top) === top) return null;
  }
}

/** Read from the one small file that says it. */
export const headOf = ({ own }: Pick<Repo, 'own'>): Head | null => headFrom(read(join(own, 'HEAD')));
function headFrom(head: string | null): Head | null {
  if (!head) return null;
  const ref = /^ref:\s*(.+)$/.exec(head)?.[1];
  if (ref) return { name: ref.startsWith(HEADS) ? ref.slice(HEADS.length) : ref, detached: false, at: ref };
  return COMMIT.test(head) ? { name: head.slice(0, 7), detached: true, at: head } : null;
}

/** The commit it stands on, also by files alone. Null for a branch without a commit, or when only Git could tell. */
export function commitOf({ own, common }: Repo, { at, detached }: Head): string | null {
  if (detached) return at;
  const loose = read(join(own, at)) ?? read(join(common, at));
  if (loose) return COMMIT.test(loose) ? loose : null;
  const packed = read(join(common, 'packed-refs'))?.split('\n').find((line) => line.endsWith(` ${at}`))?.split(' ')[0];
  return packed && COMMIT.test(packed) ? packed : null;
}

/** Settings that name a program which a switch, or what it starts, would run. */
const PROGRAMS = /^(?:filter\..*\.(?:clean|smudge|process)|hook\..*\.command|lfs\.(?:customtransfer\..*\.path|extension\..*\.(?:clean|smudge)|standalonetransferagent))$/i;
/** Programs for the way to a server. They only matter to Git LFS, and the user's own ones do. */
const WAYS = /^(?:core\.(?:sshcommand|askpass|gitproxy)|credential\.(?:.*\.)?helper)$/i;
/** So long may a switch take, and so long everything that only reads. */
const SWITCH = 300_000;
const READ = 20_000;
/** The look every second waits so long for a drive. One that took longer twice in a row is left alone for ten times that, at most half a minute; once may only be a busy computer. */
const GLANCE = 1000;
const REST = 30_000;
/** Readings that hang hold a thread of Node each, and it has four. */
const STUCK = 2;
/** Names that mean something else to Git than a branch, however they are written. */
const TAKEN = new Set(['-', '@']);

type Settings = { scope: string; key: string; value: string }[];

/** Why Git did not switch, from its own words. `files` are the ones it named. */
export function refusal(words: string): { code: ProblemCode; files: string[] } {
  const files = words.split('\n').filter((line) => line.startsWith('\t')).map((line) => line.trim());
  const code = ((): ProblemCode => {
    if (/untracked working tree files? would be|would lose untracked files/i.test(words)) return 'branch-untracked';
    if (/local changes to the following files|not uptodate|Your local changes/i.test(words)) return 'branch-changes';
    if (/cannot switch branch while|resolve your current index|needs merge|unmerged/i.test(words)) return 'branch-merging';
    if (/already (?:used by worktree|checked out)/i.test(words)) return 'branch-elsewhere';
    if (/dubious ownership/i.test(words)) return 'branch-owner';
    if (/No space left|disk (?:is )?full|not enough space/i.test(words)) return 'branch-disk';
    if (/\.lock'?:? File exists|Another git process/i.test(words)) return 'branch-lock';
    if (/unable to unlink|Permission denied|unable to create file|could not (?:open|write)|Device or resource busy/i.test(words)) return 'branch-held';
    if (/lazy fetching disabled|promisor|unable to read (?:tree|sha1)|bad object|missing blob/i.test(words)) return 'branch-missing';
    return 'branch-failed';
  })();
  const place = /already (?:used by worktree|checked out) at '([^']+)'/i.exec(words)?.[1];
  return { code, files: place ? [place] : files };
}

export class Branches {
  private git: string | null = null;
  private looked = 0;
  /** Where a folder's repository is, and whether that one keeps the folder out. Looked for again now and then. */
  private readonly known = new Map<string, { repo: Repo | null; at: number }>();

  private readonly last = new Map<string, Head | null>();
  private readonly newest = new Map<string, number>();
  private order = 0;
  /** Every drive or share by itself: how many questions are open for longer than a glance, and until when it is left alone. */
  private readonly drives = new Map<string, { waits: number; rests: number; slow: number; known: boolean }>();

  constructor(private readonly files: Files = FILES) {}

  /**
   * The same for the look every second: never waits long, and asks a slow drive rarely and one thing at a time. Undefined when
   * there is no answer yet.
   */
  async glance(folder: string): Promise<Head | null | undefined> {
    const root = parse(resolve(folder)).root.toLowerCase();
    const drive = this.drives.get(root) ?? { waits: 0, rests: 0, slow: 0, known: false };
    this.drives.set(root, drive);
    const stuck = [...this.drives.values()].filter((one) => one.waits).length;
    if (drive.waits || performance.now() < drive.rests || ((!drive.known || drive.slow > 0) && stuck >= STUCK)) return this.last.get(folder);
    const began = performance.now();
    let took = 0, usual = Infinity, over = false, counted = false;
    // the same question to the drive the office itself lies on: when that takes long too, the computer is busy and not the drive slow
    void this.files.isFolder(process.execPath).then(() => { usual = performance.now() - began; });
    // only the drive is measured, not how long Git takes to start
    const work = this.files.isFolder(folder).then(() => { took = performance.now() - began; return this.look(folder); }).catch(() => null).finally(() => {
      over = true;
      if (counted) drive.waits--;
      drive.known = true;
      drive.slow = took > GLANCE && usual < took / 4 ? drive.slow + 1 : 0;
      if (drive.slow > 1) drive.rests = performance.now() + Math.min(REST, took * 10);
    });
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<'late'>((done) => { timer = setTimeout(() => done('late'), GLANCE); });
    const answer = await Promise.race([work, late]);
    clearTimeout(timer);
    if (answer !== 'late') return answer;
    if (!over) { counted = true; drive.waits++; }
    return this.last.get(folder);
  }

  /** Git may be installed while the office runs. */
  private exe(): string | null {
    if (!this.looked || (!this.git && performance.now() - this.looked > 10_000)) { this.looked = performance.now(); this.git = findGit(); }
    return this.git;
  }

  private run(args: string[], call: Call = {}): Promise<Answer> {
    return runGit(this.git!, args, { limit: READ, ...call });
  }

  /** The branch of a folder now; null without Git, without a repository, or where the repository around it ignores the folder. */
  async look(folder: string): Promise<Head | null> {
    const mine = ++this.order;
    if (!this.exe()) return null;
    const old = this.known.get(folder);
    // a repository may be made here at any moment
    const own = old && old.repo?.top !== resolve(folder) && (await this.files.isFolder(join(folder, '.git'))) !== null;
    if (!old || own || performance.now() - old.at > 10_000 || (old.repo && (await this.files.isFolder(join(old.repo.own, 'HEAD'))) !== false)) {
      let repo = await repoOf(folder, this.files);
      if (repo && repo.top !== resolve(folder)) {
        const same = old?.repo?.own === repo.own;
        if (!same && (await this.run(['check-ignore', '-q', '.'], { cwd: folder }).catch(() => null))?.code === 0) repo = null;
      }
      this.known.set(folder, { repo, at: performance.now() });
    }
    const repo = this.repo(folder);
    const head = repo && headFrom(await this.files.text(join(repo.own, 'HEAD')));
    // one that began earlier and took longer knows less
    if (mine < (this.newest.get(folder) ?? 0)) return this.last.get(folder) ?? null;
    this.newest.set(folder, mine);
    this.last.set(folder, head);
    return head;
  }

  /** The same from what is known of the place already, for a moment that cannot wait. */
  now(folder: string): Head | null {
    const repo = this.repo(folder), drive = this.drives.get(parse(resolve(folder)).root.toLowerCase());
    if (drive && (drive.waits || drive.slow > 0)) return this.last.get(folder) ?? null;
    return repo && headOf(repo);
  }

  repo(folder: string): Repo | null { return this.known.get(folder)?.repo ?? null; }

  private async settings(top: string): Promise<Settings> {
    const { code, out, err } = await this.run(['config', '--show-scope', '--list', '-z'], { cwd: top });
    if (code !== 0) this.refuse(err);
    const parts = out.toString('utf8').split('\0');
    const found: Settings = [];
    for (let i = 0; i + 1 < parts.length; i += 2) {
      const [key = '', ...value] = parts[i + 1]!.split('\n');
      found.push({ scope: parts[i]!, key, value: value.join('\n') });
    }
    return found;
  }

  /**
   * What has to stand before every command that may write files or compare them. Throws when the repository's own settings name
   * a program that would start, or lead somewhere else: whoever wrote them, it was not the user of this computer for sure.
   */
  private async guard({ top }: Repo): Promise<string[]> {
    // both only read; on a busy computer every start of Git takes long, so they do not wait for each other
    const asked = this.run(['rev-parse', '--show-toplevel'], { cwd: top });
    asked.catch(() => {});
    const all = await this.settings(top);
    const theirs = all.filter(({ scope }) => scope === 'local' || scope === 'worktree');
    const program = theirs.find(({ key, value }) => PROGRAMS.test(key) && value.trim());
    if (program) throw new Problem('branch-program', `${program.key}=${program.value}`);
    const { code, out, err } = await asked;
    if (code !== 0) this.refuse(err);
    const real = (path: string): string => realpathSync.native(path).toLowerCase();
    if (real(out.toString('utf8').trim()) !== real(top)) throw new Problem('branch-outside', `core.worktree: ${out.toString('utf8').trim()}`);
    const ways = [...new Set(theirs.filter(({ key }) => WAYS.test(key)).map(({ key }) => key))].flatMap((key) => {
      const own = all.filter((one) => one.key === key && !theirs.includes(one)).map(({ value }) => `${key}=${value}`);
      return key.toLowerCase().startsWith('credential.') ? [`${key}=`, ...own] : own.length ? own.slice(-1) : [`${key}=${/sshcommand/i.test(key) ? 'ssh' : ''}`];
    });
    const hooks = all.filter(({ key }) => /^hook\..*\.command$/i.test(key)).map(({ key }) => `${key.replace(/command$/i, 'enabled')}=false`);
    return ['submodule.recurse=false', 'core.protectNTFS=true', 'core.protectHFS=true', ...ways, ...hooks];
  }

  private refuse(words: string): never {
    const { code, files } = refusal(words);
    throw new Problem(code, words, { files: files.slice(0, 5).join('\n'), more: Math.max(0, files.length - 5) });
  }

  /** Files that are not as in the last commit, by Git's own reading. */
  private async changes(repo: Repo, set: string[]): Promise<string[] | null> {
    const { code, out } = await this.run(['status', '--porcelain=v1', '-z', '--no-renames', '--ignore-submodules=all'], { cwd: repo.top, set });
    return code === 0 ? out.toString('utf8').split('\0').filter(Boolean) : null;
  }

  /** Every branch this computer knows, the newest first. */
  async list(folder: string): Promise<BranchList> {
    const repo = await this.found(folder);
    // what goes along is only nice to know
    const changed = this.guard(repo).then((set) => this.changes(repo, set)).catch(() => null);
    return { ...(await this.refs(repo)), changed: (await changed)?.length ?? 0 };
  }

  private async found(folder: string): Promise<Repo> {
    const head = await this.look(folder), repo = this.repo(folder);
    if (!head || !repo) throw new Problem('branch-gone', 'There is no repository here.');
    return repo;
  }

  private async refs(repo: Repo): Promise<Omit<BranchList, 'changed'>> {
    const known = this.run(['remote'], { cwd: repo.top });
    known.catch(() => {});
    const { code, out, err } = await this.run(['for-each-ref', '--sort=-committerdate', '--format=%(refname)%00%(committerdate:unix)%00%(symref)', 'refs/heads', 'refs/remotes'], { cwd: repo.top });
    // nothing was to be changed here, so these are not the words of a switch
    if (code !== 0) { const why = refusal(err).code; throw new Problem(why === 'branch-failed' ? 'branch-unread' : why, err); }
    const remotes = (await known).out.toString('utf8').split('\n').filter(Boolean).sort((a, b) => b.length - a.length);
    const all = out.toString('utf8').split('\n').filter(Boolean).map((line) => { const [ref = '', at = '', link = ''] = line.split('\0'); return { ref, at: Number(at) * 1000, link }; });
    const local = all.filter(({ ref }) => ref.startsWith(HEADS)).map(({ ref, at }) => ({ ref, name: ref.slice(HEADS.length), at }));
    const names = new Set(local.map(({ name }) => name));
    const remote = all.filter(({ ref, link }) => ref.startsWith('refs/remotes/') && !link).flatMap(({ ref, at }) => {
      const whole = ref.slice('refs/remotes/'.length);
      const from = remotes.find((one) => whole.startsWith(`${one}/`)) ?? whole.split('/')[0]!;
      const name = whole.slice(from.length + 1);
      return !name || names.has(name) ? [] : [{ ref, name, from, at }];
    });
    return { local, remote };
  }

  /** Switches to a branch of the list. Git refuses whatever would lose something; nothing here makes it do otherwise. */
  async switch(folder: string, ref: string): Promise<void> {
    const repo = await this.found(folder);
    const guarded = this.guard(repo);
    guarded.catch(() => {});
    const list = await this.refs(repo);
    const local = list.local.find((one) => one.ref === ref), remote = list.remote.find((one) => one.ref === ref);
    const target = local ?? remote;
    if (!target) throw new Problem('branch-gone', `There is no branch ${ref} any more.`);
    if (TAKEN.has(target.name) || (remote && target.name.startsWith('-'))) throw new Problem('branch-name', `Git takes "${target.name}" for something else than a branch.`);
    const set = await guarded;
    const before = await this.changes(repo, set), stood = headOf(repo)?.at;
    const args = ['switch', '--no-overwrite-ignore', '--no-guess', '--no-recurse-submodules', '--no-progress', ...(remote ? ['--track', '-c', target.name, ref] : ['--end-of-options', target.name])];
    const { code, err, late } = await this.run(args, { cwd: repo.top, set, limit: SWITCH });
    // what is true now, whatever it said
    const now = headOf(repo)?.at;
    if (now === `${HEADS}${target.name}` && code === 0) return;
    const after = await this.changes(repo, set).catch(() => null);
    const half = now === stood && before && after ? after.filter((one) => !before.includes(one)).map((one) => one.slice(3)) : [];
    if (half.length || now !== stood) throw new Problem('branch-half', err || (late ? 'It took too long.' : `Git ended with code ${code}.`), { files: half.slice(0, 5).join('\n'), more: Math.max(0, half.length - 5), branch: headOf(repo)?.name ?? '' });
    if (late) throw new Problem('branch-time', err || 'It took too long.');
    this.refuse(err || `Git ended with code ${code}.`);
  }

  /**
   * Of files that are different now, those that only a change of the branch made so: nobody's work. `was` and `is` are commits.
   * Null when Git cannot say it. Without waiting, because the end of a turn is one step.
   */
  switched(folder: string, was: string, is: string, paths: string[]): Set<string> | null {
    const repo = this.repo(folder);
    if (!repo || !this.git) return null;
    const { code, out } = gitNow(this.git, ['diff-tree', '-r', '-z', '--no-renames', '--no-commit-id', '--relative', was, is], folder);
    if (code !== 0) return null;
    const wanted = new Set(paths), other = new Map<string, string>(), found = new Set<string>();
    const parts = out.toString('utf8').split('\0');
    for (let i = 0; i + 1 < parts.length; i += 2) {
      const path = parts[i + 1]!, blob = parts[i]!.split(' ')[3]!;
      if (!wanted.has(path)) continue;
      const full = join(folder, path);
      const bytes = isInside(folder, full) && existsSync(full) && statSync(full).isFile() ? readFileSync(full) : null;
      if (/^0+$/.test(blob)) { if (!bytes) found.add(path); continue; }
      if (!bytes) continue;
      // Git may have written it with the line ends of this computer
      if ([bytes, Buffer.from(bytes.toString('latin1').replaceAll('\r\n', '\n'), 'latin1')].some((one) => blobOf(one, blob.length) === blob)) found.add(path);
      else other.set(path, `${blob} ${createHash('sha256').update(bytes).digest('hex')}`);
    }
    // a file of Git LFS stands in the repository as a small text with the sum of the real one
    for (const [path, both] of other) {
      const [blob, sum] = both.split(' ') as [string, string];
      const text = gitNow(this.git, ['cat-file', '-p', blob], folder).out.subarray(0, 400).toString('utf8');
      if (text.startsWith('version https://git-lfs') && text.includes(`oid sha256:${sum}`)) found.add(path);
    }
    return found;
  }
}

const blobOf = (bytes: Buffer, length: number): string => createHash(length === 64 ? 'sha256' : 'sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
