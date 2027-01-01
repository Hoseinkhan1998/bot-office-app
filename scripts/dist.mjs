// Builds the finished app and one installer for Windows into release/. Usage: npm run dist
// With `-- --check` it goes into release-check/ under the name "Bot Office Check", for the checks that install it.
import { listPackage } from '@electron/asar';
import { execFileSync } from 'node:child_process';
import { closeSync, existsSync, openSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { UPDATE_KEYS } from '../src/main/updates/update-keys.mjs';
import { notices } from './notices.mjs';

const run = (file, ...args) => execFileSync(process.execPath, [file, ...args], { stdio: 'inherit' });
const sizeOf = (path) => (statSync(path).isDirectory() ? readdirSync(path).reduce((sum, one) => sum + sizeOf(join(path, one)), 0) : statSync(path).size);
const mb = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;

const check = process.argv.includes('--check'), folder = check ? 'release-check' : 'release', name = check ? 'Bot Office Check' : 'Bot Office';
if (check) process.env.BOT_OFFICE_CHECK_BUILD = '1';
else delete process.env.BOT_OFFICE_CHECK_BUILD;
// an app without a key can never be updated, so it must not be published
if (!check && !UPDATE_KEYS.length) {
  if (process.env.BOT_OFFICE_RELEASE === '1') throw new Error('There is no public key in src/main/updates/update-keys.mjs.');
  console.warn('\nThis build has no public key, so it will never look for updates.\n');
}
// Windows lets nobody write to a program that runs, and half of its folder would be gone before that shows
const old = join(folder, 'win-unpacked', `${name}.exe`);
if (existsSync(old)) try { closeSync(openSync(old, 'r+')); } catch { throw new Error(`${old} is open. Close it first.`); }
rmSync(folder, { recursive: true, force: true });
// what an earlier build left behind must not go along
for (const part of ['main', 'preload', 'renderer', 'extension', 'desktop', 'shipped']) rmSync(join('out', part), { recursive: true, force: true });
run('node_modules/typescript/bin/tsc', '-p', 'tsconfig.json');
run('node_modules/typescript/bin/tsc', '-p', 'extension');
run('node_modules/electron-vite/bin/electron-vite.js', 'build');
run('node_modules/vite/bin/vite.js', 'build', '--config', 'vite.extension.config.ts');
run('scripts/desktop-tool.mjs');
if (!check && readFileSync('out/main/index.js', 'utf8').includes('check-wishes')) throw new Error('What only the check build may do is in this build.');
const packages = notices('out/NOTICES.txt');
run('node_modules/electron-builder/cli.js', '--win', '--config', 'electron-builder.config.mjs', '--publish', 'never');

const asar = join(folder, 'win-unpacked/resources/app.asar');
const inside = listPackage(asar).filter((one) => /\.\w+$/.test(one));
const strange = inside.filter((one) => !/^[\\/](?:package\.json|out[\\/](?:main|preload|renderer)[\\/])/.test(one) || /\.(?:map|tsx?)$/.test(one));
const extension = readdirSync(join(folder, 'win-unpacked/resources/extension'), { recursive: true }).map(String).filter((one) => /\.\w+$/.test(one)).sort();
console.log(`\nThe extension for Chrome: ${extension.join(', ')}`);
for (const one of ['manifest.json', 'background.js', 'popup.html', 'popup.js']) if (!extension.includes(one)) throw new Error(`The extension has no ${one}.`);
if (extension.some((one) => /\.(?:map|tsx?)$/.test(one))) throw new Error('Sources lie in the extension.');
if (!existsSync(join(folder, 'win-unpacked/resources/desktop/agent-desktop.exe'))) throw new Error('The program for windows is missing.');
console.log(`\nIn the app:\n${inside.join('\n')}`);
if (strange.length) throw new Error(`These do not belong into the app: ${strange.join(', ')}`);
for (const one of readdirSync(folder).filter((file) => file.endsWith('.exe'))) console.log(`\nInstaller ${one}: ${mb(statSync(join(folder, one)).size)}`);
console.log(`Installed: ${mb(sizeOf(join(folder, 'win-unpacked')))}, of which ours: ${mb(statSync(asar).size)}. Notices for ${packages.length} packages.`);
