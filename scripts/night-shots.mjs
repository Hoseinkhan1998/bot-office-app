// The office in its four lights and at dusk, from the overview, the lounge and a desk, and the blinds as single frames.
// Usage: node scripts/night-shots.mjs [folder] [only these states, with commas]
import { _electron as electron } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const out = process.argv[2] ?? 'out/night';
const only = process.argv[3]?.split(',');
mkdirSync(out, { recursive: true });
const rad = (degrees) => (degrees * Math.PI) / 180;
const look = (azimuth, elevation, zoom = 1, u = 0, v = 0) => ({ azimuth: rad(azimuth), elevation: rad(elevation), zoom, u, v });
const VIEWS = { over: look(0, 13.43), lounge: look(0, 16, 2.6, 0, 60), desk: look(0, 13.43, 3, -420, 200), windows: look(30, 11) };

// Playwright pretends a light system unless told not to
const app = await electron.launch({ colorScheme: null, args: ['.', '--force-device-scale-factor=1'], env: { ...process.env, TZ: 'Asia/Tehran', BOT_OFFICE_DEBUG: '1', BOT_OFFICE_DEMO: '1', BOT_OFFICE_DATA: resolve('out/night-data'), BOT_OFFICE_TIME: '2026-12-25T11:00', BOT_OFFICE_THEME: 'light' } });
const page = await app.firstWindow();
const problems = [];
page.on('console', (message) => { if (['error', 'warning'].includes(message.type())) problems.push(message.text()); });
page.on('pageerror', (error) => problems.push(String(error)));
try {
  await page.reload();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1536, 1024));
  await page.waitForFunction(() => window.officeDebug, null, { timeout: 30000 });
  const theme = (name) => app.evaluate(({ nativeTheme }, value) => { nativeTheme.themeSource = value; }, name);
  const time = (value) => page.evaluate((at) => window.officeDebug.setTime(at), value);
  const view = (value) => page.evaluate((v) => window.officeDebug.setView(v), value);
  await page.evaluate(() => {
    const { source } = window.officeDebug.office;
    source.setEnabled(false);
    for (const [id, job] of [['green', 'data'], ['blue', 'coding'], ['pink', 'designing'], ['orange', 'researching'], ['purple', 'writing']]) source.setActivity(id, job);
  });
  await page.waitForTimeout(3000);
  const STATES = { 'day-light': ['light', '2026-12-25T11:00'], 'day-dark': ['dark', '2026-12-25T11:00'], 'night-light': ['light', '2026-12-25T21:30'], 'night-dark': ['dark', '2026-12-25T21:30'], dusk: ['light', '2026-12-25T17:01'], 'dusk-late': ['light', '2026-12-25T17:08'] };
  for (const [name, [colours, at]] of Object.entries(STATES)) {
    if (only && !only.includes(name)) continue;
    await theme(colours);
    await time(at);
    await page.waitForTimeout(2600);
    for (const [where, value] of Object.entries(VIEWS)) {
      await view(value);
      await page.waitForTimeout(700);
      await page.screenshot({ path: join(out, `${name}-${where}.jpg`), quality: 90 });
    }
  }
  if (!only || only.includes('blinds')) {
    await view(VIEWS.windows);
    await theme('light');
    await time('2026-12-25T11:00');
    await page.waitForTimeout(2600);
    await theme('dark');
    const began = Date.now();
    for (let i = 0; Date.now() - began < 2600; i++) await page.screenshot({ path: join(out, `blinds-${i}.jpg`), quality: 85 });
  }
  const touched = await page.evaluate(() => window.officeDebug.inBlinds());
  console.log('in the way of the blinds:', Object.keys(touched).length ? JSON.stringify(touched) : 'nothing');
  console.log(problems.length ? problems.join('\n') : 'no errors or warnings');
} finally { await app.close(); }
