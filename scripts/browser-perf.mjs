// The frame rate of the office before the browser was opened and after it was closed again, and how busy the computer is meanwhile.
// Usage: node scripts/browser-perf.mjs [control]   with "control" the browser stays closed, to see what time alone does
import { cpus } from 'node:os';
import { pages } from './pages.mjs';
import { start } from './shell.mjs';

const control = process.argv[2] === 'control';
const site = await pages();
const { app, page } = await start({ data: 'out/browser-perf', args: ['--disable-features=CalculateNativeWinOcclusion', '--disable-frame-rate-limit', '--disable-gpu-vsync'] });
await page.evaluate(async () => { await window.engine.setSettings({ welcomed: true }); window.old = true; location.reload(); }).catch(() => {});
await page.waitForFunction(() => window.officeDebug && !window.old, null, { timeout: 30000 });
await page.waitForTimeout(3000);
const load = () => cpus().reduce((sum, { times }) => ({ idle: sum.idle + times.idle, all: sum.all + Object.values(times).reduce((a, b) => a + b, 0) }), { idle: 0, all: 0 });
const measure = async (label) => {
  const before = load();
  const found = await page.evaluate(() => new Promise((done) => {
    const began = performance.now();
    let frames = 0;
    let last = window.officeDebug.frames();
    // a picture counts only when the office was really drawn for it
    const tick = () => {
      const now = window.officeDebug.frames();
      if (now !== last) frames++;
      last = now;
      if (performance.now() - began < 6000) requestAnimationFrame(tick);
      else done((1000 * frames) / (performance.now() - began));
    };
    requestAnimationFrame(tick);
  }));
  const after = load();
  console.log(label.padEnd(26), `${Math.round(found)} fps`, `computer ${Math.round(100 * (1 - (after.idle - before.idle) / (after.all - before.all)))}% busy`);
};
for (let round = 1; round <= 2; round++) {
  await measure(`${round}: before`);
  if (control) { await page.waitForTimeout(8000); continue; }
  await page.click('.menu .web');
  await page.waitForFunction(() => document.querySelector('.address')?.value !== undefined);
  await page.fill('.address', String(site.port));
  await page.press('.address', 'Enter');
  await page.waitForTimeout(1000);
  await measure(`${round}: browser open`);
  await page.click('.browser .home');
  await page.waitForTimeout(1000);
}
await measure('at the end');
await app.close();
site.close();
process.exit(0);
