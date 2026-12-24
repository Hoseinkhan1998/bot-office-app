// Pictures of the built app at the ends of the camera's range, compare.jpg (the prompt 03
// default view left, this one right) and clips of the three mouse actions, played with
// real mouse events. Usage: node scripts/screenshots.mjs [outDir]
import { _electron as electron } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const out = process.argv[2] ?? join('docs', 'progress', '03b');
mkdirSync(out, { recursive: true });

const rad = (degrees) => (degrees * Math.PI) / 180;
const look = (azimuth, elevation, zoom = 1, u = 0, v = 0) => ({ azimuth: rad(azimuth), elevation: rad(elevation), zoom, u, v });

// u and v are pixels of the 1536x1024 window, from its middle
const SHOTS = {
  default: {},
  'corner-left': look(-38, 13.43),
  'corner-right': look(38, 13.43),
  highest: look(0, 31),
  'corner-left-high': look(-38, 31),
  'corner-right-high': look(38, 31),
  'robot-close': look(0, 13.43, 4.5, 495, 225),
};

const app = await electron.launch({
  args: ['.', '--force-device-scale-factor=1'],
  env: { ...process.env, BOT_OFFICE_DEBUG: '1', BOT_OFFICE_DEMO: '1' },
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

const set = async (view) => {
  await page.evaluate((v) => window.officeDebug.setView(v), view);
  await page.waitForTimeout(900);
};
console.log('viewport', await page.evaluate(() => [innerWidth, innerHeight]));
for (const [name, view] of Object.entries(SHOTS)) {
  await set(view);
  // JPEG keeps the repository small; the default view stays lossless for later comparison.
  await page.screenshot(name === 'default' ? { path: join(out, 'default.png') } : { path: join(out, `${name}.jpg`), quality: 90 });
}

// the clock, with the computer's own time written beside it
await set(look(0, 13.43, 6, -263, -372));
await page.evaluate(() => {
  const label = document.createElement('div');
  label.id = 'real-time';
  label.textContent = `computer time ${new Date().toLocaleTimeString('en-GB')}`;
  label.style.cssText = 'position:fixed;top:24px;left:24px;padding:10px 18px;background:#000c;color:#fff;font:600 34px "Segoe UI"';
  document.body.append(label);
});
await page.screenshot({ path: join(out, 'clock.jpg'), quality: 92 });
await page.evaluate(() => document.getElementById('real-time').remove());

// clips: a dot stands for the pointer, which screenshots do not contain
await page.evaluate(() => {
  const dot = document.createElement('div');
  dot.id = 'pointer';
  dot.style.cssText = 'position:fixed;width:22px;height:22px;margin:-11px;border-radius:50%;background:#fffc;border:3px solid #c3362b;pointer-events:none;display:none';
  document.body.append(dot);
  addEventListener('pointermove', (e) => Object.assign(dot.style, { display: 'block', left: `${e.clientX}px`, top: `${e.clientY}px` }), true);
});
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args]);

async function clip(name, start, actions) {
  const frames = mkdtempSync(join(tmpdir(), 'office-clip-'));
  let count = 0;
  const shoot = () => page.screenshot({ path: join(frames, `${String(count++).padStart(4, '0')}.jpg`), quality: 85 });
  await set(start);
  await actions(shoot);
  ffmpeg('-framerate', '20', '-i', join(frames, '%04d.jpg'), '-vf', 'scale=960:640', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '25', join(out, `${name}.mp4`));
  rmSync(frames, { recursive: true, force: true });
}

async function drag(shoot, button, path) {
  await page.mouse.move(...path[0]);
  await shoot();
  await page.mouse.down({ button });
  for (let i = 1; i < path.length; i++) {
    for (let step = 1; step <= 18; step++) {
      const at = [0, 1].map((k) => path[i - 1][k] + ((path[i][k] - path[i - 1][k]) * step) / 18);
      await page.mouse.move(...at);
      await shoot();
    }
  }
  await page.mouse.up({ button });
  for (let i = 0; i < 8; i++) await shoot();
}

await clip('left-drag', {}, (shoot) => drag(shoot, 'left', [[760, 560], [1010, 560], [520, 560], [640, 720], [760, 600]]));
await clip('right-drag', look(0, 13.43, 2.4), (shoot) => drag(shoot, 'right', [[700, 560], [1100, 560], [500, 500], [700, 800], [700, 420]]));
await clip('wheel-zoom', {}, async (shoot) => {
  await page.mouse.move(1225, 735);
  for (const delta of [-100, 100]) {
    for (let i = 0; i < 12; i++) {
      await page.mouse.wheel(0, delta);
      await page.waitForTimeout(40);
      await shoot();
      await shoot();
    }
    for (let i = 0; i < 6; i++) await shoot();
  }
});

ffmpeg('-i', join('docs', 'progress', '03', 'default.png'), '-i', join(out, 'default.png'), '-filter_complex', 'hstack', join(out, 'compare.jpg'));
console.log(errors.length ? errors.join('\n') : 'no console errors or warnings');
await app.close();
