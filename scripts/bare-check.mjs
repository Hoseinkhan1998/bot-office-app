// The finished app on other people's computers: nothing installed, PowerShell forbidden, small windows with large text.
// Usage: npm run dist, then node scripts/bare-check.mjs <new folder in the playground> <folder for pictures>
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { open, playground, wait } from './packaged.mjs';
import { start } from './shell.mjs';

const root = playground(process.argv[2]), out = process.argv[3] ?? 'out/bare';
if (existsSync(root)) throw new Error('The folder must be new.');
mkdirSync(out, { recursive: true });
const app = resolve('release/win-unpacked');
const system = process.env.SystemRoot ?? 'C:\\Windows';
const home = join(root, 'home'), empty = join(root, 'empty');
for (const one of [home, empty, join(home, 'AppData/Roaming'), join(home, 'AppData/Local/Temp')]) mkdirSync(one, { recursive: true });
/** A computer with Windows and nothing else. */
const BARE = { SystemRoot: system, windir: system, ComSpec: `${system}\\System32\\cmd.exe`, PATH: `${system}\\System32;${system}`, PATHEXT: '.COM;.EXE;.BAT;.CMD', USERPROFILE: home, APPDATA: join(home, 'AppData\\Roaming'), LOCALAPPDATA: join(home, 'AppData\\Local'), TEMP: join(home, 'AppData\\Local\\Temp'), TMP: join(home, 'AppData\\Local\\Temp'), ProgramFiles: empty, 'ProgramFiles(x86)': empty, ProgramData: empty, SystemDrive: 'C:' };
let failed = 0;
const check = (name, good, more = '') => { console.log(good ? 'ok  ' : 'BAD ', name, good ? '' : JSON.stringify(more)); if (!good) failed++; };
const shot = (page, name) => page.screenshot({ path: join(out, `${name}.jpg`), type: 'jpeg', quality: 84 });

/** The folder dialog of Windows cannot be answered from here, so the app from the sources puts a project into the office first. */
const prepare = async (data, language) => {
  const project = join(root, 'shop');
  mkdirSync(project, { recursive: true });
  writeFileSync(join(project, 'server.mjs'), "import { createServer } from 'node:http';\ncreateServer((q, r) => r.end('shop')).listen(0, '127.0.0.1', function () { console.log('http://localhost:' + this.address().port); });\n");
  writeFileSync(join(project, 'package.json'), JSON.stringify({ scripts: { dev: 'node server.mjs' } }));
  const { app, page } = await start({ data, fresh: false, simulated: false, project, size: [1100, 700] });
  await page.evaluate(async (chosen) => { const { engine } = window; await engine.setSettings({ language: chosen }); const one = await engine.addProject(); await engine.newConversation(one.id, 'x'); }, language);
  await app.close();
};

{
  // the buttons lead to the user's own browser; here only the address is written down
  const { app, page } = await start({ data: join(root, 'links'), fresh: false, simulated: false, env: BARE, size: [1366, 768] });
  await app.evaluate(({ shell }) => { globalThis.opened = []; shell.openExternal = async (url) => { globalThis.opened.push(url); }; });
  const buttons = page.locator('dialog[open] .account button');
  await buttons.nth(2).waitFor();
  for (let i = 0; i < 3; i++) await buttons.nth(i).click();
  await wait(300);
  const opened = await app.evaluate(() => globalThis.opened);
  check('each missing tool has a way to its official page', opened.length === 3 && opened.every((one) => /^https:\/\/(learn\.chatgpt\.com|antigravity\.google|code\.claude\.com)\//.test(one)), opened);
  await app.close();
}

for (const language of ['fa', 'en']) {
  await prepare(join(root, `data-${language}`), language);
  const { page, close, problems } = await open(app, join(root, `data-${language}`), { env: BARE, clean: true, size: [1366, 768] });
  await page.waitForSelector('dialog[open]');
  const probes = await page.evaluate(async () => Object.fromEntries(await Promise.all(['codex', 'antigravity', 'claude'].map(async (one) => [one, await window.engine.probe(one).then((it) => it, (error) => error.message)]))));
  check(`${language}: no tool is found`, Object.values(probes).every((one) => one.installed === false), probes);
  await wait(1500);
  await shot(page, `bare-welcome-${language}`);
  console.log((await page.locator('dialog[open]').innerText()).replaceAll('\n', ' | ').slice(0, 900));
  await page.evaluate(() => window.engine.setSettings({ welcomed: true }));
  await page.reload();
  await page.waitForSelector('.status, .app');
  await page.waitForSelector('canvas');
  await page.evaluate(async () => { const { conversations } = await window.engine.state(); await window.engine.sendToPm(conversations[0].id, 'سلام'); });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: language === 'fa' ? /پیام به مدیر پروژه/ : /Message your PM/ }).first().click();
  await page.waitForSelector('.trouble', { timeout: 20_000 }).catch(() => {});
  await wait(3000);
  check(`${language}: the PM says that a tool is missing`, await page.locator('.trouble').count() > 0, (await page.locator('.app').innerText()).slice(0, 600));
  await shot(page, `bare-office-${language}`);
  console.log((await page.locator('.app').innerText()).replaceAll('\n', ' | ').slice(0, 900));
  check(`${language}: no errors in the window`, problems.length === 0, problems);
  await close();
}
{
  // a Windows whose PowerShell does not start: what our jobs need is missing
  const fake = join(root, 'windows'), data = join(root, 'data-shell');
  mkdirSync(join(fake, 'System32'), { recursive: true });
  for (const one of ['taskkill.exe', 'mswsock.dll', 'cmd.exe']) copyFileSync(join(system, 'System32', one), join(fake, 'System32', one));
  await prepare(data, 'fa');
  const { page, close, problems } = await open(app, data, { env: { SystemRoot: fake }, size: [1366, 768] });
  const said = await page.evaluate(async () => { const [one] = (await window.engine.state()).projects; return window.browser.run(one.id, 'dev', 'node server.mjs').then(() => 'started', (error) => error.message); });
  await wait(4000);
  check('without PowerShell a script does not start, with the reason', said.includes('no-powershell'), said);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /پیام به مدیر پروژه/ }).first().click();
  await page.evaluate(async () => { const { conversations } = await window.engine.state(); await window.engine.sendToPm(conversations[0].id, 'فقط بگو سلام.'); });
  for (let i = 0; i < 200 && !(await page.evaluate(async () => (await window.engine.events({ limit: 50 })).some((one) => one.type === 'turn-ended'))); i++) await wait(300);
  await wait(1000);
  const events = await page.evaluate(() => window.engine.events({ limit: 50 }));
  check('and the chat says it once', events.filter((one) => one.type === 'unguarded').length === 1, events.map((one) => one.type));
  console.log(JSON.stringify(events.filter((one) => ['message', 'problem'].includes(one.type)).map((one) => one.data)).slice(0, 700), problems);
  await shot(page, 'no-powershell');
  await close();
}
console.log(failed ? `${failed} faults` : 'a bare computer is told what it needs');
process.exit(failed ? 1 : 0);
