// The accounts window with tools of our own, in a made-up home: `node scripts/accounts-check.mjs [folder for pictures]`.
// No real tool is started and no real account is asked. Needs `npm run build`.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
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
const check = (what, ok) => { console.log(ok ? 'ok  ' : 'BAD ', what); if (!ok) bad++; };

const kept = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/_proxy$/i.test(key)));
for (const key of Object.keys(process.env)) if (!(key in kept)) delete process.env[key];
const env = {
  USERPROFILE: home, HOME: home, LOCALAPPDATA: join(home, 'AppData/Local'), APPDATA: join(home, 'AppData/Roaming'), ProgramFiles: join(home, 'Program Files'),
  PATH: 'C:\\Windows\\System32;C:\\Windows', PRETEND_FOLDER: play, BOT_OFFICE_MADE_UP: '1', BOT_OFFICE_LOGIN_MS: '9000',
};
const open = async (data, fresh = true, size = [1366, 768]) => {
  const office = await start({ data: join('out/accounts-check', data), fresh, simulated: false, env, size });
  await office.app.evaluate(({ session }) => session.defaultSession.setProxy({ proxyRules: 'http=127.0.0.1:9;https=127.0.0.1:9' }));
  await office.page.evaluate(() => window.engine.setSettings({ welcomed: true, language: 'en', theme: 'light' }));
  await office.page.reload();
  return office;
};

let { app, page, problems } = await open('data');
const names = { claude: 'Claude', codex: 'Codex', agy: 'Antigravity' };
const row = (name) => page.locator(`section.account[aria-label="${names[name]}"]`);
const press = (name, label) => row(name).getByRole('button', { name: label, exact: true }).click();
const says = async (name, words, ms = 15000) => { try { await row(name).getByText(words).first().waitFor({ timeout: ms }); return true; } catch { console.log(await row(name).innerText().catch(() => 'no row')); return false; } };
const shot = async (name) => { if (pictures) await page.screenshot({ path: join(pictures, `${name}.png`) }); };
const accounts = async () => { await page.evaluate(() => document.querySelector('[data-window="accounts"]')?.click()); if (!(await page.locator('section.account').count())) await page.getByRole('button', { name: /Accounts|حساب/ }).first().click(); await page.locator('section.account').first().waitFor(); };
await accounts();

check('nothing is here', await says('claude', 'It was not found'));
await shot('not-found');
check('without WinGet only the page is offered', !(await row('claude').getByRole('button', { name: 'Install' }).count()));
copyFileSync(tool, join(home, 'AppData/Local/Microsoft/WindowsApps/winget.exe'));
const anew = () => page.getByRole('dialog').getByRole('button', { name: 'Check again' }).last().click();
await anew();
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
check('a failure is said, with the reason', (await says('codex', 'Signing in did not finish.')) && (await says('codex', 'The service could not be reached')));
const words = await row('codex').innerText() + await row('codex').locator('pre').first().textContent();
check('its words hold no address, link or code', !/@|https?:|secret123|example\.com\/\?/.test(words) && /failed/.test(words));
await row('codex').locator('summary').first().click();
await shot('failed');
await press('codex', 'Close');

mode('agy', 'wait');
await page.evaluate(() => { void window.engine.connect('antigravity'); void window.engine.connect('antigravity'); void window.engine.connect('antigravity'); });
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

const report = await page.evaluate(() => window.engine.toolReport());
check('the report tells it, without anything personal', /could not be checked \(network\)/.test(report) && /\[editor\]/.test(report) && !/@example|https?:\/\/|boss|secret/.test(report));
writeFileSync(join(base, 'report.txt'), report);
check('it is on the clipboard', (await app.evaluate(({ clipboard }) => clipboard.readText())).replaceAll('\r', '') === report.replaceAll('\r', ''));

// a program somewhere else, chosen by hand
await app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }); }, tool);
rmSync(dirname(AT.codex), { recursive: true });
await anew();
await says('codex', 'It was not found');
check('a wrong program is refused', await page.evaluate(() => window.engine.chooseProgram('codex').then(() => false, () => true)));
const mine = join(home, 'my tools', 'codex.exe'); mkdirSync(dirname(mine)); copyFileSync(tool, mine);
await app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }); }, mine);
await press('codex', 'Choose the program…');
check('a program chosen by hand counts', await says('codex', 'You chose this program yourself'));
await shot('chosen');
await press('codex', 'Take back');
check('and can be taken back', await says('codex', 'It was not found'));

for (const [name, language, theme, size] of [['fa-light', 'fa', 'light', [1366, 768]], ['fa-dark', 'fa', 'dark', [1366, 768]], ['en-dark', 'en', 'dark', [1366, 768]], ['fa-narrow', 'fa', 'light', [900, 640]], ['en-narrow', 'en', 'light', [900, 640]]]) {
  await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), size);
  await page.evaluate((some) => window.engine.setSettings(some), { language, theme });
  await page.reload();
  out('claude'); mode('claude', 'wait');
  await accounts();
  await row('claude').locator('.chip').waitFor();
  await page.evaluate(() => { void window.engine.connect('claude'); });
  await page.waitForTimeout(1500);
  const wide = await page.evaluate(() => { const box = document.querySelector('dialog, [role="dialog"]'); return [...box.querySelectorAll('*')].filter((one) => one.scrollWidth > one.clientWidth + 1 && getComputedStyle(one).overflowX !== 'visible').map((one) => one.className || one.tagName); });
  check(`${name}: nothing is cut off ${wide}`, !wide.length);
  await shot(name);
  await page.evaluate(() => window.engine.cancelConnect('claude'));
}

// the first start has the same rows
await page.evaluate(() => window.engine.setSettings({ welcomed: false, language: 'fa' }));
await page.reload();
await row('claude').locator('.chip').waitFor();
check('the first start can look again', await page.getByRole('dialog').getByRole('button', { name: 'بررسی دوباره' }).count() === 1);
await shot('first-start');
await page.evaluate(() => window.engine.setSettings({ welcomed: true }));
await page.reload();

// closing the app while a sign-in waits
await page.evaluate(() => { void window.engine.connect('claude'); });
await page.waitForTimeout(1500);
const last = logins('claude').at(-1);
check('it waits', lives(last));
await app.close();
await new Promise((done) => setTimeout(done, 1500));
check('it ends with the app', !lives(last));
check(`no errors in the window ${problems.join(' | ')}`, !problems.length);
console.log(bad ? `${bad} BAD` : 'all ok');
process.exit(bad ? 1 : 0);
