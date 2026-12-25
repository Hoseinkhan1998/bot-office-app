// The office ends hard while the sample is open: the sample ends too, and its folder goes at the next start of the app.
// The folder of a sample that still runs is never touched. Usage: npm run build, then node scripts/sample-left.mjs
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { freePort, samples, sampleWindow } from './sample-check.mjs';
import { start } from './shell.mjs';

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const check = (name, good, seen = '') => { console.log(`${good ? 'ok  ' : 'FAIL'} ${name}`, good ? '' : seen); if (!good) process.exitCode = 1; };
const ps = (command) => execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8' }).trim();
/** Only folders and processes of this check. */
const alive = (folder) => ps(`@(Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | Where-Object { $_.CommandLine -like '*${folder}*' }).Count`) !== '0';
/** As if it had been made long ago. */
const older = (folder) => ps(`(Get-Item '${join(tmpdir(), folder)}').CreationTime = (Get-Date).AddHours(-1)`);
const before = samples();
const fresh = () => samples().filter((one) => !before.includes(one));

const port = await freePort();
const first = await start({ data: 'out/sample-left', size: [1366, 768], env: { BOT_OFFICE_SAMPLE_PORT: String(port) } });
await first.page.waitForSelector('dialog .sample-day');
await first.page.click('.sample-day button');
const { browser } = await sampleWindow(port);
const [left] = fresh();
check('a running sample holds its folder', existsSync(join(tmpdir(), left, 'lockfile')));
await browser.close().catch(() => {});
execFileSync('taskkill', ['/f', '/pid', String(await first.app.evaluate(() => process.pid))], { stdio: 'ignore' });
for (let i = 0; i < 40 && alive(left); i++) await wait(250);
check('the sample ends with the office', !alive(left));
await wait(500);
check('its folder is left, without the lock', existsSync(join(tmpdir(), left)) && !existsSync(join(tmpdir(), left, 'lockfile')));

// another one that still runs, just as old; and one that is only being made
const running = mkdtempSync(join(tmpdir(), 'bot-office-sample-'));
const own = spawn(createRequire(import.meta.url)('electron'), ['.', '--sample=en', `--sample-folder=${running}`], { stdio: 'ignore', env: { ...process.env, BOT_OFFICE_DEBUG: '' } });
for (let i = 0; i < 80 && !existsSync(join(running, 'sample.sqlite')); i++) await wait(250);
const young = mkdtempSync(join(tmpdir(), 'bot-office-sample-'));
writeFileSync(join(young, 'a.txt'), 'a');
older(left); older(running.split(/[\\/]/).at(-1));
mkdirSync(resolve('out/sample-left-2'), { recursive: true });
const second = await start({ data: 'out/sample-left-2', size: [1366, 768] });
for (let i = 0; i < 20 && existsSync(join(tmpdir(), left)); i++) await wait(250);
check('the next start of the app takes it away', !existsSync(join(tmpdir(), left)));
check('a sample that runs is not touched', existsSync(join(running, 'sample.sqlite')) && existsSync(join(running, 'lockfile')) && own.exitCode === null);
check('nor one that is just beginning', existsSync(join(young, 'a.txt')));
await second.app.close();
own.kill();
await new Promise((done) => (own.exitCode !== null || own.signalCode ? done() : own.on('exit', done)));
await wait(1000);
for (const one of [running, young]) rmSync(one, { recursive: true, force: true, maxRetries: 20, retryDelay: 300 });
check('nothing of this check is left', fresh().length === 0, fresh());
process.exit();
