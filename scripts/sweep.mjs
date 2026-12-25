// Walks the edges of the allowed camera range in the built app, at window shapes from
// 4:3 to 21:9. The background is painted magenta, so any pixel of it is void; the
// camera's distance to the nearest surface shows whether it ever enters an object.
// Usage: node scripts/sweep.mjs [dirForExtremePictures]
import { _electron as electron } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });

const SHAPES = { '4x3': [1280, 960], '3x2': [1500, 1000], '16x10': [1536, 960], '16x9': [1600, 900], '21x9': [1890, 810] };
const AZIMUTHS = [-38, -25, -12, 0, 12, 25, 38];
const ELEVATIONS = [11, 13.43, 22, 31];
const PANS = [[0, 0], [-1e4, -1e4], [1e4, -1e4], [-1e4, 1e4], [1e4, 1e4]];
const rad = (degrees) => (degrees * Math.PI) / 180;

const app = await electron.launch({
  args: ['.', '--force-device-scale-factor=1'],
  env: { ...process.env, BOT_OFFICE_DEBUG: '1', BOT_OFFICE_DEMO: '1' },
});
const page = await app.firstWindow();
await page.waitForFunction(() => window.officeDebug, null, { timeout: 30000 });
await page.waitForTimeout(2000);
// overlays are not part of the room
await page.addStyleTag({ content: '.brand, .views, .badge { display: none !important }' });
// two pictures are compared, so nothing pink may move between them
await page.evaluate(() => (window.officeDebug.office.runtime.paused = true));
await page.evaluate(() => window.officeDebug.setBackground('#ff00ff'));

const frame = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
// Offsets of the pixels that look magenta.
const magenta = () =>
  app.evaluate(async ({ BrowserWindow }) => {
    const bitmap = (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toBitmap();
    const found = [];
    // BGRA; the tone mapping and vignette dim magenta but keep its shape
    for (let i = 0; i < bitmap.length; i += 4) {
      if (bitmap[i] > 170 && bitmap[i + 2] > 170 && bitmap[i + 1] < 90 && Math.abs(bitmap[i] - bitmap[i + 2]) < 16) found.push(i);
    }
    return found;
  });

/** Pixels of background: magenta ones that stop being magenta when the background turns black. */
const voidPixels = async () => {
  const first = await magenta();
  if (!first.length) return 0;
  await page.evaluate(() => window.officeDebug.setBackground('#000000'));
  await frame();
  const still = new Set(await magenta()); // the pink of a screen, say
  await page.evaluate(() => window.officeDebug.setBackground('#ff00ff'));
  await frame();
  return first.filter((pixel) => !still.has(pixel)).length;
};

let worstOverall = 0;
for (const [shape, [width, height]] of Object.entries(SHAPES)) {
  await app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0].setContentSize(s[0], s[1]), [width, height]);
  await page.waitForTimeout(600);
  let worst = { pixels: 0 };
  let views = 0;
  for (const azimuth of AZIMUTHS) {
    for (const elevation of ELEVATIONS) {
      for (const [u, v] of PANS) {
        await page.evaluate((view) => window.officeDebug.setView(view), { azimuth: rad(azimuth), elevation: rad(elevation), u, v });
        await frame();
        const pixels = await voidPixels();
        views++;
        if (pixels > worst.pixels) worst = { pixels, azimuth, elevation, u: Math.sign(u), v: Math.sign(v), png: await page.screenshot() };
        const extreme = Math.abs(azimuth) === 38 && (elevation === 11 || elevation === 31) && u !== 0;
        if (out && shape === '16x9' && extreme) {
          await page.screenshot({ path: join(out, `a${azimuth}-e${elevation}-u${Math.sign(u)}-v${Math.sign(v)}.jpg`), quality: 85 });
        }
      }
    }
  }
  const { png, ...where } = worst;
  if (png && out) writeFileSync(join(out, `void-${shape}.png`), png);
  console.log(`${shape.padEnd(6)} ${views} views, most void pixels in one: ${worst.pixels}`, worst.pixels ? JSON.stringify(where) : '');
  worstOverall = Math.max(worstOverall, worst.pixels);
}

await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1536, 1024));
let closest = { distance: Infinity };
for (let a = -38; a <= 38; a += 4.75) {
  for (let e = 11; e <= 31; e += 2.5) {
    await page.evaluate((view) => window.officeDebug.setView(view), { azimuth: rad(a), elevation: rad(e) });
    await frame();
    const distance = await page.evaluate(() => window.officeDebug.clearance());
    if (distance < closest.distance) closest = { distance, azimuth: a, elevation: e };
  }
}
console.log('nearest surface to the camera anywhere:', closest.distance.toFixed(2), 'm', JSON.stringify(closest));
await app.close();
// the near plane is at 0.3 m; a stray pixel or two is antialiasing
if (worstOverall > 4 || closest.distance < 0.4) process.exitCode = 1;
