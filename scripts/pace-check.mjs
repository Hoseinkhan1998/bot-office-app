// A computer that was busy for a moment must not leave the office slow, and the camera answers in every picture even then.
// Usage: node scripts/pace-check.mjs
import { start } from './shell.mjs';

const { app, page } = await start({ data: 'out/pace-check', size: [1366, 768], args: ['--disable-features=CalculateNativeWinOcclusion'] });
await page.evaluate(() => window.engine.setSettings({ welcomed: true }));
await page.waitForTimeout(3000);
let bad = 0;
const check = (what, fine, seen) => { if (!fine) bad++; console.log(fine ? 'ok  ' : 'BAD ', what, JSON.stringify(seen)); };
/** Pictures drawn in some ms, while each turn of the screen is held up. */
const seen = (ms, hold, move) => page.evaluate(([time, held, drag]) => new Promise((done) => {
  const { frames, view, setView } = window.officeDebug, before = frames(), began = performance.now();
  let turns = 0;
  const tick = (now) => {
    if (now - began > time) return done({ pictures: Math.round((frames() - before) / 33), turns });
    turns++;
    if (drag) setView({ azimuth: 0.1 + Math.sin(turns) * 0.1, elevation: view().elevation });
    for (const end = performance.now() + held; performance.now() < end;);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}), [ms, hold, move]);
const calm = await seen(1500, 0, false);
const held = await seen(4000, 150, false);
const drag = await seen(3000, 150, true);
const after = await seen(1000, 0, false);
check('a busy computer gets fewer pictures', held.pictures < held.turns * 0.6, held);
check('but every one while the camera moves', drag.pictures >= drag.turns * 0.8, drag);
check('and the office is quick again within a second', after.pictures > (calm.pictures / 1.5) * 0.6, { calm, after });
await app.close();
process.exit(bad ? 1 : 0);
