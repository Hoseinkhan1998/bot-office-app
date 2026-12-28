// The app from the sources, started as Windows would start it. Playwright's own way adds switches against sleeping windows
// (--disable-renderer-backgrounding and others), and those hid that no picture of a page could be taken in the finished app.
import { desk } from './desk.mjs';
import { chromium } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { resolve } from 'node:path';

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const freePort = () => new Promise((done) => { const one = createServer().listen(0, '127.0.0.1', () => { const { port } = one.address(); one.close(() => done(port)); }); });

export async function plain({ data, env = {}, args = [] }) {
  const port = await freePort();
  const child = spawn(resolve('node_modules/electron/dist/electron.exe'), ['.', `--remote-debugging-port=${port}`, ...args], { env: { ...process.env, BOT_OFFICE_DEBUG: '1', BOT_OFFICE_DATA: resolve(data), BOT_OFFICE_SIMULATED: '1', ...env }, stdio: 'ignore' });
  let page, browser;
  const connect = async () => {
    page = browser = undefined;
    for (const end = Date.now() + 30_000; !page && Date.now() < end; await wait(200)) {
      browser ??= await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => undefined);
      page = browser?.contexts().flatMap((one) => one.pages()).find((one) => one.url().startsWith('app:'));
    }
    if (!page) { child.kill(); throw new Error('The app did not come up.'); }
    await desk(page);
  };
  await connect();
  await page.waitForFunction(() => window.officeDebug || document.querySelector('.status button'), null, { timeout: 30_000 });
  await desk(page);
  /** 2 minimised, 6 minimised without taking the focus, 9 back again. */
  const show = (how) => execFileSync('powershell.exe', ['-NoProfile', '-Command', `Add-Type -Name W -Namespace N -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr h, int n);'; [void][N.W]::ShowWindow((Get-Process -Id ${child.pid}).MainWindowHandle, ${how})`]);
  const close = async () => {
    const gone = new Promise((done) => child.once('exit', done));
    await page.evaluate(() => window.close()).catch(() => {});
    await Promise.race([gone, wait(10_000)]);
    if (child.exitCode === null) child.kill();
  };
  /** Playwright keeps a page it looks at awake, so for measuring it has to let go. */
  const alone = async (work) => { await browser.close(); try { return await work(); } finally { await connect(); } };
  return { get page() { return page; }, pid: child.pid, show, close, alone };
}
