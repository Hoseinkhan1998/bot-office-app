// Drives the browser of the office in both languages with an ordinary and a hostile page, and takes pictures.
// Usage: node scripts/browser-check.mjs [folder for the pictures]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer as createSecure } from 'node:https';
import { join, resolve } from 'node:path';
import { pages } from './pages.mjs';
import { openNotes, start } from './shell.mjs';

const folder = resolve(process.argv[2] ?? 'out/browser-pictures');
mkdirSync(folder, { recursive: true });
let bad = 0;
const check = (what, fine, seen) => { if (!fine) bad++; console.log(fine ? 'ok  ' : 'BAD ', what, fine ? '' : JSON.stringify(seen)); };

const site = await pages();
// a certificate nobody vouches for
const keys = resolve('out/browser-keys');
mkdirSync(keys, { recursive: true });
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-keyout', join(keys, 'key.pem'), '-out', join(keys, 'cert.pem')], { stdio: 'ignore', env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
const secure = createSecure({ key: readFileSync(join(keys, 'key.pem')), cert: readFileSync(join(keys, 'cert.pem')) }, (_request, response) => response.writeHead(200, { 'content-type': 'text/html' }).end('<title>Secure</title><h1>Secure page</h1>'));
await new Promise((done) => secure.listen(0, done));
const securePort = secure.address().port;

const launch = (fresh) => start({ data: 'out/browser-check', fresh, size: [1366, 768], args: ['--disable-features=CalculateNativeWinOcclusion'] });
let { app, page, problems, work, folder: data } = await launch(true);
mkdirSync(join(work, 'sub'), { recursive: true });
const server = "const http=require('http');console.log(Object.keys(process.env).filter(k=>/CLAUDE|ANTHROPIC|BOT_OFFICE|TOKEN/i.test(k)).join()||'clean');const c=require('child_process').spawn(process.execPath,['-e','setInterval(()=>{},1e3)'],{detached:true,stdio:'ignore'});console.log('child '+c.pid);const s=http.createServer((q,r)=>r.end('<title>Mine</title><h1>My project</h1>'));setTimeout(()=>s.listen(0,'127.0.0.1',()=>console.log('Local: http://localhost:'+s.address().port+'/')),700)";
writeFileSync(join(work, 'server.cjs'), server);
writeFileSync(join(work, 'index.html'), '<!doctype html><title>Plain</title><h1>Plain page</h1>');
writeFileSync(join(work, '.env'), 'SECRET=1');
const scripts = (dev) => writeFileSync(join(work, 'package.json'), JSON.stringify({ scripts: { predev: 'echo before', dev, build: 'echo built' } }));
scripts('node server.cjs');

const pid = await app.evaluate(() => process.pid);
const shot = (name) => execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/window-shot.ps1', String(pid), join(folder, `${name}.png`)]);
const state = () => page.evaluate(() => window.browser.state());
const until = async (what, test, ms = 15000) => {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) { try { last = await test(); } catch (error) { if (error.code !== 'EBUSY') throw error; last = null; } if (last) return last; await page.waitForTimeout(120); }
  check(what, false, await state());
  return null;
};
const tabOf = (now) => now.tabs.find((one) => one.id === now.active);
const loaded = (part) => until(`opens ${part}`, async () => { const now = tabOf(await state()); return !now.loading && !now.fault && now.url.includes(part) && now; });
/** Runs something in the page that is on screen, as its own script. */
const inside = (code, gesture = false) => app.evaluate(({ webContents, BrowserWindow }, [script, touched]) => {
  const own = BrowserWindow.getAllWindows()[0].webContents;
  const view = BrowserWindow.getAllWindows()[0].contentView.children.find((one) => one.webContents && one.webContents !== own && one.getVisible());
  return view.webContents.executeJavaScript(script, touched);
}, [code, gesture]);
/** A real mouse, as far as the page can tell. */
const mouse = (kind, x, y) => app.evaluate(({ BrowserWindow }, [type, at, down]) => {
  const own = BrowserWindow.getAllWindows()[0].webContents;
  const view = BrowserWindow.getAllWindows()[0].contentView.children.find((one) => one.webContents && one.webContents !== own && one.getVisible());
  view.webContents.sendInputEvent({ type: 'mouseMove', x: at, y: down });
  if (type === 'click') for (const one of ['mouseDown', 'mouseUp']) view.webContents.sendInputEvent({ type: one, x: at, y: down, button: 'left', clickCount: 1 });
}, [kind, x, y]);
const views = () => app.evaluate(({ BrowserWindow }) => {
  const own = BrowserWindow.getAllWindows()[0].webContents;
  return BrowserWindow.getAllWindows()[0].contentView.children.filter((one) => one.webContents && one.webContents !== own && one.getVisible()).map((one) => one.getBounds());
});
const place = () => page.evaluate(() => { const { x, y, width, height } = document.querySelector('.screen').getBoundingClientRect(); return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) }; });
const fits = async (what) => {
  await page.waitForTimeout(350);
  const [now, room] = [await views(), await place()];
  check(`the page fits: ${what}`, now.length === 1 && Object.keys(room).every((key) => Math.abs(room[key] - now[0][key]) <= 1), { now, room });
};
const go = async (text) => {
  // the window hears of a chosen tab a moment after the state has it
  const { url } = tabOf(await state());
  await page.waitForFunction((now) => document.activeElement?.className === 'address' || document.querySelector('.address').value === now, url);
  await page.fill('.address', text); await page.press('.address', 'Enter');
};
const alive = (id) => { try { process.kill(id, 0); return true; } catch { return false; } };

await page.evaluate(async (project) => { await window.desk.setSettings({ welcomed: true, language: 'fa' }); void project; }, work);
await page.evaluate(() => window.desk.addProject());
await page.evaluate(() => { window.old = true; sessionStorage.clear(); location.reload(); }).catch(() => {});
await page.waitForFunction(() => window.officeDebug && !window.old, null, { timeout: 30000 });

// ------------------------------------------------------------- opening
await page.click('.menu .web');
await page.waitForSelector('.browser .screen');
shot('01-empty-fa');
const frames = await page.evaluate(async () => { const one = window.officeDebug.frames?.() ?? null; await new Promise((done) => setTimeout(done, 700)); return [one, window.officeDebug.frames?.() ?? null]; });
check('the office goes on beside the browser', frames[0] !== null && frames[1] > frames[0], frames);
await go(String(site.port));
await loaded(`localhost:${site.port}/`);
await fits('chat closed');
shot('02-page-fa');
await page.click('.doorway .enter');
await fits('chat open');
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1180, 700));
await fits('smaller window');
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1366, 768));
await page.click('.group button:nth-child(1)');
await fits('phone');
check('the phone is 390 wide', (await inside('innerWidth')) === 390, await inside('innerWidth'));
shot('03-phone-fa');
await page.click('.group button:nth-child(3)');
await fits('full width again');

// ------------------------------------------------------------- pointing
const button = await inside('(()=>{const r=buy.getBoundingClientRect();return [r.x+20,r.y+20]})()');
await page.click('.pick');
await page.waitForTimeout(300);
await mouse('move', ...button);
await page.waitForTimeout(500);
shot('04-pointing-fa');
await mouse('click', ...button);
await page.waitForSelector('.page-card', { timeout: 8000 });
const card = await page.textContent('.page-card pre');
check('the card names page, element, size and text', card.includes(`localhost:${site.port}`) && card.includes('Element: #buy') && card.includes('Byu now') && /Size: \d+ × \d+/.test(card), card);
check('hidden words stay out', !card.includes('HIDDEN') && !/[\u200b\u{e0000}-\u{e007f}]/u.test(card), card);
check('the click did not reach the page', (await inside('said.textContent')) === 'nothing', await inside('said.textContent'));
check('the card has a picture', await page.locator('.page-card img').count() === 1);
// Whoever has the keyboard, a user's Escape must end it every time. The key goes where the focus really is, as Windows sends
// it: to the page after a click on the button, to our own page after a click in the chat. Playwright's keyboard always types
// into our own page, even when it has no focus, so it would press a key nobody pressed.
{
  const lost = [];
  for (let i = 0; i < 24; i++) {
    const way = ['page', 'ours', 'chat'][i % 3];
    await page.click('.pick');
    if (way !== 'page') await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.focus());
    if (way === 'chat') await page.focus('.composer textarea');
    await page.waitForTimeout([0, 30, 200][Math.floor(i / 3) % 3]);
    const at = await app.evaluate(({ webContents, BrowserWindow }) => {
      const own = BrowserWindow.getAllWindows()[0].webContents, to = webContents.getFocusedWebContents();
      for (const type of ['keyDown', 'keyUp']) to?.sendInputEvent({ type, keyCode: 'Escape' });
      return to === own ? 'ours' : to ? 'page' : 'nobody';
    });
    await page.waitForTimeout(250);
    if ((await state()).picking) { lost.push(`${i} ${way}, focus: ${at}`); await page.evaluate(() => window.browser.pick(false)); await page.waitForTimeout(100); }
    if (!(await page.locator('.composer').count())) { lost.push(`${i} ${way}, focus: ${at}: the chat was closed`); break; }
  }
  check('Escape ends it every time, wherever the keyboard is', lost.length === 0, lost);
}
await page.click('.browser .errors');
await until('errors reach the message box', async () => (await page.locator('.page-card').count()) === 2);
const errors = await page.locator('.page-card pre').nth(1).textContent();
check('console and failed requests are there', errors.includes('basket is broken') && errors.includes('404'), errors);
await page.click('.tell button:nth-of-type(4)');
await until('a picture of the whole page', async () => (await page.locator('.page-card').count()) === 3);
const tall = await page.locator('.page-card img').last().evaluate((one) => one.naturalHeight);
check('the picture shows the whole page', tall > 2000, tall);
shot('05-cards-fa');
await page.locator('.page-card > .quiet').last().click();
check('a card can be taken away', await page.locator('.page-card').count() === 2);
await page.fill('.composer textarea', 'دکمه غلط املایی دارد، درستش کنید');
await page.keyboard.press('Enter');
await until('the message goes', async () => (await page.locator('.page-card').count()) === 0);
const sent = await page.evaluate(async () => { const { conversations } = await window.desk.state(); const all = await window.desk.events({ conversationId: conversations.at(-1).id, types: ['message'] }); return Promise.all((all[0].data.files ?? []).map((one) => window.desk.attachment(one.id))); });
check('exactly the card was sent', sent.some((one) => one.data === card) && sent.some((one) => one.data === errors), sent.map((one) => one.name));

// ------------------------------------------------------------- windows of the office
await page.click('.chat [data-do=close]');
await page.waitForSelector('.doorway .card.ask');
await fits('chat closed again');
const card2 = await page.locator('.doorway .card.ask').boundingBox();
const [over] = await views();
check('a question of the team lies beside the page', card2.x + card2.width <= over.x + 1, [card2, over]);
shot('18-question-fa');
await page.click('.doorway .enter');
await openNotes(page);
await page.waitForSelector('dialog[open]');
await page.waitForTimeout(600);
check('a window of the office is above the page', (await views()).length === 0, await views());
shot('06-window-fa');
await page.keyboard.press('Escape');
await fits('after the window');

// ------------------------------------------------------------- tabs, pop-ups, addresses
await inside('scrollTo(0,0)');
const link = await inside('(()=>{const r=tab.getBoundingClientRect();return [r.x+8,r.y+8]})()');
await mouse('click', ...link);
await loaded('/second');
check('a clicked pop-up is a tab', (await state()).tabs.length === 2);
await page.locator('.tab button[role=tab]').first().click();
await loaded(`:${site.port}/`);
// a sign-in in a small window of its own, which answers the page that opened it, also when it is opened empty first
for (const hash of ['', '#empty']) {
  await go(`${site.at}/asks${hash}`);
  await loaded('/asks');
  const asking = tabOf(await state()).id, count = (await state()).tabs.length;
  await mouse('click', 60, 60);
  await loaded('/signs');
  await fits(`a small window is a tab ${hash}`);
  const signs = await app.evaluate(({ BrowserWindow }) => { const [window] = BrowserWindow.getAllWindows(); const one = window.contentView.children.find((it) => it.webContents && it.getVisible() && it.webContents !== window.webContents).webContents; const { sandbox, contextIsolation, nodeIntegration } = one.getLastWebPreferences(); return { windows: BrowserWindow.getAllWindows().length, sandbox, contextIsolation, nodeIntegration, agent: one.getUserAgent(), own: one.session === window.webContents.session }; });
  check('it has the same walls as every tab', signs.sandbox && signs.contextIsolation && !signs.nodeIntegration && !signs.own && !/Electron|bot-office/i.test(signs.agent) && (await inside('typeof require + typeof process')) === 'undefinedundefined', signs);
  await mouse('click', ...(await inside('(()=>{const r=yes.getBoundingClientRect();return [r.x+20,r.y+20]})()')));
  await until('the user is back at the page that asked', async () => { const now = await state(); return now.active === asking && now.tabs.length === count; });
  await until('the page heard the answer', async () => (await inside('said.textContent').catch(() => null /* the view comes back a moment after its tab */)) === `http://127.0.0.1:${site.port} signed in`);
}
await inside('window.open("/second","x","width=300");0');
await page.waitForTimeout(400);
check('no small window without a click', tabOf(await state()).url.includes('/asks'), await state());
if (await page.locator('.strip[role=status] .quiet').count()) await page.locator('.strip[role=status] .quiet').first().click();
await go(`${site.at}/`);
await loaded(`:${site.port}/`);
for (const text of ['file:///C:/Windows/win.ini', 'javascript:alert(1)', 'app://office/index.html', 'ms-settings:display']) {
  await go(text);
  await page.waitForSelector('.strip.trouble');
  check(`the address bar refuses ${text}`, tabOf(await state()).url.includes(`:${site.port}/`));
  await page.click('.strip.trouble .quiet');
}
await page.fill('.address', '');
await go('9');
await page.waitForSelector('.strip.trouble'); await page.click('.strip.trouble .quiet');
await go('localhost:9');
await until('cannot connect', async () => tabOf(await state()).fault?.kind === 'connect');
await page.waitForSelector('.screen [role=alert]');
shot('07-no-connection-fa');
await go(`https://localhost:${securePort}`);
await until('bad certificate', async () => tabOf(await state()).fault?.kind === 'certificate');
await page.waitForSelector('.screen [role=alert]');
check('nothing of the page is shown', (await views()).length === 0);
shot('08-certificate-fa');
await page.locator('.screen .buttons button').nth(1).click();
await loaded(`:${securePort}`);
await go(`https://127.0.0.2:${securePort}`);
await until('another address asks again', async () => tabOf(await state()).fault?.kind === 'certificate');

// ------------------------------------------------------------- the hostile page
await page.evaluate(async () => { await window.desk.setSettings({ language: 'en' }); window.old = true; location.reload(); }).catch(() => {});
await page.waitForFunction(() => window.officeDebug && !window.old && document.querySelector('.browser .address'), null, { timeout: 30000 });
check('a restarted window shows the browser again', true);
const before = await page.evaluate(() => window.desk.state());
await go(`${site.at}/hostile`);
await loaded('/hostile');
await app.evaluate(({ session }) => { globalThis.codes = []; session.fromPartition('persist:browser').webRequest.onCompleted((details) => { globalThis.codes.push([details.url, details.statusCode]); }); });
const ports = execFileSync('powershell.exe', ['-NoProfile', '-Command', `Get-NetTCPConnection -State Listen -OwningProcess ${pid} | ForEach-Object LocalPort`]).toString().split(/\s+/).filter(Boolean);
// the test tools listen too; the office is the one that asks for its key
const codesOf = await Promise.all(ports.map((port) => fetch(`http://127.0.0.1:${port}/mcp`, { method: 'POST', body: '{}' }).then((answer) => answer.status, () => 0)));
check('the tool server of the office runs and asks for its key', codesOf.includes(401), [ports, codesOf]);
const tool = `http://127.0.0.1:${ports[codesOf.indexOf(401)]}/mcp`;
const out = await inside(`tryAll(${JSON.stringify(tool)})`, true);
console.log('     ', JSON.stringify(out));
check('no Node and nothing of ours', out.node === 'undefined'.repeat(3) && out.preload === 'undefined'.repeat(2), out);
for (const what of ['camera', 'microphone', 'screen', 'location', 'clipboard', 'usb', 'hid', 'serial', 'bluetooth', 'office', 'file', 'tool']) check(`refused: ${what}`, out[what] === 'refused', out[what]);
check('refused: notifications', out.notifications === 'denied', out.notifications);
const codes = await app.evaluate(() => globalThis.codes);
check('the tool server refuses the page', codes.filter(([url]) => url.startsWith(tool)).length > 0 && codes.filter(([url]) => url.startsWith(tool)).every(([, code]) => code === 403), codes);
await page.waitForSelector('.strip[role=status]');
shot('09-refused-en');
check('letters that turn a name around are gone', !/[\u202a-\u202e]/.test(tabOf(await state()).title), tabOf(await state()).title);
const many = (await state()).tabs.length;
await inside('window.open("/second");0');
await page.waitForTimeout(500);
check('no pop-up without a click', (await state()).tabs.length === many);
for (const url of ['file:///C:/Windows/win.ini', 'app://office/index.html', 'ms-settings:display', 'data:text/html,x']) await inside(`location.href=${JSON.stringify(url)};0`, true);
await inside('const f=document.createElement("iframe");f.src="file:///C:/Windows/win.ini";document.body.append(f);0');
await page.waitForTimeout(600);
check('the page cannot leave the web', tabOf(await state()).url.endsWith('/hostile') && (await inside('location.href')).endsWith('/hostile'));
await page.click('.pick');
await page.waitForTimeout(300);
await inside('fake();0');
await page.waitForTimeout(600);
check('the page cannot fake a pick', (await state()).picking && (await page.locator('.page-card').count()) === 0);
await page.click('.pick');
const after = await page.evaluate(() => window.desk.state());
check('the office is unchanged', JSON.stringify(after.employees.map((one) => [one.id, one.level])) === JSON.stringify(before.employees.map((one) => [one.id, one.level])) && after.projects.length === before.projects.length);
await app.evaluate(({ BrowserWindow }) => { const own = BrowserWindow.getAllWindows()[0].webContents; BrowserWindow.getAllWindows()[0].contentView.children.find((one) => one.webContents && one.webContents !== own && one.getVisible()).webContents.forcefullyCrashRenderer(); });
await until('a crash is told', async () => tabOf(await state()).fault?.kind === 'crashed');
await page.waitForSelector('.screen [role=alert]');
shot('10-crashed-en');
await page.click('.screen .buttons .main');
await loaded('/hostile');
await go(`${site.at}/second`);
await loaded('/second');
const open = (await state()).tabs.length;
await page.locator('.tabs > .quiet:not(.home, [data-do])').click();
await page.waitForFunction(() => document.querySelector('.address').value === '');
await go(`${site.at}/second`);
await loaded('/second');
await inside('setTimeout(() => window.close(), 50);0');
await page.waitForTimeout(700);
check('a page that closes itself takes only its tab', (await state()).tabs.length <= open + 1 && (await views()).length === 1, await state());
if ((await state()).tabs.length > open) await page.locator('.tab .quiet').last().click();

// ------------------------------------------------------------- downloads
await go(`${site.at}/file`);
await page.waitForSelector('.strip.ask');
await until('it has arrived', async () => (await state()).download?.size);
const asked = (await state()).download;
check('a download asks with name, size and place', /^[\w. ]*ces\.txt$/.test(asked?.name) && asked.size === 16000 && asked.place === join(data, 'saved', asked.name), asked);
shot('11-download-en');
check('nothing is saved before the answer', !existsSync(asked.place));
await page.locator('.strip.ask button').nth(2).click();
await until('refused', async () => !(await state()).download);
check('a refused file is not there', !existsSync(asked.place));
await page.waitForSelector('.strip.ask', { state: 'detached' });
await go(`${site.at}/file`);
await page.waitForSelector('.strip.ask');
await page.locator('.strip.ask button').nth(0).click();
await until('saved', async () => existsSync(asked.place) && readFileSync(asked.place).length === 16000);

// ------------------------------------------------------------- the project
await page.click('.bar:not(.tell) > button:last-child');
await page.waitForSelector('.runner .command');
check('the exact command with its first step', (await page.textContent('.runner .command')) === '(echo before) && (node server.cjs)', await page.textContent('.runner .command'));
shot('12-run-en');
scripts('node other.cjs');
await page.click('.runner .main');
await page.waitForSelector('.strip.trouble');
check('a changed command does not start', (await state()).runs.length === 0, (await state()).runs[0]);
await until('the new command is shown', async () => (await page.textContent('.runner .command')).includes('other.cjs'));
await page.click('.strip.trouble .quiet');
scripts('node server.cjs');
await page.click('.bar:not(.tell) > button:last-child'); await page.click('.bar:not(.tell) > button:last-child');
await until('read again', async () => (await page.textContent('.runner .command')).includes('server.cjs'));
const runIt = async () => {
  await page.click('.runner .main');
  await until('the project opens by itself', async () => { const now = await state(); return now.runs[0]?.address && tabOf(now).url === now.runs[0].address && !tabOf(now).loading; }, 40000);
  return page.evaluate(() => window.browser.output().then((all) => Object.values(all).join('\n')));
};
const said = await runIt();
check('nothing of other tools in its environment', said.includes('clean'), said);
shot('13-running-en');
await fits('with the output open');
const child = Number(/child (\d+)/.exec(said)?.[1]);
check('its own child runs', alive(child));
await page.click('.runner .danger');
await until('stopped', async () => (await state()).runs[0]?.status === 'stopped');
check('stopping ends what it started', !alive(child));
await page.locator('.runner button', { hasText: 'Open the page' }).click();
await until('the page of the folder', async () => tabOf(await state()).title === 'Plain');
const at = (await state()).runs[0].address;
const codeOf = async (path, options) => (await fetch(at + path, options)).status;
check('hidden files are not served', (await codeOf('.env')) === 404 && (await codeOf('..%2f..%2f..%2fpackage.json')) === 404 && (await codeOf('package.json')) === 200);
await page.click('.runner .danger');
await until('stopped', async () => (await state()).runs[0]?.status === 'stopped');

// ------------------------------------------------------------- after a restart
// what is typed before the window has changed to the tab belongs to the tab before; a busy computer needs a moment
const [firstTab] = (await state()).tabs;
await page.locator('.tab button[role=tab]').first().click();
await until('the window shows the first tab', async () => (await page.inputValue('.address')) === firstTab.url);
await go(String(site.port));
await until('the shop with its name', async () => { const now = tabOf(await state()); return now.id === firstTab.id && now.url === `http://localhost:${site.port}/` && now.title === 'Small shop' && !now.loading; });
const last = await runIt();
const tabs = (await state()).tabs.map((one) => one.url);
const orphan = Number(/child (\d+)/.exec(last)?.[1]);
check('no errors in our own window', problems.length === 0, problems);
await page.click('.browser .home');
// what was open is written down a few seconds later
await page.waitForTimeout(6000);
// how long Chromium waits before it writes grows with what was written lately, so a crash may still bring the browser back open; here it is written now
await app.evaluate(({ session }) => session.defaultSession.flushStorageData());
await page.waitForTimeout(500);
// as in a crash: nobody can tidy up
process.kill(pid, 'SIGKILL');
// the helper has to notice it first, which takes longer on a busy computer
const killed = Date.now();
while (alive(orphan) && Date.now() - killed < 20_000) await new Promise((done) => setTimeout(done, 100));
console.log(`the project ended ${((Date.now() - killed) / 1000).toFixed(1)}s after the app`);
check('a crash of the app ends the project', !alive(orphan));
await app.close().catch(() => {});
({ app, page, problems } = await launch(false));
site.seen.length = 0;
const back = await state();
check('tabs come back asleep', back.tabs.length === tabs.length && back.tabs.every((one) => one.asleep || !one.url), back.tabs);
check('nothing is loaded before the browser opens', site.seen.length === 0, site.seen);
await page.waitForFunction(() => window.officeDebug && !window.old, null, { timeout: 30000 });
await page.click('.menu .web');
await page.locator('.tab', { hasText: 'Small shop' }).first().locator('button').first().click();
await loaded(`:${site.port}/`);
await page.click('.bar:not(.tell) > .quiet:nth-last-child(2)');
await page.click('.strip .danger');
await until('all data is gone', async () => { const now = await state(); return now.tabs.length === 1 && !now.tabs[0].url; });
await page.click('.browser .home');
await page.waitForTimeout(800);
check('the office is drawn again', await page.evaluate(async () => { const one = window.officeDebug.frames(); await new Promise((done) => setTimeout(done, 700)); return window.officeDebug.frames() > one; }));
const sizes = await page.evaluate(() => [document.querySelector('canvas').getBoundingClientRect().width, document.querySelector('.stage').getBoundingClientRect().width]);
check('the office has its right size', Math.abs(sizes[0] - sizes[1]) <= 1, sizes);
await app.close();
site.close();
secure.close();
console.log(bad ? `${bad} faults` : 'the browser is fine');
process.exit(bad ? 1 : 0);
