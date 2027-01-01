// Puts the program that sees and uses windows beside the app (out/desktop). It comes from the pinned npm package and must be
// exactly the file that was looked at: another one stops the build.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const said = readFileSync('src/shared/desktop-tool.ts', 'utf8');
const [version, file, sha256] = ['version', 'file', 'sha256'].map((key) => new RegExp(`${key}: '([^']+)'`).exec(said)[1]);
const from = 'node_modules/agent-desktop';
const program = readFileSync(`${from}/bin/agent-desktop-win32-x64.exe`);
const found = createHash('sha256').update(program).digest('hex');
if (JSON.parse(readFileSync(`${from}/package.json`, 'utf8')).version !== version || found !== sha256) throw new Error(`agent-desktop is not the version ${version} that was checked (SHA-256 ${found}).`);
mkdirSync('out/desktop', { recursive: true });
writeFileSync(`out/desktop/${file}`, program);
