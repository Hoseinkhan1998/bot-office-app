// Opens the chat at several moments after a reload and checks that the picture always takes the size of the room it has.
// Usage: node scripts/size-check.mjs [rounds]
import { start } from './shell.mjs';

const rounds = Number(process.argv[2] ?? 1);
const { app, page } = await start({ data: 'out/size-check', size: [1366, 768] });
await page.evaluate(() => window.engine.setSettings({ welcomed: true }));
let bad = 0;
for (let round = 0; round < rounds; round++) {
  for (let wait = 0; wait <= 1000; wait += 100) {
    // the chat must be shut before the page starts again
    await page.evaluate(() => { sessionStorage.clear(); location.reload(); }).catch(() => {});
    await page.waitForFunction((ms) => {
      if (window.pressed) return true;
      const door = document.querySelector('.enter');
      if (door && !window.waiting) { window.waiting = true; setTimeout(() => { document.querySelector('.enter').click(); window.pressed = performance.now(); }, ms); }
      return false;
    }, wait, { timeout: 30000 });
    await page.waitForFunction(() => window.officeDebug, null, { timeout: 30000 });
    await page.waitForTimeout(700);
    const seen = await page.evaluate(() => {
      const widthOf = (one) => Math.round(document.querySelector(one).getBoundingClientRect().width);
      return { stage: widthOf('.stage'), canvas: widthOf('canvas'), holder: Math.round(document.querySelector('canvas').parentElement.getBoundingClientRect().width), pixels: document.querySelector('canvas').width };
    });
    const fine = Math.abs(seen.stage - seen.canvas) <= 1 && seen.stage < 1300;
    if (!fine) bad++;
    console.log(fine ? 'ok  ' : 'BAD ', `chat after ${wait} ms`, JSON.stringify(seen));
  }
}
// the same fault made on purpose, because chance shows it only now and then
await page.evaluate(() => window.officeDebug.misplace(1366, 768));
await page.waitForTimeout(300);
const repaired = await page.evaluate(() => Math.abs(document.querySelector('canvas').getBoundingClientRect().width - document.querySelector('.stage').getBoundingClientRect().width) <= 1);
console.log(repaired ? 'ok  ' : 'BAD ', 'a wrong size set behind the office is put right');
if (!repaired) bad++;
await app.close();
console.log(bad ? `${bad} times the picture kept its old size` : 'the picture always fits');
process.exit(bad ? 1 : 0);
