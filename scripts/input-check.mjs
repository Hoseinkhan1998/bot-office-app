// Plays real mouse and wheel events in the built app and measures, with the live
// camera, how far the grabbed point ends up from the pointer.
// Usage: node scripts/input-check.mjs
import { _electron as electron } from '@playwright/test';

const app = await electron.launch({
  args: ['.', '--force-device-scale-factor=1'],
  env: { ...process.env, BOT_OFFICE_DEBUG: '1', BOT_OFFICE_DEMO: '1' },
});
const page = await app.firstWindow();
await page.waitForFunction(() => window.officeDebug, null, { timeout: 30000 });
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1536, 1024));
await page.waitForTimeout(2000);

const rad = (degrees) => (degrees * Math.PI) / 180;
const home = (v) => Math.abs(v.azimuth) < 0.002 && Math.abs(v.zoom - 1) < 0.002 && Math.abs(v.u) < 0.2;
const settle = () => page.waitForTimeout(700);
const view = () => page.evaluate(() => window.officeDebug.view());
const set = async (v) => {
  await page.evaluate((next) => window.officeDebug.setView(next), v);
  await page.waitForTimeout(250);
};
const pick = (x, y) => page.evaluate(([a, b]) => window.officeDebug.pick(a, b), [x, y]);
const screenOf = (point) => page.evaluate((p) => window.officeDebug.screenOf(p), point);

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${detail}`);
};

async function drag(from, by, { button = 'left', shift = false, steps = 10 } = {}) {
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.move(from[0], from[1]);
  await page.mouse.down({ button });
  await page.mouse.move(from[0] + by[0], from[1] + by[1], { steps });
  await page.mouse.up({ button });
  if (shift) await page.keyboard.up('Shift');
  await settle();
}

const angles = { front: {}, left: { azimuth: rad(-28), elevation: rad(26) }, right: { azimuth: rad(32), elevation: rad(13) } };

// right-drag, middle-drag and Shift-drag: the grabbed point follows the pointer
let worst = 0;
for (const [name, angle] of Object.entries(angles)) {
  for (const zoom of [1, 2.5, 5]) {
    for (const by of [[30, 0], [0, 22], [-26, -18]]) {
      await set({ ...angle, zoom });
      const from = [820, 560];
      const point = await pick(...from);
      await drag(from, by, { button: 'right' });
      const at = await screenOf(point);
      const error = Math.hypot(at[0] - from[0] - by[0], at[1] - from[1] - by[1]);
      worst = Math.max(worst, error);
      if (error >= 2) check(`right-drag ${name} x${zoom} by ${by}`, false, `off by ${error.toFixed(1)} px`);
    }
  }
}
check('right-drag keeps the grabbed point, 3 angles x 3 zooms x 3 directions', worst < 2, `worst ${worst.toFixed(2)} px`);

for (const [label, options] of [['middle-drag', { button: 'middle' }], ['Shift + left-drag', { shift: true }]]) {
  await set({ zoom: 3 });
  const from = [700, 500];
  const point = await pick(...from);
  await drag(from, [120, 80], options);
  const at = await screenOf(point);
  const after = await view();
  const error = Math.hypot(at[0] - 820, at[1] - 580);
  check(`${label} moves like right-drag`, error < 2 && after.azimuth === 0 && after.zoom === 3, `off by ${error.toFixed(2)} px`);
}

// wheel: the point under the pointer stays
worst = 0;
for (const angle of Object.values(angles)) {
  for (const zoom of [1, 2, 4]) {
    await set({ ...angle, zoom });
    const from = [980, 640];
    const point = await pick(...from);
    await page.mouse.move(...from);
    await page.mouse.wheel(0, -120);
    await page.mouse.wheel(0, -120);
    await settle();
    const at = await screenOf(point);
    worst = Math.max(worst, Math.hypot(at[0] - from[0], at[1] - from[1]));
  }
}
check('wheel keeps the point under the pointer', worst < 2, `worst ${worst.toFixed(2)} px`);

await set({});
await page.mouse.move(1229, 870);
const lost = await pick(1229, 870);
for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -108);
await settle();
const kept = await screenOf(lost);
check('wheel at (1229, 870), the point that used to be lost', Math.hypot(kept[0] - 1229, kept[1] - 870) < 2, `zoom ${(await view()).zoom.toFixed(2)}, at ${kept.map(Math.round)}`);

await set({});
await page.mouse.move(700, 500);
await page.keyboard.down('Control');
await page.mouse.wheel(0, -6);
await page.keyboard.up('Control');
await settle();
const scale = await page.evaluate(() => [window.visualViewport.scale, window.innerWidth, scrollY]);
check('pinch zooms the room, never the page', (await view()).zoom > 1.03 && scale[0] === 1 && scale[1] === 1536 && scale[2] === 0, `zoom ${(await view()).zoom.toFixed(3)}`);

// left-drag: directions
await set({});
const table = [0, 0.5, -6];
const before = await screenOf(table);
await drag([700, 500], [150, 0]);
const turned = await view();
check('left-drag right turns the room to the right', (await screenOf(table))[0] > before[0] + 20 && turned.azimuth < 0 && turned.zoom === 1);
await set({});
await drag([700, 500], [0, 80]);
check('left-drag down looks down from higher', (await view()).elevation > rad(17));

// short click and small movement do nothing
await set({ zoom: 2 });
const still = await view();
await page.mouse.click(600, 400);
await drag([600, 400], [2, 2]);
check('a short click does nothing', JSON.stringify(await view()) === JSON.stringify(still));

// double-click and Home
await set({ azimuth: rad(20), zoom: 3, u: 100 });
await page.mouse.dblclick(600, 400);
await page.waitForTimeout(1500);
check('double-click glides home', home(await view()), JSON.stringify(await view()));
await set({ zoom: 3 });
await page.keyboard.press('Home');
await page.waitForTimeout(1500);
check('Home glides home', (await view()).zoom === 1);
await set({ zoom: 3 });
await page.click('.views button');
await page.waitForTimeout(1500);
check('home button glides home', (await view()).zoom === 1);

// limits, then straight back
await set({});
await drag([300, 500], [900, 0], { steps: 40 });
const atLimit = (await view()).azimuth;
await drag([900, 500], [-20, 0], { steps: 4 });
check('turn stops at the limit and answers at once on the way back', atLimit >= -rad(38.001) && atLimit < -rad(36) && (await view()).azimuth > atLimit + 0.03);

// never stuck
const moves = async () => {
  const start = await view();
  await page.mouse.move(400, 300, { steps: 4 });
  await page.mouse.move(900, 700, { steps: 4 });
  await settle();
  return JSON.stringify(await view()) !== JSON.stringify(start);
};
await set({ zoom: 2 });
await page.mouse.move(700, 500);
await page.mouse.down({ button: 'right' });
await page.mouse.move(760, 500, { steps: 4 });
await page.evaluate(() => window.dispatchEvent(new Event('blur')));
await settle();
check('window blur ends a drag', !(await moves()));
await page.mouse.up({ button: 'right' });

await set({});
await page.mouse.move(700, 500);
await page.mouse.down();
await page.mouse.move(760, 500, { steps: 4 });
await page.mouse.down({ button: 'right' });
await page.mouse.up({ button: 'right' });
await settle();
const going = await view();
await page.mouse.move(820, 500, { steps: 4 });
await settle();
const after = await view();
check('a second button during a drag changes nothing', after.azimuth < going.azimuth && after.zoom === 1 && after.u === going.u, JSON.stringify([going, after]));
await page.mouse.up();
check('release ends the drag', !(await moves()));

await set({});
await page.mouse.move(700, 500);
await page.mouse.down();
await page.mouse.move(1700, 500, { steps: 6 });
await page.mouse.up();
await settle();
check('release outside the window ends the drag', !(await moves()));

const cursor = () => page.evaluate(() => getComputedStyle(document.querySelector('canvas')).cursor);
const open = await cursor();
await page.mouse.move(700, 500);
await page.mouse.down();
await page.mouse.move(760, 520, { steps: 3 });
const closed = await cursor();
await page.mouse.up();
check('open and closed hand', open === 'grab' && closed === 'grabbing' && (await cursor()) === 'grab');

// other window size and display scaling: same geometry
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1100, 800));
await page.waitForTimeout(800);
await set({ zoom: 2.5 });
const small = await pick(500, 400);
await drag([500, 400], [70, 40], { button: 'right' });
const moved = await screenOf(small);
check('right-drag in a smaller window', Math.hypot(moved[0] - 570, moved[1] - 440) < 2);

console.log(failed ? `${failed} checks failed` : 'all input checks passed');
await app.close();
if (failed) process.exitCode = 1;
