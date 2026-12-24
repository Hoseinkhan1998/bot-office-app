// Clips of everything the robots do, for review. The world is paused and stepped by
// hand, so every clip plays at true speed however long a frame takes to capture.
// Usage: node scripts/clips.mjs [outDir] [name...]
import { _electron as electron } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const out = process.argv[2] ?? join('docs', 'progress', '04');
const only = process.argv.slice(3);
mkdirSync(out, { recursive: true });

const FPS = 12;
const rad = (degrees) => (degrees * Math.PI) / 180;
/** Looks at a point of the 1536x1024 default picture, `zoom` times closer. */
const at = (x, y, zoom) => ({ zoom, u: x - 768, v: y - 512 });

const app = await electron.launch({
  args: ['.', '--force-device-scale-factor=1'],
  env: { ...process.env, BOT_OFFICE_DEBUG: '1', BOT_OFFICE_DEMO: '1' },
});
const errors = [];
const page = await app.firstWindow();
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1536, 1024));

async function open() {
  await page.reload();
  await page.waitForFunction(() => window.officeDebug, null, { timeout: 30000 });
  await page.waitForTimeout(2000);
  // a still office with nobody busy, moved on only by us
  await page.evaluate(() => {
    const { source, runtime } = window.officeDebug.office;
    runtime.paused = true;
    source.setEnabled(false);
  });
}

const run = (seconds) =>
  page.evaluate((s) => {
    for (let t = 0; t < s; t += 1 / 30) window.officeDebug.office.runtime.advance(1 / 30);
  }, seconds);
const act = (id, activity) => page.evaluate(([i, a]) => window.officeDebug.office.source.setActivity(i, a), [id, activity]);
const ask = (id, scene) => page.evaluate(([i, s]) => window.officeDebug.office.world.request(i, s), [id, scene]);
const view = (v) => page.evaluate((next) => window.officeDebug.setView(next), v);
async function clip(name, seconds, between) {
  const frames = mkdtempSync(join(tmpdir(), 'office-clip-'));
  const count = Math.round(seconds * FPS);
  for (let i = 0; i < count; i++) {
    await between?.(i / FPS, i);
    await run(1 / FPS - 0.001);
    await page.screenshot({ path: join(frames, `${String(i).padStart(4, '0')}.jpg`), quality: 88 });
  }
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', String(FPS), '-i', join(frames, '%04d.jpg'), '-vf', 'scale=960:640',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '26', join(out, `${name}.mp4`)]);
  rmSync(frames, { recursive: true, force: true });
  console.log(name);
}

/** Runs on until something is true of the world. */
const until = async (test, limit = 90) => {
  for (let t = 0; t < limit; t += 0.25) {
    if (await page.evaluate(test)) return;
    await run(0.25);
  }
  throw new Error(`never: ${test}`);
};

const BLUE = at(215, 505, 3.3);
/** The near right desk, whose face, hands and screen can all be seen. */
const RED = at(1315, 690, 2.2);
const LOUNGE = at(770, 500, 1.9);

const CLIPS = {
  ...Object.fromEntries(
    ['coding', 'researching', 'designing', 'data', 'writing', 'reviewing'].map((activity) => [
      activity,
      async (name) => {
        // coding, researching and data from behind, where the screen fills the view
        const robot = ['designing', 'writing', 'reviewing'].includes(activity) ? 'red' : 'blue';
        await view(robot === 'red' ? RED : BLUE);
        await act(robot, activity);
        await run(4);
        await clip(name, 9);
      },
    ]),
  ),
  states: async (name) => {
    await view(RED);
    await run(2);
    const list = ['thinking', 'waiting', 'done', 'error', 'idle'];
    await clip(name, 15, async (t, i) => {
      if (i % (3 * FPS) === 0) await act('red', list[i / (3 * FPS)]);
    });
  },
  'pm-work': async (name) => {
    await view(at(910, 285, 5));
    await act('pm', 'writing');
    await run(1);
    await clip(name, 21);
  },
  coffee: async (name) => {
    await view(at(500, 390, 1.75));
    await run(0.5);
    await ask('pink', 'coffee');
    await clip(name, 34);
  },
  sofa: async (name) => {
    await view(LOUNGE);
    await ask('orange', 'sofa');
    await clip(name, 24);
  },
  phone: async (name) => {
    await view(RED);
    await ask('red', 'phone');
    await clip(name, 12);
  },
  together: async (name) => {
    await view(LOUNGE);
    await ask('blue', 'together');
    await run(3);
    await clip(name, 22);
  },
  'desk-play': async (name) => {
    await view(at(330, 640, 1.9));
    await ask('green', 'stretch');
    await ask('blue', 'spin');
    await clip(name, 10);
  },
  doze: async (name) => {
    await view(RED);
    await ask('red', 'doze');
    await clip(name, 9);
  },
  'called-to-work': async (name) => {
    await view(at(560, 500, 1.55));
    await ask('blue', 'sofa');
    await until(() => window.officeDebug.office.world.actors.get('blue').where === 'seat');
    await run(1);
    await clip(name, 9, async (t, i) => {
      if (i === FPS) await act('blue', 'coding');
    });
  },
  departure: async (name) => {
    await view(at(800, 470, 1.15));
    await run(1);
    await page.evaluate(() => window.officeDebug.office.source.remove('orange'));
    await clip(name, 24);
  },
  arrival: async (name) => {
    await view(at(800, 470, 1.15));
    await page.evaluate(() => window.officeDebug.office.source.remove('orange'));
    await until(() => !window.officeDebug.office.world.actors.has('orange'));
    await run(3);
    await page.evaluate(() => window.officeDebug.office.source.add('designer'));
    await clip(name, 24);
  },
  sweep: async (name) => {
    await page.evaluate(() => window.officeDebug.office.source.setEnabled(true));
    for (const [id, job] of [['blue', 'coding'], ['green', 'data'], ['red', 'reviewing'], ['pm', 'writing']]) await act(id, job);
    for (const [id, scene] of [['orange', 'coffee'], ['pink', 'sofa'], ['purple', 'sofa']]) {
      await act(id, 'idle');
      await ask(id, scene);
    }
    await run(3);
    await clip(name, 14, async (t) => {
      const p = Math.min(1, t / 13);
      await view({ azimuth: rad(-38 + 76 * p * p * (3 - 2 * p)) });
    });
  },
};

for (const [name, record] of Object.entries(CLIPS)) {
  if (only.length && !only.includes(name)) continue;
  await open();
  await record(name);
}
console.log(errors.length ? errors.join('\n') : 'no errors');
await app.close();
