// The accounts window with tools of our own, in a made-up home: `node scripts/accounts-check.mjs [folder for pictures]`.
// No real tool is started and no real account is asked. Needs `npm run build`.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';
import { start } from './shell.mjs';

const base = resolve('out/accounts-check'), home = join(base, 'home'), play = join(base, 'play'), pictures = process.argv[2];
rmSync(base, { recursive: true, force: true });
for (const one of [home, play, join(home, 'AppData/Local/Microsoft/WindowsApps'), join(home, 'AppData/Roaming')]) mkdirSync(one, { recursive: true });
if (pictures) mkdirSync(pictures, { recursive: true });
const tool = join(base, 'pretend.exe');
execFileSync('C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe', ['/nologo', `/out:${tool}`, resolve('scripts/tools/Pretend.cs')]);
const AT = { claude: join(home, '.local/bin/claude.exe'), codex: join(home, '.vscode/extensions/openai.chatgpt-26.1.2-win32-x64/bin/windows-x86_64/codex.exe'), agy: join(home, 'AppData/Local/agy/bin/agy.exe') };
const bring = (name) => { mkdirSync(dirname(AT[name]), { recursive: true }); copyFileSync(tool, AT[name]); };
const mode = (name, how) => writeFileSync(join(play, `${name}.txt`), how);
const out = (name) => rmSync(join(play, `${name}.in`), { force: true });
const logins = (name) => (existsSync(join(play, `${name}.log`)) ? readFileSync(join(play, `${name}.log`), 'utf8').trim().split('\n') : []);
const lives = (line) => { try { process.kill(Number(line.split(' ')[1]), 0); return true; } catch { return false; } };
let bad = 0;
const check = (what, ok, seen = '') => { console.log(ok ? 'ok  ' : 'BAD ', what, ok ? '' : seen); if (!ok) bad++; };

const kept = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/_proxy$/i.test(key)));
for (const key of Object.keys(process.env)) if (!(key in kept)) delete process.env[key];
const env = {
  USERPROFILE: home, HOME: home, LOCALAPPDATA: join(home, 'AppData/Local'), APPDATA: join(home, 'AppData/Roaming'), ProgramFiles: join(home, 'Program Files'),
  PATH: 'C:\\Windows\\System32;C:\\Windows', PRETEND_FOLDER: play, BOT_OFFICE_MADE_UP: '1', BOT_OFFICE_LOGIN_MS: '9000',
};
const open = async (data, fresh = true, size = [1366, 768]) => {
  const office = await start({ data: join('out/accounts-check', data), fresh, simulated: false, env, size });
  await office.app.evaluate(({ session }) => session.defaultSession.setProxy({ proxyRules: 'http=127.0.0.1:9;https=127.0.0.1:9' }));
  // the clipboard belongs to the user
  await office.app.evaluate(({ clipboard }) => { let kept = ''; clipboard.writeText = (words) => { kept = words; }; clipboard.readText = () => kept; });
  await office.page.evaluate(() => window.desk.setSettings({ welcomed: true, language: 'en', theme: 'light' }));
  await office.page.reload();
  return office;
};

// the shop of the makers, on this computer
const shop = { broken: false, asked: [] };
const tar = (name, body) => { const head = Buffer.alloc(512); head.write(name, 0); head.write(body.length.toString(8).padStart(11, '0'), 124); head.write('0', 156); return Buffer.concat([head, body, Buffer.alloc((512 - (body.length % 512)) % 512), Buffer.alloc(1024)]); };
const parcel = { claude: gzipSync(tar('package/claude.exe', readFileSync(tool))), codex: gzipSync(tar('package/vendor/x86_64-pc-windows-msvc/bin/codex.exe', readFileSync(tool))), agy: readFileSync(tool) };
const sum = (name, how) => createHash('sha512').update(shop.broken ? 'other' : parcel[name]).digest(how);
const server = createServer((request, response) => {
  const url = decodeURIComponent(request.url.slice(1)), name = /claude/.test(url) ? 'claude' : /codex/.test(url) ? 'codex' : 'agy';
  shop.asked.push(url);
  if (/\.json$/.test(url)) return response.end(JSON.stringify({ version: '1.6.4', url: 'https://storage.googleapis.com/agy.exe', sha512: sum('agy', 'hex') }));
  if (!/\.(tgz|exe)$/.test(url)) return response.end(JSON.stringify({ version: name === 'claude' ? '2.1.400' : '0.180.0', dist: { tarball: `https://registry.npmjs.org/${name}.tgz`, integrity: `sha512-${sum(name, 'base64')}` } }));
  const body = parcel[name];
  if (request.headers.range) return response.writeHead(206, { 'content-range': `bytes 0-0/${body.length}` }).end('x');
  response.writeHead(200, { 'content-length': body.length });
  // slow enough to be seen, and to be stopped
  let at = 0; const step = Math.ceil(body.length / 12);
  const timer = setInterval(() => { response.write(body.subarray(at, at + step)); at += step; if (at >= body.length) { clearInterval(timer); response.end(); } }, 200);
  response.on('close', () => clearInterval(timer));
}).listen(0, '127.0.0.1');
await new Promise((done) => server.once('listening', done));
env.BOT_OFFICE_SHOP = `http://127.0.0.1:${server.address().port}`;

let { app, page, problems } = await open('data');
const names = { claude: 'Claude', codex: 'Codex', agy: 'Antigravity' };
const row = (name) => page.locator(`section.account[aria-label="${names[name]}"]`);
const press = (name, label) => row(name).getByRole('button', { name: label, exact: true }).click();
const says = async (name, words, ms = 15000) => { try { await row(name).getByText(words).first().waitFor({ timeout: ms }); return true; } catch { console.log(await row(name).innerText().catch(() => 'no row')); return false; } };
const shot = async (name) => { if (pictures) await page.screenshot({ path: join(pictures, `${name}.png`) }); };
const accounts = async () => { await page.evaluate(() => document.querySelector('[data-window="accounts"]')?.click()); if (!(await page.locator('section.account').count())) await page.getByRole('button', { name: /Accounts|حساب/ }).first().click(); await page.locator('section.account').first().waitFor(); };
await accounts();

check('nothing is here, and everything was searched without being asked', (await says('claude', 'The whole computer was searched')) && (await says('codex', 'The whole computer was searched')) && (await says('agy', 'The whole computer was searched')));
const ways = async (name) => { const more = row(name).locator('details.ways'); if (await more.getAttribute('open') === null) await more.locator('summary').click(); };
check('one button stands out', (await row('claude').locator('button.main').count()) === 1);
await shot('not-found');
check('without WinGet only the page is offered', !(await row('claude').getByRole('button', { name: 'Install' }).count()));
copyFileSync(tool, join(home, 'AppData/Local/Microsoft/WindowsApps/winget.exe'));
const anew = () => page.getByRole('dialog').getByRole('button', { name: 'Check again' }).last().click();
await anew();
await ways('claude');
await press('claude', 'Install…');
check('the exact command is shown first', (await row('claude').locator('pre').innerText()) === 'winget install --id Anthropic.ClaudeCode --exact' && !existsSync(AT.claude));
await shot('install');
await press('claude', 'Install');
check('the installation runs in a window, and the tool is found after it', (await says('claude', 'Follow the installation')) && (await says('claude', '2.1.400')));
bring('codex'); bring('agy');
await anew();
check('found after "Check again"', (await says('claude', '2.1.400')) && (await says('codex', '0.180.0')) && (await says('agy', '1.6.4')));
check('the way through the proxy of Windows is said', await says('claude', 'through the proxy of Windows'));

mode('claude', 'ok');
await press('claude', 'Connect');
check('a sign-in works', (await says('claude', 'Finish signing in in your browser')) && (await says('claude', /^Signed in$/)));
check('the tool got the proxy', logins('claude')[0]?.endsWith('http://127.0.0.1:9'));

mode('codex', 'fail');
await press('codex', 'Connect');
check('a failure is said, with the reason', (await says('codex', 'Signing in did not finish.')) && (await says('codex', 'The tool does not reach')));
const words = await row('codex').innerText() + await row('codex').locator('pre').first().textContent();
check('its words hold no address, link or code', !/@|https?:|secret123|example\.com\/\?/.test(words) && /failed/.test(words));
await row('codex').locator('summary').first().click();
await shot('failed');
await press('codex', 'Close');

mode('agy', 'wait');
await page.evaluate(() => { void window.desk.connect('antigravity'); void window.desk.connect('antigravity'); void window.desk.connect('antigravity'); });
check('waiting is said', await says('agy', 'Finish signing in in your browser'));
await shot('waiting');
await page.waitForTimeout(500);
check('three clicks start one sign-in', logins('agy').length === 1 && lives(logins('agy')[0]));
await press('agy', 'Cancel');
await row('agy').getByText('Finish signing in').waitFor({ state: 'detached' });
await page.waitForTimeout(300);
check('"Cancel" really ends it', !lives(logins('agy')[0]));
await press('agy', 'Connect');
check('time over has its own sentence', await says('agy', 'Nobody signed in within ten minutes', 20000));
check('and the sign-in is ended', !lives(logins('agy').at(-1)));
await press('agy', 'Close');

mode('agy', 'code');
await press('agy', 'Connect');
await press('agy', 'Sign in in the tool’s own window');
check('the own window takes over', (await says('agy', 'in the window that opened')) && !lives(logins('agy').at(-1 - (logins('agy').at(-1).includes('window') ? 1 : 0))));
check('and signs in', await says('agy', /^Signed in$/, 20000));
check('it was a window', / window/.test(logins('agy').at(-1)));

mode('agy', 'network');
await anew();
check('no network is no lost account', (await says('agy', 'You were signed in before')) && (await row('agy').locator('.chip').first().innerText()) === 'Signed in');
await shot('no-network');

const report = await page.evaluate(() => window.desk.toolReport());
check('the report tells it, without anything personal', /could not be checked \(network\)/.test(report) && /\[editor\]/.test(report) && !/@example|https?:\/\/|boss|secret/.test(report));
writeFileSync(join(base, 'report.txt'), report);
check('it is on the clipboard', (await app.evaluate(({ clipboard }) => clipboard.readText())).replaceAll('\r', '') === report.replaceAll('\r', ''));

// a program somewhere else, chosen by hand
await app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }); }, tool);
rmSync(dirname(AT.codex), { recursive: true });
await anew();
await says('codex', /was not found/);
check('a wrong program is refused', await page.evaluate(() => window.desk.chooseProgram('codex').then(() => false, () => true)));
// looked for everywhere: what Windows cannot name is only shown
const odd = join(home, 'strange things', 'codex.exe'); mkdirSync(dirname(odd)); copyFileSync(tool, odd);
await ways('codex');
await press('codex', 'Search the whole computer');
check('an unknown maker is said and not started', (await says('codex', 'Windows does not confirm who made it')) && !(await row('codex').getByText('0.180.0').count()));
await shot('strange');
rmSync(dirname(odd), { recursive: true });
const far = join(home, 'Tools/deep/بسته (2)', 'codex.exe'); mkdirSync(dirname(far), { recursive: true }); copyFileSync(tool, far);
await ways('codex');
await press('codex', 'Search the whole computer');
check('found somewhere unusual', await says('codex', '0.180.0'));
await anew();
await page.waitForTimeout(500);
check('and remembered', await says('codex', '0.180.0'));
rmSync(far); await anew();
await says('codex', /was not found/);

// a copy of the office's own
shop.broken = true;
await press('codex', 'Use a separate copy for the office');
check('what is loaded is said first', (await says('codex', /Version .*0\.180\.0.* is loaded.* from its maker/)));
check('the terms of the maker are one click away', await row('codex').getByRole('button', { name: 'Read them' }).count() === 1);
await shot('copy');
await press('codex', 'Load it');
check('how far it is, is shown', await says('codex', /Loading the copy… \d+%/));
await shot('copy-loading');
check('a wrong hash is thrown away', (await says('codex', 'The separate copy could not be loaded')) && !existsSync(join('out/accounts-check/data/tools/codex/0.180.0')));
shop.broken = false;
await press('codex', 'Try again');
await says('codex', 'Loading the copy…');
await press('codex', 'Cancel');
await row('codex').getByText('Loading the copy').waitFor({ state: 'detached' });
check('"Cancel" leaves nothing', !readdirSync('out/accounts-check/data/tools/codex').length);
await press('codex', 'Use a separate copy for the office');
await press('codex', 'Load it');
check('the copy works and is named', (await says('codex', 'The office uses a copy of its own')) && (await says('codex', '0.180.0')));
await shot('copy-used');
out('codex'); mode('codex', 'ok');
await anew();
await press('codex', 'Connect');
check('and signs in', await says('codex', /^Signed in$/));
await press('codex', 'Remove the copy');
check('and goes again', (await says('codex', /was not found/)) && !readdirSync('out/accounts-check/data/tools/codex').length);

// a version too old to be safe
mode('agy', 'old'); utimesSync(AT.agy, 1, 1); await anew();
check('an old version leads to the copy with one button', (await says('agy', 'too old to work safely')) && (await row('agy').locator('button.main').innerText()) === 'Use a separate copy for the office');
await shot('too-old');
mode('agy', 'network'); utimesSync(AT.agy, 2, 2); await anew();

// here, but it does not start
mode('codex', 'blocked'); bring('codex'); utimesSync(AT.codex, 4, 4); await anew();
check('a blocked program is not called missing', (await says('codex', 'Windows did not let it start')) && !(await row('codex').getByText('not found').count()));
await row('codex').locator('.warn summary').click();
check('with its path and its words', /codex\.exe[\s\S]*blocked by group policy/.test(await row('codex').locator('.warn pre').innerText()));
await shot('blocked');
check('the report tells the code, the time and the words', /tried: .*codex\.exe.*Windows did not let it start, exit code 5, [\d.]+ s, it said: This program is blocked/.test(await page.evaluate(() => window.desk.toolReport())));
mode('codex', 'slow'); utimesSync(AT.codex, 3, 3);
await press('codex', 'Try again');
check('a slow one is waited for, and that is said', await says('codex', 'This takes longer than usual', 20000));
await shot('slow');
check('and it is used', await says('codex', '0.180.0', 90000));
check('the answer of a slow one is kept', await page.evaluate(async () => { const began = Date.now(); await window.desk.probe('codex', true); return Date.now() - began < 15000; }));
rmSync(dirname(AT.codex), { recursive: true }); mode('codex', 'ok'); await anew();
await says('codex', /was not found/);

// signed in, and still refused
await ways('claude');
check('a signed-in tool can get a copy too', await row('claude').getByRole('button', { name: 'Use a separate copy for the office' }).count() === 1);
await shot('ways-signed-in');
await page.evaluate(async () => {
  const pm = (await window.desk.state()).employees.find((one) => one.id === 'pm');
  const { activity: _a, taskId: _t, removed: _r, ...rest } = pm;
  await window.desk.saveEmployee({ ...rest, provider: 'claude', model: '', effort: null });
});
await page.getByRole('dialog').getByRole('button', { name: /^Close$/ }).first().click();
const shopFolder = join(home, 'shop'); mkdirSync(shopFolder);
await app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }); }, shopFolder);
await page.evaluate(() => window.desk.addProject());
await page.reload();
await page.locator('button.enter').click();
await page.fill('.composer textarea', 'Hello');
await page.click('.composer button[type=submit]');
check('the chat says that the version is too old', await page.getByText('This version of the tool is too old for this model').first().waitFor({ timeout: 30000 }).then(() => true, () => false), await page.locator('.trouble').first().textContent().catch(() => ''));
await shot('refused');
await page.locator('.trouble').getByRole('button', { name: 'Accounts', exact: false }).click();
check('and leads to the accounts', await page.locator('section.account').first().waitFor({ timeout: 5000 }).then(() => true, () => false));

// the way written down by the user
const proxy = page.locator('details.ways').last();
if (await proxy.getAttribute('open') === null) await proxy.locator('summary').click();
await proxy.locator('input').fill('nonsense');
await proxy.getByRole('button', { name: 'Use this' }).click();
check('nonsense is no proxy', await page.getByText('Write an address and a port').first().waitFor({ timeout: 5000 }).then(() => true, () => false));
await proxy.locator('input').fill('127.0.0.1:2');
await proxy.getByRole('button', { name: 'Use this' }).click();
check('a proxy written down wins', await says('claude', 'through the proxy you wrote down'));
out('claude'); mode('claude', 'ok'); await anew();
await press('claude', 'Connect');
check('and the tool gets it', (await says('claude', /^Signed in$/)) && logins('claude').at(-1).endsWith('http://127.0.0.1:2'));
await shot('proxy');
await page.evaluate(() => window.desk.setProxy(''));

const mine = join(home, 'my tools', 'codex.exe'); mkdirSync(dirname(mine)); copyFileSync(tool, mine);
await app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }); }, mine);
await ways('codex');
await press('codex', 'Choose the program…');
check('a program chosen by hand counts', await says('codex', 'You chose this program yourself'));
await shot('chosen');
await press('codex', 'Take back');
check('and can be taken back', await says('codex', /was not found/));

for (const [name, language, theme, size] of [['fa-light', 'fa', 'light', [1366, 768]], ['fa-dark', 'fa', 'dark', [1366, 768]], ['en-dark', 'en', 'dark', [1366, 768]], ['fa-narrow', 'fa', 'light', [900, 640]], ['en-narrow', 'en', 'light', [900, 640]]]) {
  await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), size);
  await page.evaluate((some) => window.desk.setSettings(some), { language, theme });
  await page.reload();
  out('claude'); mode('claude', 'wait');
  await accounts();
  await row('claude').locator('.chip').waitFor();
  await page.evaluate(() => { void window.desk.connect('claude'); });
  await page.waitForTimeout(1500);
  const wide = await page.evaluate(() => { const box = document.querySelector('dialog, [role="dialog"]'); return [...box.querySelectorAll('*')].filter((one) => one.scrollWidth > one.clientWidth + 1 && getComputedStyle(one).overflowX !== 'visible').map((one) => one.className || one.tagName); });
  check(`${name}: nothing is cut off ${wide}`, !wide.length);
  await shot(name);
  await page.evaluate(() => window.desk.cancelConnect('claude'));
}

// the first start has the same rows
await page.evaluate(() => window.desk.setSettings({ welcomed: false, language: 'fa' }));
await page.reload();
await row('claude').locator('.chip').waitFor();
check('the first start can look again', await page.getByRole('dialog').getByRole('button', { name: 'بررسی دوباره' }).count() === 1);
await shot('first-start');
await page.evaluate(() => window.desk.setSettings({ welcomed: true }));
await page.reload();

// closing the app while a sign-in waits
await page.evaluate(() => { void window.desk.connect('claude'); });
await page.waitForTimeout(1500);
const last = logins('claude').at(-1);
check('it waits', lives(last));
await app.close();
server.close();
await new Promise((done) => setTimeout(done, 1500));
check('it ends with the app', !lives(last));
check(`no errors in the window ${problems.join(' | ')}`, !problems.length);
console.log(bad ? `${bad} BAD` : 'all ok');
process.exit(bad ? 1 : 0);
