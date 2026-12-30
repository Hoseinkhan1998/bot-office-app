// Installs the finished app, looks at what is locked in it, installs again over it while it runs, removes it, and finds nothing left.
// Usage: npm run dist -- --check, then node scripts/installed-check.mjs [new folder in the playground]
import { getCurrentFuseWire, FuseV1Options } from '@electron/fuses';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, openSync, readFileSync, readSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { get } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EXE, install, installer, links, open, playground, processesOf, ps, registered, uninstall, wait } from './packaged.mjs';
import { samples } from './sample-check.mjs';
import { start } from './shell.mjs';

const root = playground(process.argv[2] ?? `installed-${Date.now()}`);
if (existsSync(root)) throw new Error('The folder must be new.');
const home = join(root, 'app'), data = join(root, 'data'), project = join(root, 'shop');
mkdirSync(project, { recursive: true });
let failed = 0;
const check = (name, good, more = '') => { console.log(good ? 'ok  ' : 'BAD ', name, good ? '' : JSON.stringify(more)); if (!good) failed++; };
const answers = (url) => new Promise((done) => { get(url, (one) => { one.resume(); done(true); }).on('error', () => done(false)); });
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

writeFileSync(join(project, 'server.mjs'), "import { createServer } from 'node:http'; import { writeFileSync } from 'node:fs';\ncreateServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<h1>shop</h1>'); }).listen(0, '127.0.0.1', function () { console.log('http://localhost:' + this.address().port); writeFileSync('pid.txt', String(process.pid)); });\n");
writeFileSync(join(project, 'package.json'), JSON.stringify({ scripts: { dev: 'node server.mjs' } }));
// the folder dialog of Windows cannot be answered from here, so the app from the sources puts the project into the office first
{
  const { app, page } = await start({ data, fresh: false, simulated: false, project, size: [1100, 700] });
  await page.evaluate(async () => { const { desk: engine } = window; await engine.setSettings({ welcomed: true, language: 'fa', theme: 'light' }); await engine.addProject(); });
  await app.close();
}

try {
  check('it installs without questions', (await install(home)) === 0 && existsSync(join(home, EXE)));
  const shortcuts = links();
  check('desktop and start menu', shortcuts.length === 2 && shortcuts.every((one) => one.target === join(home, EXE)), shortcuts);
  check('Windows knows it', registered()[0]?.DisplayName?.startsWith('Bot Office Check'), registered());
  check('it did not start by itself in a silent installation', processesOf(root).length === 0, processesOf(root));
  for (const file of ['resources/NOTICES.txt', 'LICENSE.electron.txt', 'LICENSES.chromium.html']) check(`there is ${file}`, existsSync(join(home, file)));

  // ---- fuses, as written in the program and as it behaves
  const wire = await getCurrentFuseWire(join(home, EXE));
  const on = (fuse) => wire[fuse] === 49;
  check('fuses', !on(FuseV1Options.RunAsNode) && !on(FuseV1Options.EnableNodeOptionsEnvironmentVariable) && !on(FuseV1Options.EnableNodeCliInspectArguments) && on(FuseV1Options.OnlyLoadAppFromAsar) && on(FuseV1Options.EnableEmbeddedAsarIntegrityValidation) && !on(FuseV1Options.GrantFileProtocolExtraPrivileges), wire);
  const mark = join(root, 'mark.txt');
  writeFileSync(join(root, 'spy.cjs'), `require('fs').appendFileSync(${JSON.stringify(mark)}, 'x')`);
  const other = join(root, 'other');
  const wrong = { BOT_OFFICE_DEBUG: '1', BOT_OFFICE_DATA: other, BOT_OFFICE_SIMULATED: '1', BOT_OFFICE_DEMO: '1', BOT_OFFICE_BLIND: '1', BOT_OFFICE_TIME: '23:30', BOT_OFFICE_THEME: 'dark', ELECTRON_RENDERER_URL: 'http://127.0.0.1:9' };
  mkdirSync(join(home, 'resources/app'));
  writeFileSync(join(home, 'resources/app/package.json'), '{"main":"spy.cjs"}');
  cpSync(join(root, 'spy.cjs'), join(home, 'resources/app/spy.cjs'));
  const node = spawn(join(home, EXE), [join(root, 'spy.cjs'), `--user-data-dir=${join(root, 'as-node')}`], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: 'ignore' });
  await wait(4000);
  check('it is no Node for others', !existsSync(mark) && node.exitCode === null, node.exitCode);
  node.kill();
  {
    const { page, close, problems } = await open(home, data, { env: { ...wrong, NODE_OPTIONS: `--require ${join(root, 'spy.cjs')}` }, args: ['--inspect=9377'] });
    check('NODE_OPTIONS and a loose app folder are ignored', !existsSync(mark));
    check('--inspect opens nothing', !(await answers('http://127.0.0.1:9377/json')));
    await wait(1500);
    const found = await page.evaluate(async () => ({ dark: matchMedia('(prefers-color-scheme: dark)').matches, debug: 'officeDebug' in window, url: location.href, fake: await window.desk.probe('fake').then(() => 'answered', (error) => error.message), projects: (await window.desk.state()).projects.length }));
    check('no switch for developers works', !existsSync(other) && !found.debug && !found.dark && found.url === 'app://office/index.html' && found.fake !== 'answered' && found.projects === 1, found);
    const about = await page.evaluate(() => window.desk.about());
    check('it knows its version and has the licences', about.version === /Setup-(.+)\.exe$/.exec(installer())[1] && about.notices, about);
    check('the scene is drawn', await page.waitForSelector('canvas', { timeout: 30_000 }).then(() => true));
    check('no errors in the window', problems.length === 0, problems);
    await close();
  }
  rmSync(join(home, 'resources/app'), { recursive: true });
  {
    // one changed letter in the archive
    const file = join(home, 'resources/app.asar'), whole = readFileSync(file), at = whole.indexOf('requestSingleInstanceLock'), hand = openSync(file, 'r+'), old = Buffer.alloc(1);
    readSync(hand, old, 0, 1, at);
    writeSync(hand, Buffer.from('R'), 0, 1, at);
    const child = spawn(join(home, EXE), [`--user-data-dir=${join(root, 'changed')}`], { stdio: 'ignore' });
    const ended = await Promise.race([new Promise((done) => child.on('exit', (code) => done(code ?? 'signal'))), wait(8000).then(() => null)]);
    check('a changed archive does not start', ended !== null && ended !== 0, ended);
    child.kill();
    writeSync(hand, old, 0, 1, at);
  }

  // ---- installing over the running app
  {
    const { page, gone } = await open(home, data);
    await page.evaluate(async () => { const [one] = (await window.desk.state()).projects; await window.desk.saveNote({ projectId: one.id, text: 'این یادداشت می‌ماند.' }); await window.browser.run(one.id, 'dev', 'node server.mjs'); });
    for (let i = 0; i < 100 && !existsSync(join(project, 'pid.txt')); i++) await wait(200);
    const pid = Number(readFileSync(join(project, 'pid.txt'), 'utf8'));
    check('a program of the project runs in the app', alive(pid));
    const began = Date.now();
    check('it installs over the running app', (await install(home)) === 0);
    const code = await Promise.race([gone, wait(1000).then(() => 'still there')]);
    check(`the old one ended by itself (${((Date.now() - began) / 1000).toFixed(0)} s)`, code === 0, code);
    check('and what it had started', !alive(pid) && processesOf(root).length === 0, processesOf(root));
    const again = await open(home, data);
    const kept = await again.page.evaluate(async () => { const { projects, notes } = await window.desk.state(); return { projects: projects.length, notes: notes.map((one) => one.text) }; });
    check('the office is still there', kept.projects === 1 && kept.notes.includes('این یادداشت می‌ماند.'), kept);
    // removing it while it runs
    await uninstall(home);
    const removed = Date.now(), end = await Promise.race([again.gone, wait(15_000).then(() => 'still there')]);
    check(`removing ends the app too (${((Date.now() - removed) / 1000).toFixed(1)} s after the uninstaller)`, end === 0, end);
  }
  // ---- shortcuts that point somewhere else, and one that the user threw away
  {
    const bend = (file) => ps(`$l=(New-Object -ComObject WScript.Shell).CreateShortcut('${file}');$l.TargetPath='C:\\Windows\\notepad.exe';$l.WorkingDirectory='C:\\Windows';$l.Save()`);
    await install(home);
    const both = links();
    for (const { file } of both) bend(file);
    check('they were bent', links().every((one) => /notepad/i.test(one.target)), links());
    await install(home);
    check('installing puts wrong shortcuts right', links().length === 2 && links().every((one) => one.target === join(home, EXE) && one.folder === home), links());
    // the sample day has something to notify about, and Windows then learns who the app is
    const before = samples();
    const key = `HKCU:\\Software\\Classes\\CLSID\\${/CHECK_TOAST_ID = '(.+)'/.exec(readFileSync('src/shared/app-id.ts', 'utf8'))[1]}`;
    const known = () => ps(`(Get-ItemProperty -LiteralPath '${key}\\LocalServer32' -ErrorAction SilentlyContinue).'(default)'; exit 0`);
    const day = await open(home, join(root, 'sample'), { args: ['--sample=en'] });
    for (let i = 0; i < 60 && !known(); i++) await wait(1000);
    check('Windows knows whose notifications they are', known().includes(join(home, EXE)), known());
    await day.page.click('.simulated.sample button').catch(() => {});
    check('the sample ends', (await Promise.race([day.gone, wait(8000).then(() => 'still there')])) !== 'still there');
    for (const name of samples().filter((one) => !before.includes(one))) rmSync(join(tmpdir(), name), { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    ps(`Remove-Item -LiteralPath '${key}' -Recurse -ErrorAction SilentlyContinue; exit 0`);
    check('notifications leave the shortcuts right', links().length === 2 && links().every((one) => one.target === join(home, EXE)), links());
    const desktop = both.find((one) => !/Start Menu/i.test(one.file)).file;
    rmSync(desktop);
    await install(home);
    check('a shortcut the user removed stays away', !existsSync(desktop) && links().length === 1 && links()[0].target === join(home, EXE), links());
    await uninstall(home);
  }
  check('nothing is left of it', !existsSync(home) && links().length === 0 && registered().length === 0, { links: links(), registered: registered() });
  check('the data stays', existsSync(join(data, 'office.sqlite')));
  check('no process is left', processesOf(root).length === 0, processesOf(root));
} finally {
  await uninstall(home).catch(() => {});
}
console.log(failed ? `${failed} faults` : 'the installed app is fine');
process.exit(failed ? 1 : 0);
