// Screenshots of the built app, and compare.png (reference left, app right).
// Usage: node scripts/screenshots.mjs [outDir]
import { _electron as electron } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const out = process.argv[2] ?? join('docs', 'progress', '02');
mkdirSync(out, { recursive: true });

/** Zoomed views, given as the reference pixel to centre on. */
const SHOTS = {
  default: {},
  'robot-closeup': { zoom: 2.9, centerU: 1240, centerV: 778 },
  'pm-ceo-rooms': { zoom: 2.1, centerU: 1085, centerV: 240 },
  lounge: { zoom: 1.9, centerU: 780, centerV: 540 },
};

const app = await electron.launch({
  args: ['.', '--force-device-scale-factor=1'],
  env: { ...process.env, BOT_OFFICE_DEBUG: '1' },
});
const errors = [];
const page = await app.firstWindow();
page.on('console', (message) => {
  if (message.type() === 'error' || message.type() === 'warning') errors.push(`${message.type()}: ${message.text()}`);
});
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
await page.reload();
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1536, 1024));
await page.waitForFunction(() => window.officeDebug, null, { timeout: 30000 });
await page.waitForTimeout(2500);

console.log('viewport', await page.evaluate(() => [innerWidth, innerHeight]));
console.log('renderer', await page.evaluate(() => window.officeDebug.renderer()));
console.log('scene', await page.evaluate(() => window.officeDebug.stats()));
for (const [name, view] of Object.entries(SHOTS)) {
  await page.evaluate((v) => window.officeDebug.setView(v), view);
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(out, `${name}.png`) });
}
execFileSync('ffmpeg', [
  '-loglevel', 'error', '-y',
  '-i', join('docs', 'reference', 'office-reference.png'),
  '-i', join(out, 'default.png'),
  '-filter_complex', '[0:v]scale=1536:1024[a];[1:v]scale=1536:1024[b];[a][b]hstack',
  join(out, 'compare.png'),
]);
console.log(errors.length ? errors.join('\n') : 'no console errors or warnings');
await app.close();
