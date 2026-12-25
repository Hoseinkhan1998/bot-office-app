// Measures frame rate at 1920x1080 (uncapped from several camera angles, then with vsync) and at
// the native full screen size, and the graphics memory used by the app's GPU process.
import { _electron as electron } from '@playwright/test';
import { execFileSync } from 'node:child_process';

function gpuMemory(pid) {
  const script = `$ErrorActionPreference='SilentlyContinue'; foreach ($kind in 'Dedicated Usage','Shared Usage') { $sum = 0; (Get-Counter "\\GPU Process Memory(pid_${pid}_*)\\$kind").CounterSamples | ForEach-Object { $sum += $_.CookedValue }; [math]::Round($sum / 1MB) }`;
  const [dedicatedMB, sharedMB] = execFileSync('powershell', ['-NoProfile', '-Command', script]).toString().trim().split(/\s+/).map(Number);
  return { dedicatedMB, sharedMB };
}

const rad = (degrees) => (degrees * Math.PI) / 180;
const look = (azimuth, elevation, zoom = 1) => ({ azimuth: rad(azimuth), elevation: rad(elevation), zoom });
// the default view and the ends of the allowed range
const VIEWS = {
  default: {},
  'left low': look(-38, 11),
  'left high': look(-38, 31),
  'right low': look(38, 11),
  'right high': look(38, 31),
  'high': look(0, 31),
  'zoom 3': look(0, 13.43, 3),
};

// Usage: node scripts/perf.mjs [time, as 2026-12-25T21:30] [light|dark]
const [time = '2026-12-25T11:00', theme = 'light'] = process.argv.slice(2);

async function measure(label, extra, fullScreen = false, view = {}, seconds = 10) {
  const app = await electron.launch({
    colorScheme: null,
    // Full screen keeps the system scale; the fixed size is measured in real pixels.
    args: ['.', ...(fullScreen ? [] : ['--force-device-scale-factor=1']), ...extra],
    env: { ...process.env, BOT_OFFICE_DEBUG: '1', BOT_OFFICE_DEMO: '1', BOT_OFFICE_TIME: time, BOT_OFFICE_THEME: theme },
  });
  try {
    const page = await app.firstWindow();
    // the office loads at an ordinary pace even when the frame limit is off; see steady()
    await page.addInitScript(() => {
      const next = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (draw) => (window.unlimited ? next(draw) : setTimeout(() => next(draw), 12));
    });
    await page.reload();
    const display = await app.evaluate(({ BrowserWindow, screen }, full) => {
      const window = BrowserWindow.getAllWindows()[0];
      if (full) window.setFullScreen(true);
      else window.setContentSize(1920, 1080);
      window.focus();
      const primary = screen.getPrimaryDisplay();
      return { hz: primary.displayFrequency, size: primary.size, scale: primary.scaleFactor };
    }, fullScreen);
    await page.waitForFunction(() => window.officeDebug, null, { timeout: 30000 });
    await page.evaluate((v) => window.officeDebug.setView(v), view);
    await page.evaluate(() => { window.unlimited = true; window.officeDebug.everyFrame(true); });
    // the heaviest the office gets: everyone either working at a live screen or walking about
    await page.waitForTimeout(1000);
    await page.evaluate(() => {
      const { source, world } = window.officeDebug.office;
      source.setEnabled(false);
      for (const [id, job] of [['green', 'data'], ['blue', 'coding'], ['pink', 'designing'], ['pm', 'writing']]) source.setActivity(id, job);
      for (const [id, scene] of [['orange', 'coffee'], ['purple', 'sofa'], ['red', 'together']]) world.request(id, scene);
    });
    await page.waitForTimeout(2500);
    const result = await page.evaluate(
      (duration) =>
        new Promise((resolve) => {
          const times = [];
          const tick = (now) => {
            times.push(now);
            if (now - times[0] < duration) return requestAnimationFrame(tick);
            const deltas = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
            resolve({
              fps: (1000 * deltas.length) / (times.at(-1) - times[0]),
              p99ms: deltas[Math.floor(deltas.length * 0.99)],
              canvas: [document.querySelector('canvas').width, document.querySelector('canvas').height],
              renderer: window.officeDebug.renderer(),
            });
          };
          requestAnimationFrame(tick);
        }),
      seconds * 1000,
    );
    const pid = await app.evaluate(({ app }) => app.getAppMetrics().find((m) => m.type === 'GPU').pid);
    const scene = await page.evaluate(() => window.officeDebug.stats());
    console.log(label, JSON.stringify({ ...result, ...scene, gpuMemory: gpuMemory(pid), display }));
  } finally {
    await app.close();
  }
}

// With the frame limit off from the start, the GPU process sometimes ended (exit code 34) while the office loaded.
// The page then starts again and the numbers are worthless, so such a run is repeated.
async function steady(...args) {
  for (let i = 1; ; i++) {
    try { return await measure(...args); } catch (error) {
      if (i === 3) throw error;
      console.log(args[0], `run ${i} was disturbed, once more: ${error.message.split('\n')[0]}`);
    }
  }
}

const UNCAPPED = ['--disable-gpu-vsync', '--disable-frame-rate-limit'];
for (const [name, view] of Object.entries(VIEWS)) await steady(`uncapped ${name.padEnd(10)}`, UNCAPPED, false, view, 6);
await steady('1920x1080 vsync  ', []);
await steady('full screen vsync', [], true);
