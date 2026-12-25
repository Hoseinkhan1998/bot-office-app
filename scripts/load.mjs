// What the whole app costs this computer, all its processes together, in an app started the ordinary way.
// CPU is a share of all cores. Usage: node scripts/load.mjs [seconds] [names of cases, with ;]
import { execFile, spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { cpus } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { plain } from './plain.mjs';
import { start } from './shell.mjs';

const seconds = Number(process.argv[2] ?? 60), only = process.argv[3]?.split(';');
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const run = promisify(execFile);
const data = resolve('out/load'), project = join(data, 'shop');
rmSync(data, { recursive: true, force: true });
mkdirSync(project, { recursive: true });
{
  const { app, page } = await start({ data, fresh: false, project });
  await page.evaluate(async () => {
    const { engine } = window;
    await engine.setSettings({ welcomed: true, language: 'fa' });
    const project = await engine.addProject(), ids = [];
    for (const [name, level] of [['سارا', 'trusted'], ['امید', 'read'], ['نگار', 'read']]) ids.push((await engine.saveEmployee({ name, title: 'برنامه‌نویس', job: '', provider: 'fake', model: 'dev', effort: null, level, approver: 'ceo', extra: '', role: 'developer' })).id);
    await engine.setRoutes(ids.map((to) => ({ from: 'pm', to, together: true })));
    await engine.newConversation(project.id, 'x');
  });
  await app.close();
}
const script = (pid) => `$ErrorActionPreference='SilentlyContinue'; $all=Get-CimInstance Win32_Process; $ids=@(${pid}); do { $n=$ids.Count; $ids=@($ids + ($all | Where-Object { $ids -contains $_.ParentProcessId } | ForEach-Object { $_.ProcessId }) | Select-Object -Unique) } while ($ids.Count -ne $n);
$p=Get-Process -Id $ids; $cpu=0; $p | ForEach-Object { $cpu+=$_.TotalProcessorTime.TotalMilliseconds }; $cpu=[math]::Round($cpu); $mem=($p | Measure-Object -Sum PrivateMemorySize64).Sum; $gpu=0; $gm=0;
(Get-Counter '\\GPU Engine(*)\\Utilization Percentage').CounterSamples | Where-Object { $_.InstanceName -match 'pid_(\\d+)_' -and $ids -contains [int]$Matches[1] } | ForEach-Object { $gpu+=$_.CookedValue };
(Get-Counter '\\GPU Process Memory(*)\\Dedicated Usage').CounterSamples | Where-Object { $_.InstanceName -match 'pid_(\\d+)_' -and $ids -contains [int]$Matches[1] } | ForEach-Object { $gm+=$_.CookedValue };
Write-Output "$cpu $([math]::Round($mem/1MB)) $([math]::Round($gpu,1)) $([math]::Round($gm/1MB)) $([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())"`;
const look = async (pid) => (await run('powershell.exe', ['-NoProfile', '-Command', script(pid)])).stdout.trim().split(/\s+/).map(Number);
const most = { tasks: 0 };

export async function cost(app, forSeconds, front) {
  const { pid } = app;
  const drawn = await app.page.evaluate(() => { window.unseen = []; document.addEventListener('visibilitychange', () => window.unseen.push(document.visibilityState)); return window.officeDebug.frames(); });
  const gpu = [];
  let first, last;
  // a page that Playwright looks at believes that it has the keyboard, which is wanted in the first cases
  await (front ? (work) => work() : app.alone)(async () => {
    await wait(2500);
    first = await look(pid);
    for (const end = Date.now() + forSeconds * 1000; Date.now() < end;) { await wait(3000); last = await look(pid); gpu.push(last[2]); }
  });
  const after = await app.page.evaluate(async () => ({ frames: window.officeDebug.frames(), unseen: window.unseen.includes('hidden'), running: (await window.engine.state()).tasks.filter((one) => one.status === 'running').length }));
  most.tasks = after.running;
  const span = last[4] - first[4];
  return { cpu: +(((last[0] - first[0]) / span / cpus().length) * 100).toFixed(1), gpu: +(gpu.reduce((a, b) => a + b, 0) / gpu.length).toFixed(1), memoryMB: last[1], gpuMemoryMB: last[3], renders: after.frames - drawn, unseen: after.unseen };
}

const CASES = {
  'visible, in front, idle': async () => {},
  'visible, in front, three at work': async (app) => { await busy(app); },
  'visible beside another program, idle': async () => {},
  'visible beside another program, three at work': async (app) => { await busy(app); },
  'large chat': async ({ page }) => { await page.locator('.enter').click(); await page.locator('.chat header button').nth(-2).click(); await page.waitForSelector("[data-chat='full']"); },
  'covered by another window': async () => { cover = spawn('powershell.exe', ['-NoProfile', '-Command', "Add-Type -A System.Windows.Forms; $f=New-Object Windows.Forms.Form; $f.WindowState='Maximized'; $f.Add_Shown({$f.Activate()}); [Windows.Forms.Application]::Run($f)"], { windowsHide: false }); await wait(4000); },
  'minimised': async (app) => { app.show(6); await wait(1500); },
  'minimised, three at work': async (app) => { app.show(6); await wait(1500); await busy(app); },
};
let cover;
/** The scripted people begin, and get the next work until the app ends. */
async function busy({ page }) {
  await page.evaluate(() => { const again = async () => { const { conversations, tasks } = await window.engine.state(); if (!tasks.some((one) => ['waiting', 'running'].includes(one.status))) await window.engine.sendToPm(conversations[0].id, 'three slow').catch(() => {}); }; void again(); setInterval(again, 3000); });
  await wait(6000);
}
if (process.argv[1].endsWith('load.mjs')) {
  for (const [name, prepare] of Object.entries(CASES)) {
    if (only && !only.includes(name)) continue;
    // Somebody may work at this computer, and a window that they cover stops drawing. In the cases that need a seen window it
    // does not notice that, so it costs what it costs in front.
    const seenCase = name.startsWith('visible') || name === 'large chat';
    const app = await plain({ data, args: seenCase ? ['--disable-features=CalculateNativeWinOcclusion'] : [] });
    await app.page.waitForFunction(() => window.officeDebug);
    await wait(8000);
    // the keyboard cannot be taken from whoever works here, so the page is told that another program has it
    if (name.startsWith('visible beside')) await app.page.evaluate(() => { document.hasFocus = () => false; });
    await prepare(app);
    most.tasks = 0;
    const seen = await cost(app, seconds, name.startsWith('visible, in front'));
    // somebody who works at this computer may put the window away
    const void_ = name.startsWith('visible') && (seen.unseen || seen.renders < seconds * 250);
    console.log(void_ ? 'VOID' : '    ', name.padEnd(46), JSON.stringify(seen), `running tasks ${most.tasks}`);
    cover?.kill(); cover = undefined;
    await app.close();
  }
  process.exit(0);
}
