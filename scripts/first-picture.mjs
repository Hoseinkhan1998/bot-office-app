// Time from the start of the finished app to the first picture of the office, and what it does with no or slow graphics.
// Usage: node scripts/first-picture.mjs <folder with Bot Office.exe> <new folder in the playground> <folder for pictures>
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { open, playground, ps, wait } from './packaged.mjs';

const folder = resolve(process.argv[2]), root = playground(process.argv[3]), out = process.argv[4] ?? 'out/first';
mkdirSync(out, { recursive: true });
const only = process.argv[5];
const CASES = [['ordinary 1 (new office)', 'a', []], ['ordinary 2', 'a', []], ['ordinary 3', 'a', []], ['no graphics chip, drawn by the processor', 'b', ['--disable-gpu']], ['no 3D at all', 'c', ['--disable-gpu', '--disable-software-rasterizer']]];
for (const [name, data, args] of CASES.filter(([one]) => !only || one.includes(only))) {
  const { page, began, child, close, problems } = await open(folder, join(root, data), { args: [...args, '--disable-features=CalculateNativeWinOcclusion'], size: [1366, 768] });
  const shell = Date.now() - began;
  const state = await Promise.race([
    page.waitForFunction(() => { const one = document.querySelector('canvas'); return one && getComputedStyle(one).opacity === '1' && document.querySelectorAll('.app .label').length ? 'office' : document.querySelector('.status button') ? 'said why not' : ''; }, null, { timeout: 90_000, polling: 100 }).then((it) => it.jsonValue()),
    wait(95_000).then(() => 'nothing'),
  ]).catch((error) => error.message.split('\n')[0]);
  const shown = Date.now() - began;
  await wait(8000);
  const fps = await page.evaluate(() => new Promise((done) => { let n = 0; const t = performance.now(); const tick = (now) => { n++; if (now - t > 6000) done((n / (now - t)) * 1000); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); }));
  // how long the window needs to answer a click
  const answer = await page.evaluate(async () => { const times = []; for (let i = 0; i < 10; i++) { const t = performance.now(); await new Promise((done) => setTimeout(done, 0)); times.push(performance.now() - t); await new Promise((done) => setTimeout(done, 150)); } return Math.max(...times); });
  const cpu = Number(ps(`$a=@(Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -eq ${child.pid} -or $_.ParentProcessId -eq ${child.pid} } | ForEach-Object ProcessId); $s={ $n=0; Get-Process -Id $a -EA SilentlyContinue | ForEach-Object { $n+=$_.TotalProcessorTime.TotalMilliseconds }; $n }; $x=& $s; Start-Sleep 4; $y=& $s; [math]::Round(($y-$x)/4000/[Environment]::ProcessorCount*100,1)`));
  const kind = await page.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'); const info = gl?.getExtension('WEBGL_debug_renderer_info'); return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'none'; });
  console.log(name.padEnd(42), JSON.stringify({ windowMs: shell, pictureMs: shown, state, turnsPerSecond: +fps.toFixed(1), slowestAnswerMs: Math.round(answer), cpu, kind, problems: problems.map((one) => one.slice(0, 160)).slice(0, 3) }));
  await page.screenshot({ path: join(out, `${name.replace(/\W+/g, '-')}.jpg`), type: 'jpeg', quality: 80, timeout: 60_000 }).catch((error) => console.log('  no picture', error.message.split('\n')[0]));
  await close().catch((error) => { console.log('  ', error.message); child.kill(); });
}
process.exit(0);
