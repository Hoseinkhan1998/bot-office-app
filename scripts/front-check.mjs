// A press on "Show the page" really brings Chrome's window before the user, also from the task bar. Windows itself is asked which
// window is in front. Two windows of our own open for a few seconds: an office and a Chromium, never those of the user.
// Usage: node scripts/front-check.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { browser as chromium, pair, small, until, worker } from './chrome-shell.mjs';
import { start } from './shell.mjs';

let bad = 0;
const check = (what, fine, seen = '') => { if (!fine) bad++; console.log(fine ? 'ok  ' : 'BAD ', what, fine ? '' : JSON.stringify(seen)?.slice(0, 1800)); };
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const ask = (line) => Number(execFileSync('powershell.exe', ['-NoProfile', '-Command', `Add-Type -Namespace B -Name F -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr h, out int p); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool AttachThreadInput(int a, int b, bool on); [DllImport("kernel32.dll")] public static extern int GetCurrentThreadId();'; $p=0; ${line}`], { encoding: 'utf8', windowsHide: true }).trim());
/** The program and the window in front: only their numbers. */
const inFront = () => ask('[void][B.F]::GetWindowThreadProcessId([B.F]::GetForegroundWindow(),[ref]$p); $p');
const window = () => ask('[B.F]::GetForegroundWindow().ToInt64()');
/** Puts one of our windows in front, as a click of the user on it would; at the end the one that was there before. */
const put = (one) => ask(`$to=[B.F]::GetWindowThreadProcessId([B.F]::GetForegroundWindow(),[ref]$p); $me=[B.F]::GetCurrentThreadId(); [void][B.F]::AttachThreadInput($me,$to,$true); [void][B.F]::SetForegroundWindow([IntPtr]${one}); [void][B.F]::AttachThreadInput($me,$to,$false); 1`);
const before = window();

const server = createServer((_request, response) => response.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>Ours</title><h1>A page of a check</h1>'));
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const site = `http://shop.test:${server.address().port}`;
const { app, page } = await start({ data: 'out/front-check/data', size: [900, 600], env: { BOT_OFFICE_TEST_SITES: 'shop.test' } });
let context;
try {
  const ID = /EXTENSION_ID = '(\w+)'/.exec(readFileSync('src/shared/chrome-link.ts', 'utf8'))[1];
  await page.evaluate(async () => { await window.desk.setSettings({ welcomed: true, language: 'en' }); window.project = (await window.desk.addProject()).id; await window.ownChrome.setUp(); });
  context = await chromium({ profile: 'out/front-check/profile', extensions: [(await page.evaluate(() => window.ownChrome.state())).folder], size: [700, 500], shown: true });
  await worker(context, ID);
  await pair(page, await small(context, ID));
  const office = await app.evaluate(() => process.pid);
  const own = async (to) => (await worker(context, ID)).evaluate(async (state) => { const [one] = await chrome.windows.getAll(); if (state) await chrome.windows.update(one.id, { state }); return chrome.windows.get(one.id); }, to);
  const handle = await app.evaluate(({ BrowserWindow }) => Number(BrowserWindow.getAllWindows()[0].getNativeWindowHandle().readBigInt64LE()));
  const sit = async () => { put(handle); await pause(400); return inFront() === office; };
  const { id } = await page.evaluate(async () => { const made = await window.desk.saveEmployee({ name: 'Sara', title: 'Developer', job: '', provider: 'fake', model: 'dev', effort: null, level: 'full', approver: 'ceo', extra: '', role: 'developer' }); await window.desk.setRoutes([{ from: 'pm', to: made.id }]); return made; });
  await page.evaluate(async (text) => window.desk.sendToPm((await window.desk.newConversation(window.project, 'web')).id, text), `eyes ${JSON.stringify([['web_open', { address: `${site}/`, why: 'I need it.', use: true }], ['wait', 24_000], ['web_look', {}], ['wait', 30_000]])} end, in Chrome`);
  const card = await until(() => page.evaluate(async () => (await window.desk.state()).approvals.find((one) => one.status === 'pending')?.id), 15_000);
  if (card) await page.evaluate((one) => window.desk.answerApproval(one, 'use', 'chrome'), card);
  const tab = await until(() => page.evaluate(async () => (await window.ownChrome.state()).tabs[0] ?? null), 20_000);
  if (!tab) throw new Error(`No tab in Chrome. ${JSON.stringify(await page.evaluate(async () => { const s = await window.desk.state(); return [s.tasks.map((one) => [one.status, one.report?.summary]), s.approvals.map((one) => [one.type, one.web?.type, one.status]), (await window.browser.state()).tabs, (await window.ownChrome.state()).state]; }))}`);
  const sits = await sit();
  const shown = await until(async () => (await worker(context, ID)).evaluate(async (address) => (await chrome.tabs.query({ active: true })).some((one) => one.url?.startsWith(address)), site), 32_000);
  check('the tab comes to the front of its window by itself while Chrome is not in front', Boolean(shown), [sits, await own()]);
  check('and the window does not', inFront() !== 0 && !(await (await worker(context, ID)).evaluate(async () => (await chrome.windows.getAll()).some((one) => one.focused))));
  await sit();
  await (await worker(context, ID)).evaluate(async () => { const [one] = await chrome.windows.getAll(); await chrome.windows.update(one.id, { focused: true }); });
  await pause(400);
  // Windows holds a window back only while the last click or key went to the one in front, and a check presses nothing for real
  console.log('     by its own word alone Chrome', inFront() === office ? 'does not come' : 'comes too, because nobody pressed anything for real');
  // the same helper, asked what Windows said
  await sit();
  const says = /const SAYS = `(.+)`;/.exec(readFileSync('src/main/chrome/way.ts', 'utf8'))[1];
  const said = await app.evaluate((_electron, line) => new Promise((done) => process.getBuiltinModule('node:child_process').execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', line], { windowsHide: true }, (_error, out) => done(out.trim()))), says);
  check('Windows lets a helper of the office in front give that away', said === 'True', said);
  for (const [name, state] of [['behind', 'normal'], ['on the task bar', 'minimized']]) {
    await own(state);
    await pause(300);
    if (!(await sit())) { check(`the office came to the front for the try, Chrome ${name}`, false, [office, inFront()]); continue; }
    const begun = Date.now();
    await page.evaluate((one) => window.ownChrome.show(one), tab.id);
    const took = Date.now() - begun;
    await pause(300);
    const now = await own(), front = inFront();
    check(`Chrome's window comes to the front, ${name}`, now.focused && now.state !== 'minimized' && front !== office, [now, front, office]);
    console.log('     after', took, 'ms');
  }
} catch (error) { check('ran to the end', false, String(error.stack ?? error)); }
put(before);
await context?.close().catch(() => {});
await app.close().catch(() => {});
console.log(bad ? `${bad} bad` : 'all ok');
process.exit(bad ? 1 : 0);
