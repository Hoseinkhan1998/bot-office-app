// Finds the skills and commands that already lie on this computer, reads them and never changes or starts anything of them.
import { createHash } from 'node:crypto';
import type { Dirent } from 'node:fs';
import { lstat, open, readdir, readFile, realpath, stat } from 'node:fs/promises';
import { join, relative } from 'node:path';
import type { Skill, SkillList, SkillOrigin, SkillPlugin } from '../shared/engine-types';
import { isInside } from './paths';

/** So much of a file is read to know its name and description. */
const HEAD = 16_384;
/** Largest text a person gets from a skill at once, in letters. */
export const MOST_SKILL = 60_000;
const MOST_FILES = 200;
const AT_ONCE = 48;
/** Where skills lie, seen from the project or from the user's folder. */
const PLACES: { path: string; origin: SkillOrigin }[] = [
  { path: '.claude/skills', origin: 'claude' }, { path: '.agents/skills', origin: 'agents' }, { path: '.codex/skills', origin: 'codex' },
  { path: '.gemini/skills', origin: 'gemini' }, { path: '.gemini/config/skills', origin: 'gemini' },
];

/** What a scan knows of one skill; the text itself is read only when somebody wants it. */
export interface Found extends Skill {
  /** The text file. */
  file: string;
  /** Its folder with everything the skill refers to; null for a command, which is a single file. */
  folder: string | null;
}
interface Head { name: string; description: string; hash: string }
interface Wish { file: string; folder: string | null; origin: SkillOrigin; plugin?: string; fallback: string; project: boolean }

const hash = (text: string): string => createHash('sha1').update(text).digest('hex').slice(0, 20);
const list = async (folder: string): Promise<Dirent[]> => readdir(folder, { withFileTypes: true }).catch(() => []);

async function many<T, R>(all: T[], work: (one: T) => Promise<R>): Promise<R[]> {
  const done: R[] = new Array<R>(all.length);
  let at = 0;
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, all.length) }, async () => { while (at < all.length) { const i = at++; done[i] = await work(all[i]!); } }));
  return done;
}

const bare = (value: string): string => {
  const text = value.trim();
  if (/^".*"$/s.test(text)) { try { return JSON.parse(text) as string; } catch { return text.slice(1, -1); } }
  return /^'.*'$/s.test(text) ? text.slice(1, -1).replaceAll("''", "'") : text.replace(/\s+#.*$/, '');
};

/** Name and description from the head of a skill; null when there is nothing that could be read as one. Only the two plain fields of YAML it needs. */
export function headOf(text: string, fallback: string): Omit<Head, 'hash'> | null {
  if (text.includes('\0') || text.includes('\ufffd')) return null;
  const clean = text.replace(/^\ufeff/, '').replaceAll('\r\n', '\n');
  const fields: Record<string, string> = {};
  let body = clean;
  if (/^---[ \t]*\n/.test(clean)) {
    const end = /\n---[ \t]*(?:\n|$)/.exec(clean.slice(3));
    if (!end) return null;
    const lines = clean.slice(4, end.index + 4).split('\n');
    body = clean.slice(3 + end.index + end[0].length);
    for (let i = 0; i < lines.length; i++) {
      const field = /^(name|description):(.*)$/.exec(lines[i]!);
      if (!field) continue;
      let value = field[2]!.trim();
      const more: string[] = [];
      while (i + 1 < lines.length && (/^\s+\S/.test(lines[i + 1]!) || (more.length > 0 && !lines[i + 1]!.trim()))) more.push(lines[++i]!.trim());
      if (/^[>|][+-]?\d?$/.test(value)) value = more.join(' ');
      else if (more.length) value = bare(`${value} ${more.join(' ')}`);
      else value = bare(value);
      fields[field[1]!] = value;
    }
  }
  const single = (value: string, most: number): string => value.replace(/\s+/g, ' ').trim().slice(0, most);
  const first = body.split('\n').map((line) => line.replace(/^#+\s*/, '').trim()).find(Boolean) ?? '';
  const name = single(fields['name'] || fallback, 100);
  const description = single(fields['description'] || first, 1000);
  return name && description ? { name, description } : null;
}

const parsed = async (file: string): Promise<Record<string, unknown>> => {
  try { const value = JSON.parse(await readFile(file, 'utf8')) as unknown; return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}; } catch { return {}; }
};

/** Plugins a Codex settings file names as switched on. Only these lines of the file are looked at. */
export function codexPlugins(toml: string): string[] {
  const on: string[] = [];
  let name: string | null = null;
  for (const line of toml.split(/\r?\n/)) {
    const head = /^\s*\[(.+)\]\s*(?:#.*)?$/.exec(line);
    if (head) { name = /^plugins\.(?:"([^"]+)"|'([^']+)')$/.exec(head[1]!.trim())?.slice(1).find(Boolean) ?? null; continue; }
    if (name && /^\s*enabled\s*=\s*true\b/.test(line)) on.push(name);
  }
  return on;
}

/** The newest of several versions of one plugin that lie beside each other. */
const newest = (names: string[]): string | undefined => names.toSorted((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1);

export class Skills {
  private readonly heads = new Map<string, { mark: string; head: Head | null }>();
  /** By project; the user's own under ''. */
  private readonly known = new Map<string, Found[]>();
  private running: { project: string; work: Promise<SkillList> } | null = null;

  constructor(private readonly home: string) {}

  /** Everything found at the last look. */
  last(project: string): Found[] | undefined { return this.known.get(project); }

  /** Looks again. Files that did not change since are not read a second time. */
  async scan(project: string | null): Promise<SkillList> {
    const key = project ?? '';
    if (this.running?.project === key) return this.running.work;
    const work = this.look(project).finally(() => { if (this.running?.work === work) this.running = null; });
    this.running = { project: key, work };
    return work;
  }

  private async look(project: string | null): Promise<SkillList> {
    const wishes: Wish[] = [];
    const folders = async (root: string, origin: SkillOrigin, own: { plugin?: string; project?: string } = {}): Promise<void> => {
      const entries = await list(root);
      const real = entries.length ? await realpath(root).catch(() => root) : root;
      wishes.push(...(await many(entries.filter((one) => !one.isFile() && !one.name.startsWith('.')), async (one): Promise<Wish | null> => {
        // only a link has to be followed
        const folder = one.isDirectory() ? join(real, one.name) : await realpath(join(root, one.name)).catch(() => null);
        // a folder of the project that leads out of it is not the project's
        if (!folder || (own.project && !isInside(own.project, folder))) return null;
        return { file: join(folder, 'SKILL.md'), folder, origin, fallback: one.name, project: own.project !== undefined, ...(own.plugin && { plugin: own.plugin }) };
      })).filter((one) => one !== null));
    };
    const commands = async (root: string, origin: SkillOrigin, plugin?: string): Promise<void> => {
      for (const one of await list(root)) if (one.isFile() && one.name.endsWith('.md')) wishes.push({ file: join(root, one.name), folder: null, origin, fallback: one.name.slice(0, -3), project: false, ...(plugin && { plugin }) });
    };
    for (const { path, origin } of PLACES) await folders(join(this.home, path), origin);
    await commands(join(this.home, '.claude/commands'), 'commands');
    const plugins = await this.plugins(project);
    for (const { name, folder, tool } of plugins) { await folders(join(folder, 'skills'), tool, { plugin: name }); await commands(join(folder, 'commands'), tool, name); }
    if (project) for (const { path } of PLACES) await folders(join(project, path), 'project', { project });

    let broken = 0;
    const read = await many(wishes, async (wish) => ({ wish, head: await this.head(wish) }));
    const once = new Map<string, Found>();
    for (const { wish, head } of read) {
      if (head === undefined) continue;
      if (!head) { broken++; continue; }
      const same = once.get(`${head.name.toLowerCase()} ${head.hash}`);
      if (same) { if (!same.also.includes(wish.origin) && same.origin !== wish.origin) same.also.push(wish.origin); continue; }
      once.set(`${head.name.toLowerCase()} ${head.hash}`, {
        // a text of the project that was changed is another one, and nobody has allowed it yet
        id: `S${hash(wish.project ? `${wish.file.toLowerCase()} ${head.hash}` : wish.file.toLowerCase())}`,
        name: head.name, description: head.description, origin: wish.origin, also: [], file: wish.file, folder: wish.folder, on: !wish.project, ...(wish.plugin && { plugin: wish.plugin }),
      });
    }
    const found = [...once.values()].sort((a, b) => a.name.localeCompare(b.name));
    this.known.set(project ?? '', found);
    return { skills: found, broken, plugins: plugins.map(({ name, tool, left }) => ({ name, tool, left })) };
  }

  /** Undefined: there is no such file. Null: there is one and nobody can read it as a skill. */
  private async head({ file, folder, fallback }: Wish): Promise<Head | null | undefined> {
    let info = await lstat(file).catch(() => null);
    if (info?.isSymbolicLink()) {
      if (folder && !isInside(folder, file)) return null;
      info = await stat(file).catch(() => null);
    }
    if (!info?.isFile()) return undefined;
    const mark = `${info.size}:${info.mtimeMs}`;
    const old = this.heads.get(file);
    if (old?.mark === mark) return old.head;
    let head: Head | null = null;
    try {
      const handle = await open(file, 'r');
      try {
        const { buffer, bytesRead } = await handle.read(Buffer.alloc(Math.min(HEAD, info.size)), 0, Math.min(HEAD, info.size), 0);
        // a letter that was cut at the end is no broken file
        const text = buffer.subarray(0, bytesRead).toString('utf8').replace(info.size > HEAD ? /\ufffd+$/ : /$^/, '');
        const said = headOf(text, fallback);
        head = said && { ...said, hash: hash(`${info.size} ${text}`) };
      } finally { await handle.close(); }
    } catch { /* it counts as broken */ }
    this.heads.set(file, { mark, head });
    return head;
  }

  /** Plugins that are installed and switched on. What only lies in the folder of a marketplace is not. */
  private async plugins(project: string | null): Promise<(SkillPlugin & { folder: string })[]> {
    const found: { name: string; tool: 'claude' | 'codex'; folder: string }[] = [];
    const installed = (await parsed(join(this.home, '.claude/plugins/installed_plugins.json')))['plugins'] as Record<string, unknown> | undefined;
    const settings = await Promise.all([this.home, ...(project ? [project] : [])].flatMap((root) => ['settings.json', ...(root === project ? ['settings.local.json'] : [])].map((name) => parsed(join(root, '.claude', name)))));
    const on = Object.assign({}, ...settings.map((one) => one['enabledPlugins'])) as Record<string, unknown>;
    // a project may switch a plugin off, and never on: what it wants to run is not the user's word
    const mine = (settings[0]!['enabledPlugins'] ?? {}) as Record<string, unknown>;
    for (const [id, entry] of Object.entries(installed ?? {})) {
      if (!mine[id] || !on[id]) continue;
      const places = (Array.isArray(entry) ? entry : [entry]) as { installPath?: unknown; scope?: unknown; projectPath?: unknown }[];
      const place = places.find((one) => typeof one?.installPath === 'string' && (!one.projectPath || (project && isInside(String(one.projectPath), project))));
      if (place) found.push({ name: id.split('@')[0]!, tool: 'claude', folder: String(place.installPath) });
    }
    const toml = await readFile(join(this.home, '.codex/config.toml'), 'utf8').catch(() => '');
    for (const id of codexPlugins(toml)) {
      const at = id.lastIndexOf('@');
      const name = id.slice(0, at), market = id.slice(at + 1);
      if (at < 1 || !/^[\w.-]+$/.test(name) || !/^[\w.-]+$/.test(market) || /^\.+$/.test(name) || /^\.+$/.test(market)) continue;
      const root = join(this.home, '.codex/plugins/cache', market, name);
      const version = newest((await list(root)).filter((one) => one.isDirectory()).map((one) => one.name));
      if (version) found.push({ name, tool: 'codex', folder: join(root, version) });
    }
    return Promise.all(found.map(async (one) => {
      const entries = new Set((await list(one.folder)).map((entry) => entry.name));
      const left = [...(entries.has('hooks') ? ['hooks' as const] : []), ...(entries.has('.mcp.json') ? ['mcp' as const] : []), ...(entries.has('agents') ? ['agents' as const] : [])];
      return { ...one, left };
    }));
  }
}

/** The text of a skill, or of a file in its folder. Links that lead out of the folder are not followed. */
export async function readSkill(skill: Found, name?: string): Promise<string> {
  let file = skill.file;
  if (name && name !== 'SKILL.md') {
    if (!skill.folder) throw new Error('This is a single command without a folder.');
    file = join(skill.folder, name);
    if (!isInside(skill.folder, file)) throw new Error(`"${name}" is not in the folder of this skill.`);
  }
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) throw new Error(`There is no file "${name ?? 'SKILL.md'}" in this skill.`);
  if (info.size > 5_000_000) throw new Error('This file is too large to read here.');
  const text = (await readFile(file, 'utf8')).replace(/^\ufeff/, '');
  if (text.includes('\0')) throw new Error('This file is no text.');
  return text.length > MOST_SKILL ? `${text.slice(0, MOST_SKILL)}\n[cut here]` : text;
}

/** The names of the files a skill brings, without its own text. */
export async function filesOf(skill: Found): Promise<string[]> {
  const files: string[] = [];
  const folders = skill.folder ? [skill.folder] : [];
  while (folders.length && files.length < MOST_FILES) {
    const current = folders.shift()!;
    for (const one of await list(current)) {
      const path = join(current, one.name);
      if (one.isDirectory()) { if (!['node_modules', '.git', '__pycache__'].includes(one.name)) folders.push(path); }
      else if (one.isFile() && path !== skill.file && files.length < MOST_FILES) files.push(relative(skill.folder!, path).replaceAll('\\', '/'));
    }
  }
  return files;
}

/** The best fits for some words: in the name first, then in the description. */
export function fits(skills: Found[], words: string, most = 8): Found[] {
  const wanted = words.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 1);
  if (!wanted.length) return [];
  const worth = (skill: Found): number => {
    const name = skill.name.toLowerCase(), about = skill.description.toLowerCase();
    return wanted.reduce((sum, word) => sum + (name.includes(word) ? 4 : 0) + (about.includes(word) ? 1 : 0), 0);
  };
  return skills.map((skill) => ({ skill, worth: worth(skill) })).filter((one) => one.worth > 0).sort((a, b) => b.worth - a.worth).slice(0, most).map((one) => one.skill);
}
