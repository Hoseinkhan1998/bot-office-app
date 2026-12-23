// Measures frame rate at 1920x1080 and at the native full screen size, with vsync and uncapped.
import { _electron as electron } from '@playwright/test';

async function measure(label, extra, fullScreen = false) {
  const app = await electron.launch({
    // Full screen keeps the system scale; the fixed size is measured in real pixels.
    args: ['.', ...(fullScreen ? [] : ['--force-device-scale-factor=1']), ...extra],
    env: { ...process.env, BOT_OFFICE_DEBUG: '1' },
  });
  const page = await app.firstWindow();
  const display = await app.evaluate(({ BrowserWindow, screen }, full) => {
    const window = BrowserWindow.getAllWindows()[0];
    if (full) window.setFullScreen(true);
    else window.setContentSize(1920, 1080);
    window.focus();
    const primary = screen.getPrimaryDisplay();
    return { hz: primary.displayFrequency, size: primary.size, scale: primary.scaleFactor };
  }, fullScreen);
  await page.waitForFunction(() => window.officeDebug, null, { timeout: 30000 });
  await page.waitForTimeout(3000);
  const result = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const times = [];
        const tick = (now) => {
          times.push(now);
          if (now - times[0] < 10000) return requestAnimationFrame(tick);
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
  );
  console.log(label, JSON.stringify({ ...result, display }));
  await app.close();
}

const UNCAPPED = ['--disable-gpu-vsync', '--disable-frame-rate-limit'];
await measure('1920x1080 vsync     ', []);
await measure('1920x1080 uncapped  ', UNCAPPED);
await measure('full screen vsync   ', [], true);
