// How long pictures take with nothing flying and while something flies, the first flight included.
// Usage: npm run build, then node scripts/flight-pace.mjs
import { _electron as electron } from '@playwright/test';
const app = await electron.launch({ args: ['.', '--force-device-scale-factor=1', '--disable-features=CalculateNativeWinOcclusion'], env: { ...process.env, BOT_OFFICE_DEBUG: '1', BOT_OFFICE_DEMO: '1' } });
const page = await app.firstWindow();
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1536, 1024));
await page.waitForFunction(() => window.officeDebug, null, { timeout: 30000 });
await page.waitForTimeout(6000);
await page.evaluate(() => { window.officeDebug.office.source.setEnabled(false); window.officeDebug.everyFrame(true); });
await page.waitForTimeout(3000);
const measure = (seconds, send) => page.evaluate(async ([s, list]) => {
  const { flights } = window.officeDebug.office;
  for (const [kind, from, to] of list) flights?.send({ kind, from, to });
  const times = [];
  await new Promise((done) => { let last = performance.now(); const end = last + s * 1000; const tick = (now) => { times.push(now - last); last = now; now < end ? requestAnimationFrame(tick) : done(); }; requestAnimationFrame(tick); });
  times.shift(); times.sort((a, b) => a - b);
  const at = (p) => +times[Math.min(times.length - 1, Math.floor(times.length * p))].toFixed(1);
  return { pictures: times.length, perSecond: Math.round(times.length / s), middle: at(0.5), p99: at(0.99), longest: at(1) };
}, [seconds, send]);
const rows = { 'nothing flies': await measure(5, []), 'the first flight': await measure(1.8, [['task', 'pm', 'blue']]), 'nothing again': await measure(5, []) };
rows['three flights'] = await measure(3, [['task', 'pm', 'blue'], ['task', 'pm', 'red'], ['task', 'pm', 'pink']]);
rows['nothing at the end'] = await measure(5, []);
console.table(rows);
console.log(await page.evaluate(() => window.officeDebug.stats()));
await app.close();
