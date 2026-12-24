// Clips of what flies between people, for review. The office is stepped by hand, so every clip plays at its true speed.
// Usage: npm run build, then node scripts/flight-clips.mjs [folder] [name...]; with SHEET=1 also a sheet of frames of each.
import { _electron as electron } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const out = process.argv[2] ?? join('docs', 'progress', '13a');
const only = process.argv.slice(3);
mkdirSync(out, { recursive: true });
const FPS = 24;

const app = await electron.launch({ args: ['.', '--force-device-scale-factor=1'], env: { ...process.env, BOT_OFFICE_DEBUG: '1', BOT_OFFICE_DEMO: '1' } });
const page = await app.firstWindow();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));
await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setContentSize(...size), process.env.SIZE?.split('x').map(Number) ?? [1536, 1024]);

const step = (seconds) => page.evaluate((s) => { const n = Math.max(1, Math.round(s * 30)); for (let i = 0; i < n; i++) window.officeDebug.office.runtime.advance(s / n); }, seconds);
const send = (...list) => page.evaluate((all) => { for (const [kind, from, to] of all) window.officeDebug.office.flights.send({ kind, from, to }); }, list);
const act = (id, activity) => page.evaluate(([i, a]) => window.officeDebug.office.source.setActivity(i, a), [id, activity]);
const view = (id) => page.evaluate((next) => window.officeDebug.setView(next), id);
const at = (x, y, zoom) => ({ zoom, u: x - 768, v: y - 512 });
const HOME = {};

async function clip(name, seconds, between) {
  const frames = resolve('out/flight-frames', name);
  rmSync(frames, { recursive: true, force: true });
  mkdirSync(frames, { recursive: true });
  for (let i = 0; i < Math.round(seconds * FPS); i++) {
    await between?.(i);
    await step(1 / FPS);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    await page.screenshot({ path: join(frames, `${String(i).padStart(4, '0')}.jpg`), quality: 90 });
  }
  const ffmpeg = (...args) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', String(FPS), '-i', join(frames, '%04d.jpg'), ...args]);
  ffmpeg('-vf', process.env.SIZE ? 'crop=trunc(iw/2)*2:trunc(ih/2)*2' : 'scale=960:640', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '24', join(out, `${name}.mp4`));
  if (process.env.SHEET) ffmpeg('-vf', "select='not(mod(n,3))',scale=640:-1,tile=4x5", '-frames:v', '1', resolve('out/flight-frames', `${name}.png`));
  console.log(name);
}

const busy = async () => { for (const [id, job] of [['blue', 'coding'], ['green', 'data'], ['red', 'reviewing'], ['pm', 'writing'], ['orange', 'researching'], ['pink', 'designing']]) await act(id, job); await step(0.5); };
const LEFT = at(560, 420, 1.7);
const CLIPS = {
  task: async (name) => { await view(HOME); await send(['task', 'pm', 'blue']); await clip(name, 2.2); },
  report: async (name) => { await view(HOME); await send(['report', 'orange', 'pm']); await clip(name, 2.2); },
  return: async (name) => { await view(HOME); await send(['return', 'pm', 'pink']); await clip(name, 2.2); },
  failed: async (name) => { await view(HOME); await send(['failed', 'green', 'pm']); await clip(name, 2.2); },
  'task-close': async (name) => { await view(LEFT); await send(['task', 'pm', 'blue']); await clip(name, 2.2); },
  'report-close': async (name) => { await view(at(1080, 340, 1.8)); await send(['report', 'orange', 'pm']); await clip(name, 2.2); },
  'return-close': async (name) => { await view(LEFT); await send(['return', 'pm', 'pink']); await clip(name, 2.2); },
  'failed-close': async (name) => { await view(at(700, 420, 1.6)); await send(['failed', 'green', 'pm']); await clip(name, 2.2); },
  'message-close': async (name) => { await view(at(1080, 290, 2.2)); await send(['message', 'ceo', 'pm']); await clip(name, 2.2); },
  'answer-close': async (name) => { await view(at(1080, 290, 2.2)); await send(['answer', 'pm', 'ceo']); await clip(name, 2.2); },
  ceo: async (name) => { await view(HOME); await send(['message', 'ceo', 'pm']); await clip(name, 4.2, async (i) => { if (i === FPS * 2) await send(['answer', 'pm', 'ceo']); }); },
  three: async (name) => { await view(HOME); await send(['task', 'pm', 'green'], ['task', 'pm', 'purple'], ['task', 'pm', 'pink']); await clip(name, 3.4); },
  coffee: async (name) => {
    await act('blue', 'idle');
    await page.evaluate(() => window.officeDebug.office.world.request('blue', 'coffee'));
    for (let i = 0; i < 80 && !(await page.evaluate(() => window.officeDebug.office.world.actors.get('blue').where === 'floor' && window.officeDebug.office.world.pouring)); i++) await step(0.5);
    await view(HOME); await send(['task', 'pm', 'blue']); await clip(name, 2.4);
  },
  still: async (name) => { await page.evaluate(() => { window.officeDebug.office.world.reduced = true; }); await view(HOME); await send(['task', 'pm', 'blue']); await clip(name, 1.8); },
};

for (const [name, play] of Object.entries(CLIPS)) {
  if (only.length && !only.includes(name)) continue;
  await page.reload();
  await page.waitForFunction(() => window.officeDebug, null, { timeout: 30000 });
  await page.waitForTimeout(2500);
  await page.evaluate(() => { const { source, runtime } = window.officeDebug.office; runtime.paused = true; source.setEnabled(false); });
  await busy();
  await play(name);
}
console.log(errors.length ? errors.join('\n') : 'no errors');
await app.close();
