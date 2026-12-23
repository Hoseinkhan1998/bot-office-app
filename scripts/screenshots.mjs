// Screenshots of the built app from all round, compare.jpg (the approved default view
// left, this one right) and turn.mp4 (one full turn).
// Usage: node scripts/screenshots.mjs [outDir]
import { _electron as electron } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const out = process.argv[2] ?? join('docs', 'progress', '03');
mkdirSync(out, { recursive: true });

const rad = (degrees) => (degrees * Math.PI) / 180;
const look = (azimuth, elevation, zoom = 1, x = 0, z = -9) => ({ azimuth: rad(azimuth), elevation: rad(elevation), zoom, x, z });

const SHOTS = {
  default: {},
  ...Object.fromEntries(
    [0, 45, 90, 135, 180, 225, 270, 315].map((a) => [`turn-${String(a).padStart(3, '0')}`, look(a, 30, 0.72)]),
  ),
  top: look(0, 88, 0.34, -0.2, -9.3),
  'front-wall': look(180, 17, 0.95, 0, -7),
  entrance: look(-72, 24, 1.7, 3.8, -11.8),
  'desk-green-a': look(40, 32, 3.2, -1.3, -3.4),
  'desk-green-b': look(215, 32, 3.2, -1.3, -3.4),
  'desk-red-a': look(-40, 32, 3.2, 1.3, -3.4),
  'desk-red-b': look(145, 32, 3.2, 1.3, -3.4),
  'room-pm': look(14, 30, 2.4, 1.3, -16.4),
  'room-ceo': look(-14, 30, 2.4, 4.8, -16.4),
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
console.log('scene', await page.evaluate(() => window.officeDebug.stats()));
for (const [name, view] of Object.entries(SHOTS)) {
  await page.evaluate((v) => window.officeDebug.setView(v), view);
  await page.waitForTimeout(900);
  // JPEG keeps the repository small; the default view stays lossless for later comparison.
  await page.screenshot(
    name === 'default' ? { path: join(out, 'default.png') } : { path: join(out, `${name}.jpg`), quality: 90 },
  );
}

// One full turn in small steps, so that walls lowering and rising can be watched.
const frames = mkdtempSync(join(tmpdir(), 'office-turn-'));
await page.evaluate((v) => window.officeDebug.setView(v), look(0, 24, 0.75));
await page.waitForTimeout(900);
for (let i = 0; i < 144; i++) {
  await page.evaluate((v) => window.officeDebug.setView(v), look(i * 2.5, 24, 0.75));
  await page.waitForTimeout(60);
  await page.screenshot({ path: join(frames, `${String(i).padStart(3, '0')}.png`) });
}
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args]);
ffmpeg('-framerate', '24', '-i', join(frames, '%03d.png'), '-vf', 'scale=960:640', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '24', join(out, 'turn.mp4'));
rmSync(frames, { recursive: true, force: true });
ffmpeg(
  '-i', join('docs', 'progress', '02', 'default.png'),
  '-i', join(out, 'default.png'),
  '-filter_complex', 'hstack',
  join(out, 'compare.jpg'),
);
console.log(errors.length ? errors.join('\n') : 'no console errors or warnings');
await app.close();
