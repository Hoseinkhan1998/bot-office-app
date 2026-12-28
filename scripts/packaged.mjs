// Installs, starts and removes the finished app for checks. Everything stays below the playground, and every start gets a data
// folder of its own: the real office of the user in %APPDATA%\Bot Office is never opened.
import { chromium } from '@playwright/test';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { desk } from './desk.mjs';
import { playground } from './playground.mjs';
import { shortcuts } from './shortcuts.mjs';

export { playground };
export const wait = (ms) => new Promise((done) => setTimeout(done, ms));
/** Checks install only the build with a name of its own (`npm run dist -- --check`), never the app somebody really uses. */
const NAME = 'Bot Office Check';
export const EXE = `${NAME}.exe`;
export const installer = () => { const found = existsSync('release-check') && readdirSync('release-check').filter((one) => /^Bot-Office-Check-Setup-.+\.exe$/.test(one)).map((one) => resolve('release-check', one))[0]; if (!found) throw new Error('Run npm run dist -- --check first.'); return found; };
const ps = (command) => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8;${command}`], { encoding: 'utf8', windowsHide: true, maxBuffer: 1e8 }).trim();
export { ps };

/** Runs a program to its end. `line` is passed exactly as it stands, because NSIS wants its folder without quotes. */
export const runLine = (exe, line) => new Promise((done) => { execFile(exe, [line], { windowsVerbatimArguments: true }, (error) => done(error ? error.code : 0)); });
export const links = () => shortcuts(NAME);
export const registered = () => JSON.parse(ps(`ConvertTo-Json @(Get-ChildItem HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall | Get-ItemProperty | Where-Object { $_.DisplayName -like '${NAME}*' } | Select-Object DisplayName,DisplayVersion,UninstallString,DisplayIcon)`) || '[]');
export const install = async (folder, extra = '/S', file = installer()) => runLine(file, `${extra} /D=${playground(folder)}`);
/** `anywhere` is for the place the installer chose itself; only a check build has an uninstaller of this name. */
export async function uninstall(folder, anywhere = false) {
  const exe = join(anywhere ? folder : playground(folder), `Uninstall ${EXE}`);
  if (!existsSync(exe)) return null;
  const code = await runLine(exe, '/S');
  // it goes on as a copy of itself
  for (let i = 0; i < 80 && existsSync(folder); i++) await wait(500);
  return code;
}
/** Processes started from a folder, or that name it. */
export const processesOf = (part) => JSON.parse(ps(`ConvertTo-Json @(Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.ParentProcessId -ne $PID -and ($_.ExecutablePath -like '*${part}*' -or $_.CommandLine -like '*${part}*') } | ForEach-Object { @{ id=$_.ProcessId; name=$_.Name; line=[string]$_.CommandLine } })`) || '[]').filter((one) => !/scripts[\\/][\w-]+\.mjs|bash/.test(one.line));

const freePort = () => new Promise((done) => { const server = createServer().listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => done(port)); }); });
/** Starts an installed or unpacked app with its own data folder and looks into its window as a debugger. */
export async function open(folder, data, { env = {}, args = [], size, clean = false } = {}) {
  data = playground(data);
  mkdirSync(data, { recursive: true });
  const port = await freePort();
  const began = Date.now();
  const child = spawn([EXE, 'Bot Office.exe'].map((one) => join(folder, one)).find((one) => existsSync(one)), [`--user-data-dir=${data}`, `--remote-debugging-port=${port}`, ...args], { env: clean ? env : { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !Object.keys(env).some((one) => one.toLowerCase() === key.toLowerCase()))), ...env }, stdio: 'ignore' });
  const gone = new Promise((done) => child.on('exit', done));
  let browser;
  for (const end = Date.now() + 40_000; ;) {
    try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`); break; } catch (error) { if (Date.now() > end || child.exitCode !== null) throw new Error(`The app did not start: ${error.message.split('\n')[0]}`); await wait(150); }
  }
  let page;
  for (let i = 0; i < 100 && !page; i++) { page = browser.contexts().flatMap((one) => one.pages()).find((one) => one.url().startsWith('app://')); if (!page) await wait(100); }
  await page.waitForSelector('.status, .app', { timeout: 40_000 });
  await desk(page);
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()); });
  if (size) await page.setViewportSize({ width: size[0], height: size[1] });
  /** As a click on the X does. */
  const close = async () => { await page.evaluate(() => window.close()).catch(() => {}); await Promise.race([gone, wait(30_000).then(() => { throw new Error('The app did not end.'); })]); };
  return { child, gone, browser, page, problems, port, began, close };
}
