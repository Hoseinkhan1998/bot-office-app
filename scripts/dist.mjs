// Builds the finished app and one installer for Windows into release/. Usage: npm run dist
import { listPackage } from '@electron/asar';
import { execFileSync } from 'node:child_process';
import { readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { notices } from './notices.mjs';

const run = (file, ...args) => execFileSync(process.execPath, [file, ...args], { stdio: 'inherit' });
const sizeOf = (path) => (statSync(path).isDirectory() ? readdirSync(path).reduce((sum, one) => sum + sizeOf(join(path, one)), 0) : statSync(path).size);
const mb = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;

rmSync('release', { recursive: true, force: true });
// what an earlier build left behind must not go along
for (const part of ['main', 'preload', 'renderer', 'shipped']) rmSync(join('out', part), { recursive: true, force: true });
run('node_modules/typescript/bin/tsc', '-p', 'tsconfig.json');
run('node_modules/electron-vite/bin/electron-vite.js', 'build');
const packages = notices('out/NOTICES.txt');
run('node_modules/electron-builder/cli.js', '--win', '--config', 'electron-builder.config.mjs');

const asar = 'release/win-unpacked/resources/app.asar';
const inside = listPackage(asar).filter((one) => /\.\w+$/.test(one));
const strange = inside.filter((one) => !/^[\\/](?:package\.json|out[\\/](?:main|preload|renderer)[\\/])/.test(one) || /\.(?:map|tsx?)$/.test(one));
console.log(`\nIn the app:\n${inside.join('\n')}`);
if (strange.length) throw new Error(`These do not belong into the app: ${strange.join(', ')}`);
for (const one of readdirSync('release').filter((file) => file.endsWith('.exe'))) console.log(`\nInstaller ${one}: ${mb(statSync(join('release', one)).size)}`);
console.log(`Installed: ${mb(sizeOf('release/win-unpacked'))}, of which ours: ${mb(statSync(asar).size)}. Notices for ${packages.length} packages.`);
