// Close clips of robots sitting down, getting up and passing each other, for review. The office is stepped by hand, so
// every clip plays at its true speed. Usage: npm run build, then node scripts/motion-clips.mjs [folder] [name...];
// with SHEET=1 also sheets with every frame of each in out/motion-frames.
import { _electron as electron } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const out = process.argv[2] ?? join('docs', 'progress', '13b');
const only = process.argv.slice(3);
mkdirSync(out, { recursive: true });
const FPS = 24;

const app = await electron.launch({ args: ['.', '--force-device-scale-factor=1'], env: { ...process.env, BOT_OFFICE_DEBUG: '1', BOT_OFFICE_DEMO: '1' } });
const page = await app.firstWindow();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(960, 640));

const step = (seconds) => page.evaluate((s) => { const n = Math.max(1, Math.round(s * 30)); for (let i = 0; i < n; i++) window.officeDebug.office.runtime.advance(s / n); }, seconds);
const ask = (id, scene) => page.evaluate(([i, s]) => window.officeDebug.office.world.request(i, s), [id, scene]);
const act = (id, activity) => page.evaluate(([i, a]) => window.officeDebug.office.source.setActivity(i, a), [id, activity]);
const look = (from, to, degrees) => page.evaluate((a) => window.officeDebug.lookFrom(...a), [from, to, degrees]);
const robot = (id) => page.evaluate((i) => { const a = window.officeDebug.office.world.actors.get(i); return a && { where: a.where, sit: a.sit, x: a.x, z: a.z, yaw: a.yaw, desk: a.desk, seat: a.seat, scene: a.scene, gesture: a.gesture }; }, id);
/** Only these places are free, so nobody chooses another. */
const only_ = (...places) => page.evaluate((free) => { for (const id of ['sofa-left', 'sofa-right', 'armchair-left', 'armchair-right', 'drink-near', 'drink-far']) if (!free.includes(id)) window.officeDebug.office.world.reserved.set(id, 'nobody'); }, places);
const drawn = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
/** Every moment is drawn, or the feet would be left behind where they were last seen. */
const until = async (test, limit = 60) => { for (let t = 0; t < limit; t += 0.05) { if (await test()) return; await step(0.05); await drawn(); } throw new Error('never came'); };

let frame = 0;
let frames = '';
const begin = (name) => { frames = resolve('out/motion-frames', name); rmSync(frames, { recursive: true, force: true }); mkdirSync(frames, { recursive: true }); frame = 0; };
async function film(seconds, stop) {
  for (let i = 0; i < Math.round(seconds * FPS); i++) {
    await step(1 / FPS);
    await drawn();
    await page.screenshot({ path: join(frames, `${String(frame++).padStart(4, '0')}.jpg`), quality: 90 });
    if (await stop?.()) break;
  }
}
function end(name) {
  const ffmpeg = (...args) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', String(FPS), '-i', join(frames, '%04d.jpg'), ...args]);
  ffmpeg('-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '24', join(out, `${name}.mp4`));
  if (process.env.SHEET) ffmpeg('-vf', "select='not(mod(n,3))',crop=760:640,scale=320:-1,tile=6x4", '-fps_mode', 'vfr', resolve('out/motion-frames', `${name}-%d.png`));
  console.log(name, frame);
}

/** A point seen from this side of someone who faces `yaw`. */
const beside = (x, z, yaw, turn, far, height) => [x + Math.sin(yaw + turn) * far, height, z + Math.cos(yaw + turn) * far];

/** Out of the desk's chair and, a moment later, back into it. */
const desk = (id, side) => async (name) => {
  const { desk: d } = await robot(id);
  const at = d.rolled;
  await look(beside(at[0], at[1], d.yaw + d.turn, side, 2.6, 1.5), [at[0], 0.7, at[1]], 40);
  await only_('sofa-left', 'drink-near');
  await ask(id, 'coffee');
  begin(name);
  await until(async () => (await robot(id)).where !== 'desk' || (await robot(id)).gesture === 'hold');
  await film(5, async () => { const a = await robot(id); return a.where === 'floor' && Math.hypot(a.x - at[0], a.z - at[1]) > 1.5; });
  await act(id, 'coding');
  await until(async () => { const a = await robot(id); return a.where === 'floor' && a.scene === 'coffee' && Math.hypot(a.x - at[0], a.z - at[1]) < 1.5; });
  await film(6, async () => (await robot(id)).gesture === 'work');
  await film(0.5);
  end(name);
};
const SIT = { 'sofa-left': 'pink', 'sofa-right': 'orange', 'armchair-left': 'purple', 'armchair-right': 'blue' };
const seat = (place, turn, far = 2.4) => async (name) => {
  const id = SIT[place];
  await only_(place);
  await ask(id, 'sofa');
  await until(async () => (await robot(id)).where === 'seat');
  const { seat: s } = await robot(id);
  await act(id, 'coding');
  await until(async () => (await robot(id)).where === 'desk');
  await look(beside(s.at[0], s.at[1], s.yaw, turn, far, 1.2), [s.at[0], 0.6, s.at[1]], 38);
  await act(id, 'idle');
  await ask(id, 'sofa');
  begin(name);
  // near its front: the way there may pass behind the back
  const front = beside(s.at[0], s.at[1], s.yaw, 0, 0.7, 0);
  await until(async () => { const a = await robot(id); return a.where === 'floor' && Math.hypot(a.x - front[0], a.z - front[2]) < 1; });
  await film(9, async () => (await robot(id)).where === 'seat');
  if ((await robot(id)).where !== 'seat') throw new Error('never sat');
  await film(2);
  await act(id, 'coding');
  await film(4, async () => { const a = await robot(id); return a.where === 'floor' && Math.hypot(a.x - s.at[0], a.z - s.at[1]) > 1.4; });
  end(name);
};

const CLIPS = {
  ...Object.fromEntries(['green', 'blue', 'pink', 'purple', 'orange', 'red', 'pm'].map((id) => [`desk-${id}`, desk(id, id === 'pm' ? 0.5 : ['purple', 'orange', 'red'].includes(id) ? 0.9 : -0.9)])),
  ...Object.fromEntries(Object.keys(SIT).flatMap((id) => [[`${id}-front`, seat(id, 0.15)], [`${id}-side`, seat(id, { 'sofa-left': 0.9, 'sofa-right': -0.9 }[id] ?? 1.35, 2.2)]])),
  narrow: async (name) => {
    await look([-2.2, 3.0, -4.2], [-0.4, 0.5, -7.6], 42);
    await only_('armchair-left', 'sofa-left');
    await ask('red', 'sofa');
    await until(async () => (await robot('red')).where === 'seat');
    await ask('green', 'coffee');
    await step(2);
    await act('red', 'coding');
    begin(name);
    await film(11);
    end(name);
  },
  six: async (name) => {
    await look(null);
    for (const [id, scene] of [['pink', 'coffee'], ['blue', 'together'], ['orange', 'sofa'], ['red', 'coffee'], ['green', 'sofa'], ['purple', 'sofa']]) await ask(id, scene);
    begin(name);
    await film(24);
    end(name);
  },
  leaving: async (name) => {
    const { desk: d } = await robot('orange');
    await look(beside(d.rolled[0], d.rolled[1], d.yaw + d.turn, 0.9, 2.8, 1.6), [d.rolled[0], 0.75, d.rolled[1]], 42);
    await page.evaluate(() => window.officeDebug.office.source.remove('orange'));
    begin(name);
    await film(8.5);
    end(name);
  },
  arriving: async (name) => {
    await page.evaluate(() => window.officeDebug.office.source.remove('purple'));
    await until(async () => !(await robot('purple')));
    const id = await page.evaluate(() => window.officeDebug.office.source.add('developer').id);
    await until(async () => (await robot(id))?.where === 'floor');
    const { desk: d } = await robot(id);
    await until(async () => { const a = await robot(id); return Math.hypot(a.x - d.rolled[0], a.z - d.rolled[1]) < 1.7; });
    await look(beside(d.rolled[0], d.rolled[1], d.yaw + d.turn, 0.9, 2.8, 1.6), [d.rolled[0], 0.75, d.rolled[1]], 42);
    begin(name);
    await film(6.5);
    end(name);
  },
  coffee: async (name) => {
    await only_('drink-near');
    await ask('pink', 'coffee');
    await until(async () => { const a = await robot('pink'); return a.where === 'floor' && a.z < -12.2; });
    await look([-0.6, 1.8, -11.6], [-2.0, 1.0, -13.4], 36);
    begin(name);
    await film(14);
    end(name);
  },
};

for (const [name, play] of Object.entries(CLIPS)) {
  if (only.length && !only.includes(name)) continue;
  await page.reload();
  await page.waitForFunction(() => window.officeDebug, null, { timeout: 30000 });
  await page.waitForTimeout(2500);
  // the labels keep to the user's camera
  if (name !== 'six') await page.addStyleTag({ content: 'body * { visibility: hidden !important } canvas { visibility: visible !important }' });
  await page.evaluate(() => { const { source, runtime, world } = window.officeDebug.office; runtime.paused = true; source.setEnabled(false); world.calm = true; });
  await step(1);
  await play(name).catch((e) => console.log(name, 'FAILED', e.message));
}
console.log(errors.length ? errors.join('\n') : 'no errors');
await app.close();
