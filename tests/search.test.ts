// Words in the pattern of a search are text; everything that could start something is judged as before.
import { describe, expect, it } from 'vitest';
import { humanOnly } from '../src/engine/human';

const PS = '"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command ';

describe('a search', () => {
  it.each([
    'rg "npm|node" src', 'rg -n "format|parse" src', 'Select-String -Pattern "delete|format" a.md', 'grep -rn "sudo|rm -rf x" docs', 'git log --grep="vercel"', 'git grep -n "npm install" src',
    'findstr /s /n "taskkill" *.ts', "rg 'npm publish|git push' src", 'git log --oneline --grep "terraform apply"',
    `${PS}'rg "npm|node" src'`, `${PS}"rg 'npm|node' src"`, `${PS}"rg -n \\"format|require\\(|x\\" src\\ui"`, `${PS.replace(' -Command', ' -NoProfile -Command')}'git log --grep="vercel"'`, `/usr/bin/bash -lc 'rg "sudo|format" .'`,
  ])('may hold any word: %s', (command) => { expect(humanOnly(command)).toBeNull(); });

  it.each([
    'rg "a" src; npm install x', 'rg "a" src | node', 'rg "a" $(npm install x)', 'rg "$(npm install x)" src', 'rg "a `npm install x`" src', 'rg a && npm install x', 'rg "a" src\nnpm install x',
    'rg "a\\" ; npm install "x" src', 'rg "a\u201d ; npm install \u201cx" src', 'rg --pre "npm install" x src', 'rg --p"re"="npm install x" a', 'rg --p\\re "npm install x" a', 'rg --hostname-bin "npm install x" a',
    'git -c core.pager="npm install x" log', 'git grep -O"npm install x" a', 'git grep --open-files-in-pager="npm install x" a', 'git log --ext-diff --grep="npm install x"', 'git log --output="npm install x"', 'git log --outp="npm install x"',
    'npm install "rg"', 'cmd /c rg \'a|npm install x\' src', 'npm install x; powershell -Command "rg a"', 'rg --% "a" | npm install x', `${PS}rg "a|npm install x" src`, `${PS}"rg "a|npm install x" src"`, 'rg "a" @(npm install x)', 'rg "a" > "npm install x"',
  ])('is no excuse for: %s', (command) => { expect(humanOnly(command)).not.toBeNull(); });
});
