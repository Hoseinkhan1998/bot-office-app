// The app finds a newer version by itself and one press leads to its installer, with the real updater and a server on this computer.
// It is a check build that is not installed: the program of Electron with our files beside it, all in a folder of its own. The
// "installer" it is offered only writes down that it was started. Neither the installed app nor its data is touched, and nothing is
// written into Windows. Usage: node scripts/newer-check.mjs
import { chromium } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { publicOf, signed } from '../src/main/updates/update-file.mjs';

const base = resolve('out/newer-check'), home = join(base, 'app'), local = join(base, 'local'), marks = join(base, 'started.txt');
rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
for (const one of [home, local]) mkdirSync(one, { recursive: true });
let bad = 0;
const check = (what, ok, seen = '') => { console.log(ok ? 'ok  ' : 'BAD ', what, ok ? '' : JSON.stringify(seen)?.slice(0, 700)); if (!ok) bad++; };
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// a key for this run only
const secret = generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' });
execFileSync(process.execPath, ['node_modules/electron-vite/bin/electron-vite.js', 'build', '--outDir', 'out/newer-check/built', '--logLevel', 'error'], { env: { ...process.env, BOT_OFFICE_CHECK_BUILD: '1', BOT_OFFICE_CHECK_KEY: publicOf(secret) }, stdio: ['ignore', 'ignore', 'inherit'] });
cpSync('node_modules/electron/dist', home, { recursive: true });
const NAME = 'Bot Office Check', EXE = join(home, `${NAME}.exe`);
renameSync(join(home, 'electron.exe'), EXE);
rmSync(join(home, 'resources/default_app.asar'), { force: true });
renameSync(join(base, 'built'), join(home, 'resources/out-parts'));
mkdirSync(join(home, 'resources/app/out'), { recursive: true });
for (const part of ['main', 'preload', 'renderer']) renameSync(join(home, 'resources/out-parts', part), join(home, 'resources/app/out', part));
writeFileSync(join(home, 'resources/app/package.json'), JSON.stringify({ name: 'bot-office-check', productName: NAME, version: '1.10.0', main: './out/main/index.js' }));
writeFileSync(join(home, 'resources/app-update.yml'), 'provider: generic\nurl: http://127.0.0.1/\nupdaterCacheDirName: newer-check\n');
// what tells an installed app from an unpacked one
writeFileSync(join(home, `Uninstall ${NAME}.exe`), '');

const source = join(base, 'installer.cs'), installer = join(base, 'installer.exe');
writeFileSync(source, `static class P { static void Main(string[] a) { System.IO.File.AppendAllText(@"${marks}", string.Join(" ", a) + "\\n"); } }`);
execFileSync('C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe', ['/nologo', '/target:winexe', `/out:${installer}`, source]);
// some weight, so that there is a progress to see
writeFileSync(installer, Buffer.concat([readFileSync(installer), Buffer.alloc(6_000_000, 7)]));
const bytes = readFileSync(installer), sha512 = createHash('sha512').update(bytes).digest('base64'), size = statSync(installer).size;
const file = (version) => `Bot-Office-Check-Setup-${version}.exe`;
let newest = '1.11.0', up = false;
const asked = [];
const server = createServer((request, response) => {
  const { pathname } = new URL(request.url, 'http://x');
  asked.push({ path: pathname, at: Date.now(), headers: request.headers });
  if (!up) return request.socket.destroy();
  if (pathname === '/latest/download/update.json') return response.end(signed({ version: newest, file: file(newest), size, sha512, date: '2027-01-20', news: { en: ['A bar that nobody misses.'], fa: ['نواری که دیده می‌شود.'] } }, secret));
  const [, version, wanted] = /^\/download\/v([^/]+)\/(.+)$/.exec(pathname) ?? [];
  if (wanted === 'latest.yml') return response.end(`version: ${version}\nfiles:\n  - url: ${file(version)}\n    sha512: ${sha512}\n    size: ${size}\npath: ${file(version)}\nsha512: ${sha512}\nreleaseDate: '2027-01-20T10:00:00.000Z'\n`);
  if (wanted !== file(version)) { response.statusCode = 404; return response.end(); }
  response.writeHead(200, { 'content-length': size });
  let from = 0;
  const more = () => { if (from >= size || response.destroyed) return void response.end(); response.write(bytes.subarray(from, from += 600_000)); setTimeout(more, 150); };
  more();
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const feed = `http://127.0.0.1:${server.address().port}/`;

/** One start with a data folder of its own. */
async function open(name, wishes, settings = {}) {
  const data = join(base, name);
  mkdirSync(data, { recursive: true });
  rmSync(join(data, 'DevToolsActivePort'), { force: true });
  writeFileSync(join(data, 'check-wishes.json'), JSON.stringify({ feed, simulated: true, watched: true, ...wishes }));
  const began = Date.now();
  const child = spawn(EXE, [`--user-data-dir=${data}`], { env: { ...process.env, LOCALAPPDATA: local }, stdio: 'ignore' });
  const gone = new Promise((done) => child.once('exit', done));
  let browser;
  for (const end = Date.now() + 40_000; !browser; await wait(150)) {
    if (Date.now() > end) throw new Error('The app did not come.');
    try { const [port] = readFileSync(join(data, 'DevToolsActivePort'), 'utf8').split('\n'); browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout: 10_000 }); } catch { /* not yet */ }
  }
  let page;
  while (!(page = browser.contexts().flatMap((one) => one.pages()).find((one) => one.url().startsWith('app://')))) await wait(100);
  await page.waitForSelector('.app', { timeout: 40_000 });
  // no word of Windows on the screen of whoever sits here
  await page.evaluate((more) => window.engine.setSettings({ welcomed: true, language: 'en', notifyDone: false, notifyNeeds: false, ...more }), settings);
  // the window reads the language when it begins
  await page.reload();
  await page.waitForSelector('.app');
  return { page, child, gone, began, state: () => page.evaluate(() => window.updates.state()) };
}
const until = async (test, ms, what) => { for (const end = Date.now() + ms; Date.now() < end; await wait(60)) if (await test()) return true; console.log('   in vain:', what); return false; };
const apps = [];
try {
  // the first look fails: nobody hears of it, and it tries again
  let app = await open('one', { again: [2000, 2000] });
  apps.push(app);
  await until(() => asked.length > 0, 15_000, 'first look');
  check('it looks a few seconds after the start', asked[0] && asked[0].at - app.began > 4000 && asked[0].at - app.began < 12_000, asked[0]?.at - app.began);
  await wait(500);
  check('nobody hears of a look that failed', (await app.state()).fault === null && (await app.page.locator('.update-bar, .fresh').count()) === 0, await app.state());
  up = true;
  check('after a failed look it finds the new one by itself', await until(async () => (await app.state()).phase === 'found', 8000, 'found'), await app.state());
  const bar = app.page.locator('.update-bar');
  check('the bar says which', (await bar.innerText({ timeout: 3000 })).includes('Bot Office 1.11.0 is here.'), await bar.innerText());
  await bar.locator('button', { hasText: 'What is new' }).click();
  check('What is new shows it', await app.page.locator('dialog[open] li', { hasText: 'nobody misses' }).isVisible());
  await app.page.keyboard.press('Escape');
  await bar.locator('button', { hasText: 'Later' }).click();
  await app.page.waitForSelector('.update-bar', { state: 'detached' });
  check('Later leaves a small sign', await app.page.locator('button.fresh:not(.full-sign)').isVisible());
  await app.page.evaluate(() => window.close());
  await app.gone;

  // the next start, and one press; meanwhile somebody works
  app = await open('one', {});
  apps.push(app);
  check('the bar is back at the next start', await until(() => app.page.locator('.update-bar .go').isVisible(), 15_000, 'bar'));
  const press = (words) => app.page.locator('.update-bar .go', { hasText: words }).click();
  await press('Update');
  check('its progress is in the same bar', await until(async () => { const now = await app.page.locator('.update-bar progress').getAttribute('value').catch(() => null); return now !== null && Number(now) > 5 && Number(now) < 100; }, 10_000, 'progress'));
  check('then it offers the restart', await until(() => app.page.locator('.update-bar .go', { hasText: 'Restart now' }).isVisible(), 20_000, 'ready'), await app.state());
  check('nothing was started yet', !existsSync(marks));
  await press('Restart now');
  const left = await Promise.race([app.gone.then(() => true), wait(20_000)]);
  check('one press closes the app', left === true, left || await app.state().catch(() => null));
  check('and starts the installer that opens it again', await until(() => existsSync(marks), 8000, 'installer') && readFileSync(marks, 'utf8').trim() === '--updated /S --force-run', existsSync(marks) && readFileSync(marks, 'utf8'));

  // the switch
  const before = asked.length;
  app = await open('two', { first: 9000 }, { lookForUpdates: false });
  apps.push(app);
  await wait(9000);
  check('switched off, it asks nobody', asked.length === before, asked.slice(before));
  await app.page.evaluate(() => window.engine.setSettings({ lookForUpdates: true }));
  check('switched on, it looks soon', await until(async () => (await app.state()).phase === 'found', 6000, 'found'), await app.state());
  await app.page.evaluate(() => window.close());
  await app.gone;
  const names = [...new Set(asked.flatMap((one) => Object.keys(one.headers)))];
  check('no id, cookie or language was sent', !names.some((one) => /staging|user-id|cookie|language/.test(one)), names);
} catch (error) { check('ran to the end', false, error.stack); }
if (bad) console.log(asked.map((one) => `${one.at - asked[0].at} ${one.path}`).join('\n'));
server.close();
for (const { child } of apps) if (child.exitCode === null) child.kill();
console.log(bad ? `${bad} BAD` : 'all ok');
process.exit(bad ? 1 : 0);
