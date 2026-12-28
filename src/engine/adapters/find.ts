// Where the three tools can lie on a computer. Everything here only looks at names of files and folders, and never at a file
// that may hold a token; the made-up homes of the tests are searched by the same code as a real one.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, delimiter, dirname, join, normalize, resolve } from 'node:path';

export type Tool = 'codex' | 'antigravity' | 'claude';
/** How a program came to this computer. `copy` is the office's own; `searched` was found by looking through the drives. `editor` and `desktop` belong to another app, which also keeps them new. */
export type Kind = 'chosen' | 'copy' | 'searched' | 'path' | 'maker' | 'winget' | 'npm' | 'pnpm' | 'volta' | 'scoop' | 'nvm' | 'fnm' | 'bun' | 'editor' | 'desktop';
export interface Candidate { path: string; kind: Kind }
/** One place that was looked at, for the report as well. */
export interface Place { kind: Kind; where: string; found: string[] }
export interface World {
  env: Record<string, string | undefined>;
  home: string;
  /** Folders of PATH, the newest there are. */
  path: string[];
  arm: boolean;
}
export interface Search {
  places: Place[];
  /** Every program once, the best place first. */
  candidates: Candidate[];
  /** A package of the tool without anything that could be started. */
  old: string | null;
  /** The maker's desktop app is here. */
  app: boolean;
}

const NAMES: Record<Tool, string> = { codex: 'codex', antigravity: 'agy', claude: 'claude' };
export const WINGET: Record<Tool, string> = { codex: 'OpenAI.Codex', antigravity: 'Google.AntigravityCLI', claude: 'Anthropic.ClaudeCode' };
const PACKAGES: Partial<Record<Tool, string>> = { codex: '@openai/codex', claude: '@anthropic-ai/claude-code' };
/** Editors that take the extensions of VS Code. */
const EDITORS = ['.vscode', '.vscode-insiders', '.vscode-oss', '.cursor', '.windsurf', '.antigravity'];

const names = (folder: string): string[] => { try { return readdirSync(folder); } catch { return []; } };
const time = (path: string): number => { try { return statSync(path).mtimeMs; } catch { return 0; } };
const isFile = (path: string): boolean => { try { return statSync(path).isFile(); } catch { return false; } };

/** Files that fit a pattern below a folder. Only the pattern may have stars; the folder is taken as it is, whatever signs it has. */
export function below(base: string, pattern: string): string[] {
  let found = [base];
  for (const part of pattern.split('/')) {
    if (!part.includes('*')) { found = found.map((one) => join(one, part)); continue; }
    const fits = new RegExp(`^${part.split('*').map((one) => one.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 'i');
    found = found.flatMap((one) => names(one).filter((name) => fits.test(name)).map((name) => join(one, name)));
  }
  return found.filter(isFile);
}

/** The last version in a path, or that of the package around it. */
function versionAt(path: string): number[] {
  const inside = /^(.*[\\/]node_modules[\\/]@(?:openai|anthropic-ai)[\\/][^\\/]+)[\\/]/.exec(path)?.[1];
  let text = '';
  if (inside) try { text = String((JSON.parse(readFileSync(join(inside, 'package.json'), 'utf8')) as { version?: unknown }).version ?? ''); } catch { /* then by the path */ }
  const found = /\d+\.\d+\.\d+/.exec(text)?.[0] ?? path.match(/\d+\.\d+\.\d+/g)?.at(-1);
  return found ? found.split('.').map(Number) : [];
}
/** The newest first; what carries no version goes by its date. */
function newestFirst(paths: string[]): string[] {
  const all = paths.map((path) => ({ path, version: versionAt(path), at: time(path) }));
  return all.sort((a, b) => {
    for (let i = 0; i < 3; i++) { const by = (b.version[i] ?? -1) - (a.version[i] ?? -1); if (by) return by; }
    return b.at - a.at;
  }).map((one) => one.path);
}

/** The real programs of our packages in a `node_modules`, in every layout npm, pnpm and others make. */
function inModules(tool: Tool, modules: string, arm: boolean): string[] {
  // a computer with ARM also runs the other kind, only slower
  for (const cpu of arm ? ['arm64', 'x64'] : ['x64']) {
    const triple = `${cpu === 'arm64' ? 'aarch64' : 'x86_64'}-pc-windows-msvc`;
    const patterns = tool === 'claude' ? [
      `@anthropic-ai/claude-code/node_modules/@anthropic-ai/claude-code-win32-${cpu}/claude.exe`, `@anthropic-ai/claude-code-win32-${cpu}/claude.exe`,
      `.pnpm/@anthropic-ai+claude-code-win32-${cpu}@*/node_modules/@anthropic-ai/claude-code-win32-${cpu}/claude.exe`,
    ] : tool === 'codex' ? ['bin', 'codex'].flatMap((folder) => [
      `@openai/codex/node_modules/@openai/codex-win32-${cpu}/vendor/${triple}/${folder}/codex.exe`, `@openai/codex-win32-${cpu}/vendor/${triple}/${folder}/codex.exe`,
      `@openai/codex/vendor/${triple}/${folder}/codex.exe`, `.pnpm/@openai+codex*/node_modules/@openai/codex*/vendor/${triple}/${folder}/codex.exe`,
    ]) : [];
    const found = newestFirst(patterns.flatMap((one) => below(modules, one)));
    // the package puts the right one there itself, whatever the computer is
    const own = tool === 'claude' ? below(modules, '@anthropic-ai/claude-code/bin/claude.exe') : [];
    if (found.length || own.length) return [...own, ...found];
  }
  // until spring 2026 it was a script that ran with the Node of the user
  return tool === 'claude' ? [...below(modules, '@anthropic-ai/claude-code/cli.js'), ...newestFirst(below(modules, '.pnpm/@anthropic-ai+claude-code@*/node_modules/@anthropic-ai/claude-code/cli.js'))] : [];
}

/** The Node that runs a script of a package: the one beside its starter, else that of the user. Never our own. */
export function nodeFor(script: string, world: World): string | null {
  const beside = script.replace(/[\\/]node_modules[\\/].*$/, '');
  const programs = Object.entries(world.env).find(([key]) => key.toUpperCase() === 'PROGRAMFILES')?.[1] ?? 'C:\\Program Files';
  return [beside, ...world.path, join(programs, 'nodejs')].map((folder) => join(folder, 'node.exe')).find(isFile) ?? null;
}

/** Folders of modules a starter script names. The script itself is never run. */
function modulesOf(tool: Tool, folder: string): string[] {
  const own = PACKAGES[tool];
  if (!own) return [];
  const found: string[] = [join(folder, 'node_modules')];
  let text = '';
  try { text = readFileSync(join(folder, `${NAMES[tool]}.cmd`), 'utf8').slice(0, 20_000); } catch { return found; }
  const name = own.replace(/[/\\]/g, '[\\\\/]');
  for (const [, start] of text.matchAll(new RegExp(`((?:%~?dp0%?|[a-z]:)[^"'\\r\\n;]*?[\\\\/]node_modules)[\\\\/]${name}[\\\\/"']`, 'gi'))) {
    found.push(/^%/.test(start!) ? resolve(folder, start!.replace(/^%~?dp0%?[\\/]*/i, '')) : normalize(start!));
  }
  return [...new Set(found)];
}

/** The program behind what somebody pointed at. A starter script is only read, never run; null when it names no program of the tool. */
export function behind(tool: Tool, path: string, arm: boolean): string | null {
  const name = basename(path).toLowerCase();
  if (name.endsWith('.exe')) return path;
  if (name === 'cli.js' && tool === 'claude') return path;
  if (name !== `${NAMES[tool]}.cmd` && name !== `${NAMES[tool]}.ps1`) return null;
  return modulesOf(tool, dirname(path)).flatMap((one) => inModules(tool, one, arm))[0] ?? null;
}

/** What a scoop starter starts. */
function behindScoop(exe: string): string {
  try { const target = /^\s*path\s*=\s*"?([^"\r\n]+?)"?\s*$/im.exec(readFileSync(exe.replace(/\.exe$/i, '.shim'), 'utf8'))?.[1]; return target && isFile(target) ? target : exe; } catch { return exe; }
}

/** Folders out of a PATH text: quotes and empty entries go, and nothing is there twice. */
export function foldersOf(...texts: (string | undefined)[]): string[] {
  const seen = new Set<string>();
  return texts.flatMap((text) => (text ?? '').split(delimiter)).map((one) => one.replaceAll('"', '').trim()).filter((one) => {
    const key = one.replace(/[\\/]+$/, '').toLowerCase();
    return /^(?:[a-z]:[\\/]|\\\\)/i.test(one) && !seen.has(key) && Boolean(seen.add(key));
  });
}

/** Whose way of installing a path shows, for a program that was found on PATH or chosen by hand. */
export function kindOf(path: string, otherwise: Kind): Kind {
  const p = path.replaceAll('\\', '/');
  const signs: [RegExp, Kind][] = [
    [/\/WinGet\//i, 'winget'], [/\/extensions\/(?:openai\.chatgpt|anthropic\.claude-code)-/i, 'editor'], [/\/(?:OpenAI\/Codex\/bin|Claude-Data|Claude\/claude-code)\//i, 'desktop'], [/\/Programs\/OpenAI\/Codex\//i, 'maker'],
    [/\/\.local\/bin\/claude\.exe$|\/agy\/bin\/agy\.exe$/i, 'maker'], [/\/scoop\//i, 'scoop'], [/\/Volta\//i, 'volta'], [/\/(?:\.pnpm|pnpm)\//i, 'pnpm'], [/\/\.bun\//i, 'bun'], [/\/(?:fnm|fnm_multishells)\//i, 'fnm'], [/\/nvm\//i, 'nvm'], [/\/node_modules\//i, 'npm'],
  ];
  return signs.find(([sign]) => sign.test(p))?.[1] ?? otherwise;
}

/** Every place of a tool, in the order in which they count. */
export function search(tool: Tool, world: World, chosen: string | null = null, copy: string | null = null, searched: string[] = []): Search {
  const { home, arm } = world;
  const env = new Map(Object.entries(world.env).map(([key, value]) => [key.toUpperCase(), value]));
  const at = (name: string, otherwise: string): string => env.get(name) || otherwise;
  const local = at('LOCALAPPDATA', join(home, 'AppData/Local')), roaming = at('APPDATA', join(home, 'AppData/Roaming')), programs = at('PROGRAMFILES', 'C:\\Program Files');
  const name = NAMES[tool], cpu = arm ? ['aarch64', 'arm64', 'x86_64', 'x64'] : ['x86_64', 'x64'];
  const places: Place[] = [];
  const look = (kind: Kind, where: string, found: string[]): void => { places.push({ kind, where: normalize(where), found: found.map((one) => normalize(one)) }); };
  const files = (kind: Kind, base: string, ...patterns: string[]): void => { for (const one of patterns) look(kind, join(base, one), newestFirst(below(base, one))); };
  const modules = (kind: Kind, base: string, ...patterns: string[]): void => {
    if (!PACKAGES[tool]) return;
    for (const one of patterns) {
      const folders = one.split('/').reduce<string[]>((all, part) => all.flatMap((folder) => (part.includes('*') ? names(folder).filter((entry) => entry.startsWith(part.replace('*', ''))).map((entry) => join(folder, entry)) : [join(folder, part)])), [base]);
      look(kind, join(base, one), newestFirst(folders.flatMap((folder) => inModules(tool, folder, arm))));
    }
  };

  if (chosen) look('chosen', chosen, isFile(chosen) ? [chosen] : []);
  if (copy) look('copy', copy, isFile(copy) ? [copy] : []);
  for (const folder of world.path) {
    const exe = join(folder, `${name}.exe`);
    // the starter of bun is a program, but one that only runs a script
    const real = isFile(exe) && !existsSync(join(folder, `${name}.bunx`)) ? [behindScoop(exe)] : [];
    const found = real.length || !['cmd', 'ps1', 'bunx'].some((end) => existsSync(join(folder, `${name}.${end}`))) ? real : modulesOf(tool, folder).flatMap((one) => inModules(tool, one, arm));
    if (found.length || existsSync(join(folder, `${name}.cmd`))) look('path', folder, found);
  }

  if (tool === 'claude') files('maker', home, '.local/bin/claude.exe');
  if (tool === 'codex') files('maker', local, 'Programs/OpenAI/Codex/bin/codex.exe');
  if (tool === 'antigravity') files('maker', local, 'agy/bin/agy.exe');
  for (const base of [join(local, 'Microsoft/WinGet'), join(programs, 'WinGet')]) {
    files('winget', base, `Links/${name}.exe`, `Packages/${WINGET[tool]}_*/${name}.exe`);
    if (tool === 'codex') look('winget', join(base, `Packages/${WINGET[tool]}_*/codex-*.exe`), cpu.slice(0, arm ? 3 : 1).filter((one) => !/^(?:arm|x)64$/.test(one)).flatMap((one) => below(base, `Packages/${WINGET[tool]}_*/codex-${one}-pc-windows-msvc.exe`)));
  }
  modules('npm', at('NPM_CONFIG_PREFIX', join(roaming, 'npm')), 'node_modules');
  modules('npm', programs, 'nodejs/node_modules');
  modules('pnpm', at('PNPM_HOME', join(local, 'pnpm')), 'global/*/node_modules', 'global/*/*/node_modules');
  modules('volta', at('VOLTA_HOME', join(local, 'Volta')), `tools/image/packages/${PACKAGES[tool]}/node_modules`);
  const scoop = at('SCOOP', join(home, 'scoop'));
  look('scoop', join(scoop, `shims/${name}.exe`), below(scoop, `shims/${name}.exe`).map(behindScoop));
  modules('scoop', scoop, 'persist/nodejs*/bin/node_modules', 'apps/nodejs*/current/bin/node_modules', 'apps/nodejs*/current/node_modules');
  modules('nvm', at('NVM_HOME', join(roaming, 'nvm')), 'v*/node_modules');
  modules('nvm', join(local, 'nvm'), 'v*/node_modules');
  for (const base of new Set([at('FNM_DIR', join(roaming, 'fnm')), join(roaming, 'fnm'), join(local, 'fnm')])) modules('fnm', base, 'node-versions/v*/installation/node_modules');
  modules('bun', at('BUN_INSTALL', join(home, '.bun')), 'install/global/node_modules');

  for (const one of EDITORS) {
    if (tool === 'claude') files('editor', home, `${one}/extensions/anthropic.claude-code-*/resources/native-binary/claude.exe`);
    if (tool === 'codex') for (const each of cpu) files('editor', home, `${one}/extensions/openai.chatgpt-*/bin/windows-${each}/codex.exe`);
  }
  if (tool === 'codex') files('desktop', local, 'OpenAI/Codex/bin/*/codex.exe', 'OpenAI/Codex/bin/codex.exe');
  if (tool === 'claude') {
    files('desktop', local, 'Claude-Data/*/claude-code/*/*/claude.exe', 'Claude-Data/*/claude-code/*/claude.exe', 'Packages/Claude_*/LocalCache/Roaming/Claude/claude-code/*/claude.exe');
    files('desktop', roaming, 'Claude/claude-code/*/claude.exe');
  }

  for (const one of searched) look('searched', one, isFile(one) ? [one] : []);

  const seen = new Set<string>();
  const candidates = places.flatMap(({ kind, found }) => found.map((path) => ({ path, kind: kind === 'path' ? kindOf(path, 'path') : kind })))
    .filter(({ path }) => !seen.has(path.toLowerCase()) && seen.add(path.toLowerCase()));
  const app = tool === 'claude' ? existsSync(join(local, 'AnthropicClaude')) || existsSync(join(local, 'Claude-Data')) || names(join(local, 'Packages')).some((one) => /^Claude_/i.test(one))
    : tool === 'codex' ? existsSync(join(local, 'OpenAI/Codex')) || names(join(local, 'Packages')).some((one) => /^OpenAI\.(?:Codex|ChatGPT)/i.test(one))
      : existsSync(join(local, 'Programs/Antigravity')) || existsSync(join(programs, 'Antigravity'));
  return { places, candidates, old: candidates.length ? null : oldPackage(tool, world, [join(at('NPM_CONFIG_PREFIX', join(roaming, 'npm')), 'node_modules'), join(programs, 'nodejs/node_modules')]), app };
}

/** The package is there, and no program in it. */
function oldPackage(tool: Tool, world: World, modules: string[]): string | null {
  const own = PACKAGES[tool];
  if (!own) return null;
  const all = [...world.path.filter((folder) => existsSync(join(folder, `${NAMES[tool]}.cmd`))).flatMap((folder) => modulesOf(tool, folder)), ...modules];
  return all.map((one) => join(one, own)).find((one) => isFile(join(one, 'package.json'))) ?? null;
}
