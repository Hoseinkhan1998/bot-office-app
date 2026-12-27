import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { isLooking } from '../src/engine/looking';
import { decide } from '../src/engine/rules';

const root = resolve('out/tests', `looking-${process.pid}`);
const project = join(root, 'project');
const PS = '"C:\\\\WINDOWS\\\\System32\\\\WindowsPowerShell\\\\v1.0\\\\powershell.exe" -Command';
beforeAll(() => {
  for (const folder of ['project/src/deep', 'project/linked', 'project/a -filter x', 'outside', 'project/fake', 'project/own']) mkdirSync(join(root, folder), { recursive: true });
  writeFileSync(join(project, 'src/a b.txt'), 'x');
  writeFileSync(join(root, 'outside/secret.txt'), 'x');
  writeFileSync(join(project, 'fake/ls.cmd'), 'echo gotcha');
  writeFileSync(join(project, 'own/rg.exe'), 'x');
  symlinkSync(join(root, 'outside'), join(project, 'linked/door'), 'junction');
});
afterEach(() => { vi.unstubAllEnvs(); });
afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));
const looks = (command: string, folder = project): boolean => isLooking(command, folder, project);

describe('plain looking', () => {
  it.each([
    'Get-ChildItem', 'get-childitem src', 'Get-ChildItem -Recurse -Force src', 'Get-ChildItem -Path src -Filter *.ts -File', 'dir', 'ls', 'ls -la src', 'ls -R src',
    'Get-Content src/a.ts', 'Get-Content -Raw "src/a b.txt"', "Get-Content -LiteralPath 'src\\a.ts' -Encoding UTF8", 'Get-Content a.txt -TotalCount 20', 'type src\\a.ts', 'cat a.txt b.txt', 'cat -n a.txt',
    'Test-Path package.json', 'Test-Path -PathType Leaf یادداشت.md', 'pwd', `${PS} 'Get-ChildItem -Force'`, `${PS} "Get-Content 'src/a b.txt'"`, `${PS} ls`, `  cat a.txt  `,
  ])('needs nobody: %s', (command) => { expect(looks(command)).toBe(true); });

  it('takes several looks in one line, and nothing else among them', () => {
    expect(looks(`${PS} "Get-Content 'a.txt'; Get-Content -Encoding utf8 'src/a.ts'"`)).toBe(true);
    for (const one of ['cat a.txt; cat ../x', 'cat a.txt;', 'cat a.txt;; ls', "cat 'a;b.txt'", 'cat a.txt; rm a.txt', 'cat a.txt; cd ..; ls', 'ls;ls|rm']) expect(looks(one), one).toBe(false);
  });

  it('takes the one way in which Codex reads a file, and no other search', () => {
    for (const one of ["rg -n '^' a.txt", `${PS} "rg -n '"'^'"' 'src/a b.txt'"`, `${PS} "rg -n '"'^'"' a.txt; rg -n '"'^'"' src/a.ts"`]) expect(looks(one), one).toBe(true);
    for (const one of ["rg -n '^'", "rg -n '^' --pre x a.txt", "rg -n '^' -f a.txt", "rg --pre x '^' a.txt", "rg -n '^' ../a.txt", "rg -n 'a' a.txt", 'rg a.txt', "rg -n '^' a.txt | x", "rg -n '^' $x"]) expect(looks(one), one).toBe(false);
  });

  it('takes the names of files from rg, as Codex asks for them', () => {
    const src = join(project, 'src');
    for (const one of ['rg --files', 'rg --files src', 'rg src --files', `rg --files ${src}`, 'rg --files -g "*.html"', "rg --files --glob 'README*' src", 'rg --files -g AGENTS.md', `${PS} 'rg --files'`, `${PS} 'rg --files -g "AGENTS.md" -g "CLAUDE.md" -g "README*" -g "*.html" -g "package.json"'`, `${PS} "rg --files; Get-Content a.txt"`]) expect(looks(one, one.includes('src') ? project : src), one).toBe(true);
  });

  it.each([
    'rg', 'rg foo', 'rg foo src', 'rg -g "*.ts" foo', 'rg --files --pre x', 'rg --files "--pre" x', 'rg --files --pre=x', 'rg --files ..', 'rg --files ../outside', 'rg --files C:\\Windows', 'rg --files; del x', 'rg --files | x', 'rg --files > x', 'rg --files && x',
    'rg --files -g', 'rg --files -g "../*"', 'rg --files -g "src/*"', 'rg --files -g "!a"', 'rg --files -g *.ts', 'rg --files -g=x', 'rg --files -L', 'rg --files --follow', 'rg --files -f x', 'rg --files -uu', 'rg --files --hidden', 'rg --files -', 'rg --files --', 'rg --files "src\\"', 'rg.exe --files', '.\\rg --files', 'rg -files', 'rg --files linked/door',
  ])('asks for everything else of rg: %j', (command) => { expect(looks(command, command.includes('linked') ? project : join(project, 'src'))).toBe(false); });

  it('asks for rg that starts at a link leading out, or where the folder has an rg of its own; links below are not followed', () => {
    expect(looks('rg --files')).toBe(true);
    expect(looks('rg --files linked')).toBe(true);
    expect(looks('rg --files linked/door')).toBe(false);
    expect(looks('rg --files', join(project, 'own'))).toBe(false);
  });

  it('minds the settings of the user for rg, which could make it follow links or start a program', () => {
    vi.stubEnv('RIPGREP_CONFIG_PATH', join(root, 'outside/ripgreprc'));
    expect(looks('rg --files')).toBe(false);
    expect(looks('rg --files src')).toBe(true);
    expect(looks("rg -n '^' a.txt")).toBe(true);
    for (const inside of ['.ripgreprc', join(project, '.ripgreprc')]) {
      vi.stubEnv('RIPGREP_CONFIG_PATH', inside);
      for (const one of ['rg --files src', "rg -n '^' a.txt"]) expect(looks(one), one).toBe(false);
    }
    expect(looks('cat a.txt')).toBe(true);
  });

  it('lets no quoted option or broken quote reach rg as an option', () => {
    for (const one of ["rg -n '^' '--pre' x.cmd a.txt", `rg -n '^' "--pre" "x.cmd" a.txt`, "rg -n '^' 'a b\\' 'c --pre x.cmd d'", "rg -n '^' 'a\\'"]) expect(looks(one), one).toBe(false);
  });

  it.each(['git status', 'git status --short', 'git status --porcelain', 'git diff', 'git diff --stat', 'git diff --name-only -- a.txt', 'git -c core.fsmonitor=x status', 'git diff --ext-diff', 'git diff --output=x'])('still asks for git, which can start programs: %s', (command) => { expect(looks(command)).toBe(false); });

  it('takes a full path inside the project', () => { expect(looks(`Get-Content ${join(project, 'src', 'a.ts')}`)).toBe(true); });

  it.each([
    // more than one command, redirection, variables, sub-expressions, script blocks
    'ls; rm a', 'ls & rm a', 'ls && rm a', 'ls || rm a', 'ls | rm', 'ls\nrm a', 'ls\r\nrm a', 'cat a.txt > b.txt', 'cat < a.txt', 'cat $x', 'cat $(rm a)', 'cat (rm a)', 'cat @(rm a)', 'cat `rm`', 'ls { rm a }', 'cat %USERPROFILE%', 'cat ^a', 'cat a.txt, b.txt', 'cat a#b', 'cat !x',
    'cat "$(rm a)"', 'cat "a`nb"', "cat 'a'';rm b'", 'cat "a"b', 'cat a"b"', 'cat "a', '"ls"', '& ls', '. ls', '.\\ls', './ls', 'ls\u00a0;rm', 'cat “a”', 'ls –Recurse', 'cat a\u0000b', 'cat a\tb',
    // out of the project, in every spelling
    'cat ..\\secret.txt', 'cat ../outside/secret.txt', 'ls ..', 'ls src/../..', 'cat .\\./outside', 'cat C:\\Windows\\win.ini', 'cat C:secret', 'cat \\\\server\\share\\a', 'cat //server/share', 'cat /etc/passwd', 'cat \\Windows\\win.ini', 'cat ~/x', 'cat ~', 'type a.txt:stream', 'ls env:', 'ls HKLM:\\Software', 'cat file:///c:/x', 'cat "C:\\Windows\\win.ini"', 'Get-Content -Path ..\\x', 'cat linked/door/secret.txt', 'ls linked/door', 'ls -Recurse', 'ls -R', 'dir -r linked', 'ls -Depth 3', 'cat linked/door./secret.txt',
    'ls -Filter ../*', 'ls -Filter "..\\*"', 'cat *.txt', 'ls "a -filter ..\\..\\x"', 'ls src*',
    // unknown options and other commands
    'ls -Include x', 'Get-Content a.txt -Wait', 'Get-Content a.txt -Stream x', 'Get-ChildItem -FollowSymlink', 'ls --help', 'ls -', 'ls /s', 'cat -', 'cat', 'Get-Content', 'pwd src', 'pwd -P', 'Get-Content -Path', 'Get-Content a.txt -Tail x', 'Get-Content a.txt -Path:b.txt', 'Remove-Item a', 'gci', 'node a.mjs', 'type', 'constructor', 'toString', '', '   ',
    // other shells and other ways to start one
    `cmd /c dir`, `bash -lc ls`, `powershell -Command ls`, `${PS} 'ls'; rm a`, `rm a; ${PS} 'ls'`, `${PS} 'ls' -EncodedCommand x`, `"C:\\\\x\\\\powershell.exe" -Command 'ls'`, `${PS.replace('-Command', '-File x -Command')} 'ls'`, `${PS} 'ls; rm a'`, `${PS} "ls 'a"`, `${PS} ${PS} ls`,
  ])('asks as before: %j', (command) => { expect(looks(command)).toBe(false); });

  it('does not trust a name that the folder itself answers to', () => {
    expect(looks('ls', join(project, 'fake'))).toBe(false);
    expect(looks('cat a.txt', join(project, 'fake'))).toBe(true);
  });
  it('asks when the command starts outside the project', () => { expect(looks('ls', join(root, 'outside'))).toBe(false); });

  it.each(['read', 'ask', 'trusted', 'full'] as const)('counts at level %s, but not without the sandbox', (level) => {
    const ask = { kind: 'command' as const, what: 'cat a.txt', paths: [], folder: project, unsandboxed: false };
    expect(decide(level, true, ask, project).decision).toBe('allow');
    if (level !== 'full') expect(decide(level, true, { ...ask, unsandboxed: true }, project).decision).toBe('ask');
  });
});
