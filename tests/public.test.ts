import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');
/** Notes of the authors, which are not published. Nothing that is may lead there. */
const INSIDE = /^(?:prompts|docs\/progress|docs\/reference|\.vitest|(?:CLAUDE|AGENTS)\.md|docs\/(?:ROADMAP|BACKLOG|OPEN-POINTS|PRODUCT|ENVIRONMENT)\.md)$/;
const MADE = /^(?:node_modules|out|release|release-check|test-results|playwright-report|\.(?!github$|gitignore$|gitattributes$|editorconfig$).*)$/;
const TEXT = /(?:\.(?:[cm]?[jt]sx?|json|md|ya?ml|html|css|py|ps1|nsh|txt|svg)|LICENSE|\.git\w+|\.editorconfig)$/;

const FORBIDDEN: [string, RegExp][] = [
  // CLAUDE.md and AGENTS.md are not looked for: the app itself speaks of those files in other people's projects
  ['a path that is not published', /docs[\\/]+(?:progress|reference)\b|(?<![\w./\\-])prompts[\\/]+\d|\b(?:ROADMAP|BACKLOG|OPEN-POINTS|PRODUCT|ENVIRONMENT)\.md|['"]docs['"], *['"](?:progress|reference)['"]/],
  ['a folder of one person', /\b[A-Z]:[\\/]+Users[\\/]+\w|\/(?:home|Users)\/\w+\/|\b[A-Z]:[\\/]+Projects\b/i],
];

function files(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((one) => {
    const path = join(folder, one.name), name = relative(ROOT, path).replaceAll('\\', '/');
    if (INSIDE.test(name) || (folder === ROOT && MADE.test(name)) || path === import.meta.filename) return [];
    return one.isDirectory() ? files(path) : TEXT.test(name) && one.name !== 'package-lock.json' ? [path] : [];
  });
}

const wrong = (text: string): string[] => FORBIDDEN.filter(([, pattern]) => pattern.test(text)).map(([what]) => what);

describe('what is published', () => {
  it('names nothing that only the authors have', () => {
    const all = files(ROOT);
    expect(all.length).toBeGreaterThan(100);
    const found = all.flatMap((path) => readFileSync(path, 'utf8').split('\n').flatMap((line, i) => wrong(line).map((what) => `${relative(ROOT, path)}:${i + 1} ${what}`)));
    expect(found).toEqual([]);
  });

  it('would notice it', () => {
    for (const line of ['see docs/progress/05', "join('docs', 'progress', '04')", 'docs\\reference\\a.png', 'prompts/19-open.md', '[plan](ROADMAP.md)', 'C:\\Users\\somebody\\x', 'C:/Users/somebody', 'D:/Projects/x', "'D:\\\\Projects\\\\x'"]) expect(wrong(line), line).toHaveLength(1);
    for (const line of ["from './prompts/pm'", '~/.codex/AGENTS.md', 'D:\\some\\project', '%APPDATA%\\Bot Office']) expect(wrong(line), line).toEqual([]);
  });
});
