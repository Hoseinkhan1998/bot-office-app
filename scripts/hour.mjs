// The simulated team works for a long time; memory of all processes at the beginning and later, and the time to the first picture.
// Usage: node scripts/hour.mjs [minutes]
import { mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { plain } from './plain.mjs';
import { start } from './shell.mjs';

const minutes = Number(process.argv[2] ?? 60), wait = (ms) => new Promise((done) => setTimeout(done, ms));
const data = resolve('out/hour'), project = join(data, 'shop');
rmSync(data, { recursive: true, force: true });
mkdirSync(project, { recursive: true });
{
  const { app, page } = await start({ data, fresh: false, project });
  await page.evaluate(async () => {
    const { engine } = window;
    await engine.setSettings({ welcomed: true, language: 'fa' });
    const made = await engine.addProject(), ids = [];
    for (const [name, level] of [['سارا', 'trusted'], ['امید', 'read'], ['نگار', 'read']]) ids.push((await engine.saveEmployee({ name, title: 'برنامه‌نویس', job: '', provider: 'fake', model: 'dev', effort: null, level, approver: 'ceo', extra: '', role: 'developer' })).id);
    await engine.setRoutes(ids.map((to) => ({ from: 'pm', to, together: true })));
    await engine.newConversation(made.id, 'x');
  });
  await app.close();
}
const app = await plain({ data, args: ['--disable-features=CalculateNativeWinOcclusion', '--js-flags=--expose-gc', '--enable-precise-memory-info'] });
await app.page.waitForFunction(() => window.officeDebug);
const sizes = () => JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-Command', `ConvertTo-Json @(Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -eq ${app.pid} -or $_.ParentProcessId -eq ${app.pid} } | ForEach-Object { @{ type=[regex]::Match([string]$_.CommandLine,'--type=([\\w-]+)').Groups[1].Value; name=$_.Name; mb=[math]::Round((Get-Process -Id $_.ProcessId).PrivateMemorySize64/1MB) } })`]).toString());
const sample = async (at) => {
  const page = await app.page.evaluate(async () => { globalThis.gc?.(); const { tasks } = await window.engine.state(); const { geometries, textures } = window.officeDebug.stats(); return { heapMB: Math.round(performance.memory.usedJSHeapSize / 1048576), nodes: document.querySelectorAll('*').length, geometries, textures, tasks: tasks.length }; });
  const all = sizes();
  console.log(`${String(at).padStart(3)} min`, JSON.stringify({ all: all.reduce((sum, one) => sum + one.mb, 0), ...Object.fromEntries(all.map((one) => [one.type || one.name, one.mb])), ...page }));
};
await wait(10_000);
await app.page.evaluate(() => { setInterval(async () => { const { conversations, tasks, approvals } = await window.engine.state(); for (const one of approvals) if (one.status === 'pending' && one.approver === 'ceo') await window.engine.answerApproval(one.id, 'once').catch(() => {}); if (!tasks.some((one) => ['waiting', 'running', 'reported'].includes(one.status))) await window.engine.sendToPm(conversations[0].id, 'three notes').catch(() => {}); }, 2000); });
await wait(50_000);
await sample(1);
for (let at = 10; at <= minutes; at += 10) { await wait((at === 10 ? 9 : 10) * 60_000); await sample(at); }
await app.close();
process.exit(0);
