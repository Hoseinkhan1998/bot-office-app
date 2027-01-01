// The covered fields and the pointer on every screen of this computer, and across two of them: screens differ in their scale
// and may begin above or left of the main one. Only our own small window is used. Usage: node scripts/desktop-screens.mjs [folder]
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { act, AT, build, look, probe, run, team } from './desktop-check.mjs';
import { start } from './shell.mjs';

const out = resolve(process.argv[2] ?? 'out/desktop-screens');
mkdirSync(out, { recursive: true });
build();
let bad = 0;
const check = (what, fine, seen = '') => { if (!fine) bad++; console.log(fine ? 'ok  ' : 'BAD ', what, fine ? '' : JSON.stringify(seen)); };
const tool = (...args) => JSON.parse(execFileSync(resolve('out/desktop/agent-desktop.exe'), args, { encoding: 'utf8', maxBuffer: 80_000_000, windowsHide: true, env: { ...process.env, AGENT_DESKTOP_HOME: join(process.env.LOCALAPPDATA, 'Temp', `bo-check-${process.pid}`) } })).data;
const { app, page } = await start({ data: 'out/desktop-screens-data', size: [1100, 700], scale: null, env: { BOT_OFFICE_ONLY_PROGRAM: 'OfficeProbe.exe' } });
let small;
try {
  await team(page);
  // what an employee gets to see, kept here only for our own window
  await app.evaluate(({ nativeImage }) => { const real = nativeImage.createFromBitmap; nativeImage.createFromBitmap = (...all) => { const image = real.apply(nativeImage, all); globalThis.taken = image; return image; }; });
  const displays = await app.evaluate(({ screen }) => screen.getAllDisplays().map((one) => ({ ...screen.dipToScreenRect(null, one.bounds), scale: one.scaleFactor })));
  console.log('screens', JSON.stringify(displays));
  const places = displays.map((one, i) => [`screen ${i}`, [one.x + 200, one.y + 200]]);
  const right = displays.find((one) => displays.some((it) => it.x + it.width === one.x));
  // half of it here and half of it there, and once with the larger part on each side
  if (right) { const top = Math.max(...displays.map((one) => one.y)) + 300; places.push(['across, more on the left', [right.x - 420, top]], ['across, more on the right', [right.x - 130, top]]); }
  for (const [name, at] of places) {
    small = await probe(60, { at, front: true });
    const all = (items) => items.flatMap((one) => [one, ...all(one.children ?? [])]);
    const win = all([tool('snapshot', '--window-id', small.id, '--include-bounds', '--max-depth', '40')].flat().flatMap((one) => one.tree ?? one)), boxOf = (test) => win.find(test)?.bounds;
    const save = boxOf((one) => one.name === 'Save'), secret = boxOf((one) => (one.states ?? []).includes('secure')), frame = tool('list-windows');
    const { bounds } = (Array.isArray(frame) ? frame : frame.windows).find((one) => one.id === small.id);
    let tip = null, glass = null;
    const { said } = await run(page, [look(small.id, { picture: true }), act('press', AT.save), ['wait', 1200]], undefined, async () => {
      const now = await app.evaluate(async ({ BrowserWindow, screen }) => {
        const one = BrowserWindow.getAllWindows().find((it) => it.webContents.getURL().startsWith('data:'));
        if (!one) return null;
        const spot = await one.webContents.executeJavaScript('mouse.where()').catch(() => null), box = one.getBounds(), real = screen.dipToScreenRect(one, box), ratio = await one.webContents.executeJavaScript('devicePixelRatio');
        return { id: `w-${one.getNativeWindowHandle().readUInt32LE(0)}`, spot, box, real, ratio, picture: (await one.webContents.capturePage()).toPNG().toString('base64') };
      });
      if (!now?.spot) return;
      // where Windows says it is, not where Electron thinks
      const list = tool('list-windows'), there = (Array.isArray(list) ? list : list.windows).find((one) => one.id === now.id);
      if (there) { tip = { ...now, real: there.bounds }; glass = now.picture; }
    });
    const file = name.replace(/\W+/g, '-'), taken = await app.evaluate(() => globalThis.taken.toPNG().toString('base64'));
    writeFileSync(join(out, `${file}-covered.png`), Buffer.from(taken, 'base64'));
    if (glass) writeFileSync(join(out, `${file}-glass.png`), Buffer.from(glass, 'base64'));
    check(`${name}: both steps were done`, said.every((one) => one.startsWith('ok')), said.map((one) => one.slice(0, 200)));
    const seen = tip && { x: tip.real.x + tip.spot.x * tip.real.width / tip.box.width, y: tip.real.y + tip.spot.y * tip.real.height / tip.box.height }, want = { x: save.x + save.width / 2, y: save.y + save.height / 2 };
    check(`${name}: the tip is in the middle of the button`, seen && Math.abs(seen.x - want.x) <= 2 && Math.abs(seen.y - want.y) <= 2, { seen, want, bounds, save, tip: { ...tip, picture: undefined } });
    const grey = await app.evaluate((_electron, [box, around]) => {
      const { taken } = globalThis, { width, height } = taken.getSize(), dots = taken.toBitmap(), side = (around.width - width) / 2, at = (x, y) => { const i = (Math.round(y - around.y) * width + Math.round(x - around.x - side)) * 4; return dots[i] === 0x55 && dots[i + 1] === 0x55 && dots[i + 2] === 0x55; };
      const inside = []; for (let x = box.x; x < box.x + box.width; x += 3) for (let y = box.y; y < box.y + box.height; y += 3) inside.push(at(x, y));
      return { inside: inside.filter((one) => !one).length, outside: [at(box.x - 9, box.y), at(box.x + box.width + 9, box.y), at(box.x, box.y - 9), at(box.x, box.y + box.height + 9)], size: [width, height] };
    }, [secret, bounds]);
    check(`${name}: the secret field is covered, and nothing beside it`, grey.inside === 0 && grey.outside.every((one) => !one), { grey, secret, bounds });
    small.end();
    await page.waitForTimeout(5000);
  }
} catch (error) { bad++; console.log('BAD  stopped', error); } finally { small?.end(); await app.close(); }
process.exit(bad ? 1 : 0);
