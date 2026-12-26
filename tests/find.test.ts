// Every usual way to install the three tools, in made-up homes.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, normalize } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { foldersOf, nodeFor, search, type Kind, type Tool, type World } from '../src/engine/adapters/find';
import { claudeCan } from '../src/engine/adapters/claude';
import { codexCan } from '../src/engine/adapters/codex';
import { Program } from '../src/engine/adapters/program';

let home: string;
beforeEach(() => { home = join(mkdtempSync(join(tmpdir(), 'find-')), 'خانهٔ من (1)'); mkdirSync(home); });
afterEach(() => rmSync(dirname(home), { recursive: true, force: true }));
const put = (path: string, text = ''): string => { const full = join(home, path); mkdirSync(dirname(full), { recursive: true }); writeFileSync(full, text); return normalize(full); };
const world = (path: string[] = [], env: Record<string, string> = {}, arm = false): World => ({ home, arm, path: path.map((one) => join(home, one)), env: { LOCALAPPDATA: join(home, 'AppData/Local'), APPDATA: join(home, 'AppData/Roaming'), ProgramFiles: join(home, 'Program Files'), ...env } });
const first = (tool: Tool, ...how: Parameters<typeof world>): { path: string; kind: Kind } | undefined => search(tool, world(...how)).candidates[0];

const X64 = 'vendor/x86_64-pc-windows-msvc/bin/codex.exe';
const CLAUDE = 'node_modules/@anthropic-ai/claude-code/bin/claude.exe';
const CODEX = `node_modules/@openai/codex/node_modules/@openai/codex-win32-x64/${X64}`;
const L = 'AppData/Local', R = 'AppData/Roaming';
const USUAL: [string, Tool, string, Kind][] = [
  ['npm', 'claude', `${R}/npm/${CLAUDE}`, 'npm'], ['npm', 'codex', `${R}/npm/${CODEX}`, 'npm'],
  ['npm, hoisted', 'codex', `${R}/npm/node_modules/@openai/codex-win32-x64/${X64}`, 'npm'],
  ['npm, the older folder', 'codex', `${R}/npm/${CODEX.replace('/bin/', '/codex/')}`, 'npm'],
  ['the maker', 'claude', '.local/bin/claude.exe', 'maker'], ['the maker', 'codex', `${L}/Programs/OpenAI/Codex/bin/codex.exe`, 'maker'], ['the maker', 'antigravity', `${L}/agy/bin/agy.exe`, 'maker'],
  ['WinGet, link', 'claude', `${L}/Microsoft/WinGet/Links/claude.exe`, 'winget'], ['WinGet, link', 'codex', `${L}/Microsoft/WinGet/Links/codex.exe`, 'winget'], ['WinGet, link', 'antigravity', `${L}/Microsoft/WinGet/Links/agy.exe`, 'winget'],
  ['WinGet, package', 'claude', `${L}/Microsoft/WinGet/Packages/Anthropic.ClaudeCode_x/claude.exe`, 'winget'], ['WinGet, package', 'codex', `${L}/Microsoft/WinGet/Packages/OpenAI.Codex_x/codex-x86_64-pc-windows-msvc.exe`, 'winget'], ['WinGet, package', 'antigravity', `${L}/Microsoft/WinGet/Packages/Google.AntigravityCLI_x/agy.exe`, 'winget'],
  ['WinGet, whole computer', 'claude', 'Program Files/WinGet/Links/claude.exe', 'winget'],
  ['pnpm', 'claude', `${L}/pnpm/global/5/${CLAUDE}`, 'pnpm'], ['pnpm', 'codex', `${L}/pnpm/global/5/node_modules/.pnpm/@openai+codex@0.180.0-win32-x64/node_modules/@openai/codex/${X64}`, 'pnpm'],
  ['Volta', 'claude', `${L}/Volta/tools/image/packages/@anthropic-ai/claude-code/${CLAUDE}`, 'volta'], ['Volta', 'codex', `${L}/Volta/tools/image/packages/@openai/codex/${CODEX}`, 'volta'],
  ['Scoop', 'claude', 'scoop/shims/claude.exe', 'scoop'], ['Scoop, node', 'codex', `scoop/persist/nodejs-lts/bin/${CODEX}`, 'scoop'],
  ['nvm', 'claude', `${R}/nvm/v22.1.0/${CLAUDE}`, 'nvm'], ['nvm', 'codex', `${L}/nvm/v22.1.0/${CODEX}`, 'nvm'],
  ['fnm', 'claude', `${R}/fnm/node-versions/v22.1.0/installation/${CLAUDE}`, 'fnm'], ['fnm', 'codex', `${L}/fnm/node-versions/v22.1.0/installation/${CODEX}`, 'fnm'],
  ['bun', 'claude', `.bun/install/global/${CLAUDE}`, 'bun'], ['bun', 'codex', `.bun/install/global/node_modules/@openai/codex-win32-x64/${X64}`, 'bun'],
  ['VS Code', 'claude', '.vscode/extensions/anthropic.claude-code-2.1.353-win32-x64/resources/native-binary/claude.exe', 'editor'], ['VS Code', 'codex', '.vscode/extensions/openai.chatgpt-26.1.2-win32-x64/bin/windows-x86_64/codex.exe', 'editor'],
  ['Cursor', 'claude', '.cursor/extensions/anthropic.claude-code-2.1.353-win32-x64/resources/native-binary/claude.exe', 'editor'],
  ['desktop', 'codex', `${L}/OpenAI/Codex/bin/2993767bd1dfb009/codex.exe`, 'desktop'], ['desktop', 'claude', `${L}/Claude-Data/claude_x/claude-code/2.1.358/30b9/claude.exe`, 'desktop'], ['older desktop', 'claude', `${R}/Claude/claude-code/2.1.5/claude.exe`, 'desktop'],
];
it.each(USUAL)('%s: %s', (_how, tool, path, kind) => {
  const real = put(path);
  expect(search(tool, world()).candidates).toEqual([{ path: real, kind }]);
});

it('goes from a starter of npm on PATH to the program, wherever npm puts things', () => {
  put('my tools/codex.cmd', '@"%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*');
  const codex = put(`my tools/${CODEX}`);
  put('links/claude.cmd', `@echo off\r\n"%~dp0\\..\\store\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe" %*`);
  const claude = put(`store/${CLAUDE}`);
  expect(first('codex', ['my tools'])).toEqual({ path: codex, kind: 'npm' });
  expect(first('claude', ['links'])).toEqual({ path: claude, kind: 'npm' });
  // a starter of something else says nothing about our package
  put('other/claude.cmd', '"%~dp0\\node_modules\\someone\\claude\\cli.js"');
  rmSync(join(home, 'links'), { recursive: true });
  expect(first('claude', ['other'])).toBeUndefined();
});
it('finds the script of older packages, and the Node that runs it', () => {
  const script = put(`${R}/npm/node_modules/@anthropic-ai/claude-code/cli.js`);
  expect(first('claude')).toEqual({ path: script, kind: 'npm' });
  expect(nodeFor(script, world())).toBeNull();
  const usual = put('Program Files/nodejs/node.exe');
  expect(nodeFor(script, world())).toBe(usual);
  const beside = put(`${R}/npm/node.exe`);
  expect(nodeFor(script, world())).toBe(beside);
});
it('takes PATH before known places, and what the user chose before everything', () => {
  const maker = put('.local/bin/claude.exe'), other = put('tools/claude.exe'), mine = put('own/claude.exe');
  expect(search('claude', world(['tools'])).candidates).toEqual([{ path: other, kind: 'path' }, { path: maker, kind: 'maker' }]);
  expect(search('claude', world(['tools']), mine).candidates[0]).toEqual({ path: mine, kind: 'chosen' });
  // the same program is there once
  expect(search('claude', world(['.local/bin'])).candidates).toEqual([{ path: maker, kind: 'maker' }]);
});
it('takes the newest of several by number', () => {
  const at = (version: string): string => put(`.vscode/extensions/anthropic.claude-code-${version}-win32-x64/resources/native-binary/claude.exe`);
  at('2.1.99'); const newest = at('2.1.353'); at('2.1.100');
  expect(first('claude')?.path).toBe(newest);
  put(`${R}/nvm/v9.0.0/${CODEX}`); put(`${R}/nvm/v9.0.0/node_modules/@openai/codex/package.json`, '{"version":"0.99.0"}');
  const later = put(`${R}/nvm/v22.0.0/${CODEX}`); put(`${R}/nvm/v22.0.0/node_modules/@openai/codex/package.json`, '{"version":"0.180.0"}');
  expect(first('codex')?.path).toBe(later);
});
it('knows computers with ARM', () => {
  const arm = put(`${R}/npm/node_modules/@openai/codex/node_modules/@openai/codex-win32-arm64/vendor/aarch64-pc-windows-msvc/bin/codex.exe`);
  expect(first('codex')).toBeUndefined();
  expect(first('codex', [], {}, true)?.path).toBe(arm);
  rmSync(join(home, R), { recursive: true });
  const usual = put(`${R}/npm/${CODEX}`);
  expect(first('codex', [], {}, true)?.path).toBe(usual);
});
it('reads PATH as people leave it', () => {
  expect(foldersOf('"C:\\My Tools";;C:\\Dead\\; relative;c:\\my tools\\', 'D:\\ابزار')).toEqual(['C:\\My Tools', 'C:\\Dead\\', 'D:\\ابزار']);
  expect(first('claude', ['not there'])).toBeUndefined();
});
it('tells a package without a program and a desktop app from nothing at all', () => {
  expect(search('claude', world())).toMatchObject({ old: null, app: false });
  put(`${R}/npm/node_modules/@anthropic-ai/claude-code/package.json`, '{"version":"1.0.3"}');
  put(`${L}/Packages/Claude_pzs8/x`);
  expect(search('claude', world())).toMatchObject({ candidates: [], app: true });
  expect(search('claude', world()).old).toContain('claude-code');
});

it('passes over what does not answer, remembers what does, and looks again when it is gone', async () => {
  const broken = put('a/claude.exe', 'no program'), old = put('b/claude.exe', 'old'), good = put('c/claude.exe', 'good');
  const place = { ...world(['a', 'b', 'c']) };
  class Scripted extends Program {
    asked: string[] = [];
    override async try(path: string, kind: Kind) { this.asked.push(path); return { path, kind, version: path === broken ? null : '1.0.0', how: path === good ? 'fine' as const : path === old ? 'unfit' as const : 'broken' as const, node: null, able: path === good ? true : null }; }
  }
  const program = new Scripted('claude', () => null, async () => ({}), async () => place);
  expect(await program.find()).toMatchObject({ path: good, kind: 'path', version: '1.0.0' });
  await program.find();
  expect(program.asked).toEqual([broken, old, good]);
  rmSync(good);
  expect(await program.find()).toBeNull();
  expect(program.missing).toBe('unfit');
  await expect(program.line([])).rejects.toMatchObject({ reason: 'not-installed' });
  put('c/claude.exe');
  expect((await program.find())?.path).toBe(good);
});

it('builds from what a version says of itself, and never without its walls', async () => {
  const flags = ['input-format', 'output-format', 'setting-sources', 'mcp-config', 'strict-mcp-config', 'disable-slash-commands', 'tools', 'session-id', 'resume', 'no-chrome', 'chrome'];
  const help = (mode: string, without = ''): string => `${flags.filter((one) => one !== without).map((one) => `  --${one} <x>`).join('\n')}\n  --permission-mode <mode>  (choices: "acceptEdits",\n "${mode}", "plan")\n  auth   Sign in`;
  expect(claudeCan(help('default'))).toMatchObject({ asks: 'default', chrome: true, effort: false });
  expect(claudeCan(help('manual'))).toMatchObject({ asks: 'manual' });
  expect([claudeCan(help('other')), claudeCan(help('manual', 'strict-mcp-config')), claudeCan(help('manual', 'no-chrome')), claudeCan(help('manual').replace('  auth', ''))]).toEqual([null, null, null, null]);
  const codex = (refused: string, told = 'mcpServer/startupStatus/updated') => codexCan(async (args) => {
    const at = args.indexOf('--out');
    if (at > 0) writeFileSync(join(args[at + 1]!, 'ServerNotification.json'), told);
    return { code: args.some((one) => refused && one.startsWith(refused)) ? 1 : 0, out: 'multi_agent   stable   true\n', late: false };
  });
  expect(await codex('')).toMatchObject({ closed: [] });
  expect(await codex('agents.enabled')).toMatchObject({ closed: ['multi_agent'] });
  expect((await codex('agents.enabled'))?.settings).not.toContain('agents.enabled=false');
  expect(await codex('windows.sandbox')).toBeNull();
  expect(await codex('', 'nothing')).toBeNull();
});
