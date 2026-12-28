// The app updates itself for real: an older "Bot Office Check" is installed, a server on this computer offers a newer one, and the
// window is used as a person would. Also everything that can go wrong on the way; the old version must go on each time.
// Needs two check builds in <builds>/<version>/ (docs/DEVELOPMENT.md says how), and in Windows PowerShell of its own, because the
// installer starts the app through the desktop. Usage: node scripts/self-update-check.mjs <builds> <older> <newer> [new folder in the playground]
import { chromium } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, createReadStream, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { signed } from '../src/main/updates/update-file.mjs';
import { desk } from './desk.mjs';
import { EXE, install, links, playground, processesOf, ps, registered, uninstall, wait } from './packaged.mjs';
import { KEY_FILE } from './update-key.mjs';
import { start, untilState } from './shell.mjs';

const [builds, older, newer, name] = process.argv.slice(2);
const root = playground(name ?? `updates-${Date.now()}`);
if (existsSync(root)) throw new Error('The folder must be new.');
// Persian letters and a space, as the folder of a user may have
const home = join(root, 'خانهٔ علی رضا', 'app'), local = join(root, 'خانهٔ علی رضا', 'AppData', 'Local'), project = join(root, 'shop');
const data = join(process.env.APPDATA, 'Bot Office Check');
if (existsSync(data)) throw new Error(`${data} exists already. It belongs to check builds; look at it and remove it first.`);
for (const one of [local, project]) mkdirSync(one, { recursive: true });
const log = join(root, 'log.txt');
const say = (...words) => { console.log(...words); appendFileSync(log, `${words.join(' ')}\n`); };
let failed = 0;
const check = (what, good, more = '') => { say(good ? 'ok  ' : 'BAD ', what, good ? '' : JSON.stringify(more)); if (!good) failed++; };

// ---- what belongs to the user, before and after
const SHOWN = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall';
const entry = () => ps(`ConvertTo-Json -Compress @(Get-ChildItem ${SHOWN} | Get-ItemProperty | Where-Object { $_.DisplayName -like 'Bot Office*' -and $_.DisplayName -notlike 'Bot Office Check*' }); exit 0`);
const office = join(process.env.APPDATA, 'Bot Office');
/** Hashes only; nothing of it is shown or kept. */
const print = (folder, found = {}) => {
  if (existsSync(folder)) for (const one of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, one.name);
    if (one.isDirectory()) print(path, found);
    else try { found[path.slice(office.length)] = createHash('sha256').update(readFileSync(path)).digest('hex'); } catch (error) { found[path.slice(office.length)] = error.code; }
  }
  return found;
};
const before = { entry: entry(), office: print(office) };

// ---- the server: the addresses of GitHub, and every way it can fail
const file = (version) => `Bot-Office-Check-Setup-${version}.exe`;
const key = readFileSync(KEY_FILE, 'utf8');
const real = (version) => join(resolve(builds), version, file(version));
const hash = createHash('sha512').update(readFileSync(real(newer))).digest('base64');
const news = { en: ['A better office.', 'Second line.'], fa: ['دفتر بهتر.', 'خط دوم.'] };
const describe = (change = {}) => signed({ version: newer, file: file(newer), size: statSync(real(newer)).size, sha512: hash, date: '2026-12-25', news, ...change }, key);
const plan = { update: describe(), yml: null, ranges: true, cut: null, stall: false, spoil: false, slow: false };
const usual = { ...plan };
let asked = [], sent = 0;
const server = createServer((request, response) => {
  const path = new URL(request.url, 'http://x').pathname;
  asked.push({ path, headers: request.headers });
  if (path === '/latest/download/update.json') return response.end(plan.update);
  const [, version, wanted] = /^\/download\/v([^/]+)\/(.+)$/.exec(path) ?? [];
  const found = version && join(resolve(builds), version, wanted);
  if (!found || !existsSync(found)) { response.statusCode = 404; return response.end(); }
  if (wanted === 'latest.yml') return response.end(plan.yml ? plan.yml(readFileSync(found, 'utf8')) : readFileSync(found));
  const { size } = statSync(found);
  const range = plan.ranges && /^bytes=(\d+)-(\d+)?$/.exec(request.headers.range ?? '');
  const from = range ? Number(range[1]) : 0, to = range?.[2] ? Number(range[2]) : size - 1;
  response.writeHead(range ? 206 : 200, { 'content-length': to - from + 1, ...(plan.ranges && { 'accept-ranges': 'bytes' }), ...(range && { 'content-range': `bytes ${from}-${to}/${size}` }) });
  let gone = 0;
  const stream = createReadStream(found, { start: from, end: to });
  stream.on('data', (part) => {
    if (plan.spoil && wanted.endsWith('.exe')) { part = Buffer.from(part); part[part.length >> 1] ^= 1; }
    sent += part.length; gone += part.length;
    if (plan.cut && wanted.endsWith('.exe') && gone > plan.cut) { stream.destroy(); if (!plan.stall) response.destroy(); return; }
    if (plan.slow && wanted.endsWith('.exe')) { response.write(part); stream.pause(); setTimeout(() => stream.resume(), 50); } else if (!response.write(part)) { stream.pause(); response.once('drain', () => stream.resume()); }
  });
  stream.on('end', () => response.end());
  request.on('close', () => {});
  response.on('close', () => stream.destroy());
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const { port: serves } = server.address();
const wish = (change = {}) => writeFileSync(join(data, 'check-wishes.json'), JSON.stringify({ feed: `http://127.0.0.1:${serves}/`, simulated: true, watched: true, first: 3_600_000, every: 3_600_000, ...change }));

const active = join(data, 'DevToolsActivePort');
/** Looks into the app, whoever started it: it writes down where it listens. */
async function look(ms = 60_000) {
  let browser, said = 'it did not start';
  for (const end = Date.now() + ms; !browser; await wait(200)) {
    if (Date.now() > end) throw new Error(`No app came: ${said}`);
    try {
      const [port] = readFileSync(active, 'utf8').split('\n');
      await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(2000) });
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout: 10_000 });
    } catch (error) { said = error.message.split('\n')[0]; }
  }
  let page;
  for (let i = 0; i < 200 && !page; i++) { page = browser.contexts().flatMap((one) => one.pages()).find((one) => one.url().startsWith('app://')); if (!page) await wait(100); }
  await page.waitForSelector('.app', { timeout: 60_000 });
  await desk(page);
  return page;
}
const running = () => processesOf(root).filter((one) => one.name === EXE);
const none = async (ms = 40_000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (!running().length) return true; await wait(400); } return false; };
async function open(env = {}) {
  spawn(join(home, EXE), [], { env: { ...process.env, ...env }, stdio: 'ignore', detached: true }).unref();
  return look();
}
const close = async (page) => { await page.evaluate(() => window.close()).catch(() => {}); return none(); };
const state = (page) => page.evaluate(() => window.updates.state());
async function until(page, test, ms = 120_000) { let now; for (const end = Date.now() + ms; Date.now() < end; await wait(150)) { now = await state(page); if (test(now)) return now; } say(`  waited in vain: ${test}`); return now; }
const ask = async (page) => { await page.evaluate(() => window.updates.look()); return until(page, (one) => one.phase !== 'looking'); };
const load = async (page) => { await page.evaluate(() => window.updates.load()); return until(page, (one) => one.phase !== 'loading'); };
const versionOf = () => ps(`(Get-Item -LiteralPath '${join(home, EXE)}').VersionInfo.ProductVersion`);
const still = async (page, what, fault) => { const now = await state(page); check(what, now.version === older && now.fault === fault && (await page.locator('.app').count()) === 1, now); };
const kept = (page) => page.evaluate(async () => { const { projects, employees, notes, conversations } = await window.desk.state(); return { projects: projects.length, people: employees.map((one) => one.name).sort(), notes: notes.map((one) => one.text), talks: conversations.map((one) => one.id).sort() }; });
const pending = (where) => join(where, 'bot-office-check-updater', 'pending');
const cached = (where) => (existsSync(pending(where)) ? readdirSync(pending(where)).filter((one) => /\.exe$/.test(one)) : []);

try {
  // ---- an office with people, a chat and a note, made by the app from the sources
  let whole;
  {
    const { app, page } = await start({ data, fresh: false, project, size: [1100, 700] });
    await page.evaluate(async () => { const { desk: engine } = window; await engine.setSettings({ welcomed: true, language: 'en', theme: 'light', lookForUpdates: false }); await engine.addProject(); });
    const talk = await page.evaluate(async () => {
      const { desk: engine } = window, { projects: [one] } = await engine.state();
      await engine.saveNote({ projectId: one.id, text: 'این یادداشت می‌ماند.' });
      const sara = await engine.saveEmployee({ name: 'Sara', title: 'Writer', job: '', provider: 'fake', model: 'fake', effort: null, level: 'full', approver: 'ceo', extra: '', role: 'writer', desk: null });
      await engine.setRoutes([{ from: 'pm', to: sara.id }]);
      const id = await engine.newConversation(one.id, 'Kept');
      const talked = typeof id === 'string' ? id : id.id;
      await engine.sendToPm(talked, 'hello');
      return talked;
    });
    await untilState(page, (one) => one.works.length === 0);
    say(`  conversation ${talk}`);
    whole = await kept(page);
    await app.close();
  }
  say(`  ${JSON.stringify(whole)}`);
  check('there is something to keep', whole.projects === 1 && whole.people.length > 1 && whole.notes.length === 1 && whole.talks.length > 0, whole);
  check('the older one is installed', (await install(home, '/S', real(older))) === 0 && versionOf().startsWith(older.split('-')[0]), versionOf());
  const persian = { LOCALAPPDATA: local };

  // ---- off means no request at all
  wish({ first: 500, every: 1000 });
  let page = await open(persian);
  await wait(6000);
  check('switched off, it asks nothing', asked.length === 0 && (await state(page)).phase === 'idle', asked);
  await page.evaluate(() => window.desk.setSettings({ lookForUpdates: true }));
  await until(page, (one) => one.phase === 'found');
  check('switched on, it finds the new one by itself', (await state(page)).offer?.version === newer, await state(page));
  check('a quiet sign says so', await page.locator('button.fresh:not(.full-sign)').isVisible());
  await close(page);
  wish();
  page = await open(persian);

  // ---- what must not be offered
  const other = JSON.parse(plan.update);
  plan.update = JSON.stringify({ ...other, signature: Buffer.alloc(64, 7).toString('base64') });
  await ask(page); await still(page, 'a wrong signature is refused', 'refused');
  plan.update = JSON.stringify({ ...other, update: other.update.replace('better', 'worse') });
  await ask(page); await still(page, 'a changed description is refused', 'refused');
  plan.update = describe({ version: '1.1.0', file: file('1.1.0') });
  check('an older version is no news', (await ask(page)).phase === 'newest' && (await state(page)).offer === null, await state(page));
  plan.update = usual.update;
  for (const [what, change] of [['another hash in latest.yml', (text) => text.replaceAll(hash, Buffer.alloc(64, 1).toString('base64'))], ['another file in latest.yml', (text) => text.replace('url: ', 'url: http://127.0.0.1:1/')], ['another version in latest.yml', (text) => text.replace(newer, '9.0.0')]]) {
    plan.yml = change;
    await ask(page); await still(page, `${what} is refused`, 'refused');
  }
  plan.yml = () => 'nonsense: [';
  const odd = await ask(page);
  check('an unreadable latest.yml changes nothing', odd.offer === null && odd.fault !== null, odd);
  plan.yml = null;
  wish({ feed: 'http://127.0.0.1:1/' });
  await close(page);
  page = await open(persian);
  await ask(page); await still(page, 'without a server it says so', 'offline');
  await close(page);
  wish();
  page = await open(persian);

  // ---- what goes wrong while it loads
  check('it finds the new one', (await ask(page)).phase === 'found', await state(page));
  plan.spoil = true;
  await load(page); await still(page, 'a file with another hash is refused', 'refused');
  check('and it is deleted', cached(local).length === 0, cached(local));
  plan.spoil = false;
  plan.cut = 20_000_000;
  await load(page); await still(page, 'a server that breaks off', 'stopped');
  plan.stall = true;
  await load(page); await still(page, 'a server that falls silent', 'stopped');
  Object.assign(plan, { cut: null, stall: false, slow: true });
  await page.evaluate(() => window.updates.load());
  await until(page, (one) => one.loaded?.done > 1_000_000);
  check('it closes in the middle of a download', await close(page), running());
  plan.slow = false;
  page = await open(persian);
  check('and starts again as the old one', (await state(page)).version === older && (await state(page)).fault === null, await state(page));

  // ---- a file that is changed after it was loaded
  await ask(page);
  sent = 0;
  plan.ranges = false;
  const first = await load(page);
  check(`it loads from a server without ranges (${(sent / 1e6).toFixed(1)} MB)`, first.phase === 'ready', first);
  const [one] = cached(local);
  check('into the folder with Persian letters', Boolean(one), cached(local));
  appendFileSync(join(pending(local), one), 'x');
  await page.evaluate(() => window.updates.install('free'));
  await until(page, (now) => now.fault !== null);
  await still(page, 'a file changed after loading is not started', 'refused');
  check('and it is deleted too', !cached(local).includes(one), cached(local));

  // ---- Windows does not let the installer start
  await load(page);
  const barred = join(pending(local), cached(local)[0]);
  execFileSync('icacls', [barred, '/deny', '*S-1-1-0:(X)'], { stdio: 'ignore' });
  await page.evaluate(() => window.updates.install('free'));
  await until(page, (now) => now.phase === 'leaving', 5000).catch(() => {});
  await wait(3000);
  page = await look();
  await still(page, 'an installer that may not start: the old one comes back and says so', 'installer');
  check('with a sign over the office', await page.locator('button.fresh:not(.full-sign)').isVisible());
  execFileSync('icacls', [barred, '/remove:d', '*S-1-1-0'], { stdio: 'ignore' });
  await page.evaluate(() => window.updates.seen());

  // ---- as a person does it, while somebody works
  check('the fault is gone after reading', (await state(page)).fault === null);
  await ask(page);
  // an older conversation is open, with something half written
  await page.evaluate(async () => { const { desk: engine } = window; await engine.newConversation((await engine.state()).projects[0].id, 'Newer'); });
  whole = await kept(page);
  if (await page.locator('.doorway .enter').count()) await page.locator('.doorway .enter').click();
  await page.locator('textarea').first().fill('half a thought');
  const heading = () => page.evaluate(() => JSON.parse(sessionStorage.getItem('kept') ?? '{}'));
  await wait(500);
  const opened = await heading();
  await page.click('button.fresh:not(.full-sign)');
  await page.locator('dialog .main').click();
  await until(page, (now) => now.phase === 'ready');
  await page.evaluate(async (talk) => { await window.desk.sendToPm(talk, 'slow please'); }, opened.conversationId);
  await untilState(page, (now) => now.works.length > 0);
  await wait(3000);
  const waits = await until(page, (now) => now.hold === 'work', 5000);
  check('it knows that somebody works', waits.hold === 'work', waits);
  await page.locator('dialog .main').click();
  const began = Date.now();
  let idle = 0;
  while (Date.now() - began < 180_000) {
    const now = await page.evaluate(async () => (await window.desk.state()).works.length).catch(() => null);
    if (now === null) break;
    if (now > 0) idle = 0; else idle ||= Date.now();
    await wait(200);
  }
  check(`it closed only after the work was done (${((Date.now() - began) / 1000).toFixed(0)} s, ${((Date.now() - idle) / 1000).toFixed(0)} s of them quiet)`, idle > 0 && Date.now() - began > 20_000, idle);
  // a moment for the installer, which has no window
  await wait(2000);
  page = await look(120_000);
  check('the new version is there by itself', (await state(page)).version === newer && versionOf().length > 0, await state(page));
  check('from the same folder', running().length > 0 && registered()[0]?.DisplayVersion === newer, registered());
  const now = await kept(page);
  check('with the same people, notes and conversations', JSON.stringify({ ...now, talks: now.talks }) === JSON.stringify(whole), now);
  check('the same conversation is open, with the same half written words', (await page.locator('textarea').first().inputValue()) === 'half a thought' && (await heading()).conversationId === opened.conversationId && whole.talks.length === 2, { opened, now: await heading() });
  check('it says once that it was updated', (await page.locator('.fresh.told').innerText()).includes(newer), await page.locator('.fresh:not(.full-sign)').allInnerTexts());
  await page.locator('.fresh.told button').click();
  await wait(500);
  check('and not again', (await page.locator('.fresh:not(.full-sign)').count()) === 0);
  await close(page);
  // the usual way of reading a shortcut shows Persian letters as question marks, so its bytes are looked at
  check('the shortcuts lead to it', links().length === 2 && links().every((link) => readFileSync(link.file).includes(Buffer.from(join(home, EXE), 'utf16le'))), links());

  // ---- again with the old installer beside it, so that only the changed blocks are loaded; installed when the user closes the app
  await install(home, '/S', real(older));
  // what an earlier run of this check left
  rmSync(pending(process.env.LOCALAPPDATA), { recursive: true, force: true });
  Object.assign(plan, { ...usual });
  page = await open();
  const talk = whole.talks[0];
  check('the older one is back for a second try', (await state(page)).version === older && (await kept(page)).talks.includes(talk), await state(page));
  await ask(page);
  sent = 0;
  const second = await load(page);
  check(`only what changed is loaded: ${(sent / 1e6).toFixed(1)} of ${(statSync(real(newer)).size / 1e6).toFixed(1)} MB`, second.phase === 'ready' && sent < statSync(real(newer)).size / 2, second);
  await page.evaluate(() => window.updates.install('close'));
  await wait(8000);
  check('it waits for the user', (await state(page)).phase === 'ready' && (await state(page)).plan === 'close', await state(page));
  await close(page);
  for (let i = 0; i < 90 && registered()[0]?.DisplayVersion !== newer; i++) await wait(1000);
  await wait(6000);
  check('it updated itself after it was closed, and stays closed', registered()[0]?.DisplayVersion === newer && running().length === 0, { registered: registered(), running: running() });
  page = await open();
  check('and the next start is the new one', (await state(page)).version === newer && (await state(page)).from === older, await state(page));
  check('it is the newest', (await ask(page)).phase === 'newest', await state(page));
  await close(page);

  // ---- what left the computer
  const names = [...new Set(asked.flatMap((every) => Object.keys(every.headers)))].sort();
  say(`  headers: ${names.join(', ')}; ${[...new Set(asked.map((every) => every.headers['user-agent']))].join(' | ')}`);
  check('no id of the installation was sent', !names.some((every) => /staging|user-id|cookie|language/.test(every)), names);
  check('and none was made', !existsSync(join(data, '.updaterId')));
} catch (error) { failed++; say('BAD ', error.stack); } finally {
  server.close();
  for (const one of running()) try { process.kill(one.id); } catch { /* gone */ }
  await wait(1500);
  await uninstall(home).catch(() => {});
  // the folder was not there when this began
  cpSync(data, join(root, 'data'), { recursive: true });
  rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}
const after = { entry: entry(), office: print(office) };
check('nothing is left', links().length === 0 && registered().length === 0 && running().length === 0, { links: links(), registered: registered() });
check("the user's own entry in Windows is the same", after.entry === before.entry);
const changed = [...new Set([...Object.keys(before.office), ...Object.keys(after.office)])].filter((path) => before.office[path] !== after.office[path]);
// an office that is open meanwhile writes to its own store of drawn pictures
const isOpen = JSON.parse(ps("ConvertTo-Json -Compress @(Get-Process -Name 'Bot Office' -ErrorAction SilentlyContinue | ForEach-Object { $_.Id }); exit 0") || '[]').length > 0;
const differs = isOpen ? changed.filter((path) => !/Cache[\\/]/.test(path)) : changed;
check(`the user's own office is the same, byte for byte (${Object.keys(after.office).length} files)`, differs.length === 0, differs);
if (changed.length > differs.length) say(`  it is open, and ${changed.length - differs.length} files of its graphics cache changed`);
say(failed ? `${failed} faults` : 'the app updates itself');
process.exit(failed ? 1 : 0);
