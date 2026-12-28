// The finished app on small screens that Windows enlarges. Every window must fit, and nothing may stick out of it.
// Usage: npm run dist, then node scripts/scale-check.mjs <new folder in the playground> <folder for pictures>
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { open, playground, wait } from './packaged.mjs';
import { start } from './shell.mjs';

const root = playground(process.argv[2]), out = process.argv[3] ?? 'out/scale';
mkdirSync(out, { recursive: true });
let failed = 0;
const check = (name, good, more = '') => { console.log(good ? 'ok  ' : 'BAD ', name, good ? '' : JSON.stringify(more)); if (!good) failed++; };
const project = join(root, 'shop');
mkdirSync(project, { recursive: true });

/** What reaches over the edge of the window and cannot be scrolled to, and buttons that lie outside. */
const outside = () => {
  const [w, h] = [innerWidth, innerHeight], bad = [];
  const room = document.querySelector('.stage').getBoundingClientRect();
  for (const one of document.querySelectorAll('.menu button')) { const { left, right, height } = one.getBoundingClientRect(); if (left < room.left - 1 || right > room.right + 1 || height > 44) bad.push(`menu ${one.textContent} ${[left, right, height].map(Math.round)} in ${[room.left, room.right].map(Math.round)}`); }
  for (const one of document.querySelectorAll('.menu, .menu button, dialog[open], .chat, .composer, .enter, .views button, dialog[open] footer button, dialog[open] header button')) {
    const { left, right, top, bottom, width } = one.getBoundingClientRect();
    if (width && (left < -1 || right > w + 1 || top < -1 || bottom > h + 1)) bad.push(`${one.tagName}.${one.className} ${[left, top, right, bottom].map(Math.round)}`);
  }
  for (const one of document.querySelectorAll('dialog[open] *')) if (one.scrollWidth > one.clientWidth + 2 && getComputedStyle(one).overflowX === 'visible' && one.clientWidth && one.children.length && getComputedStyle(one).display !== 'inline') bad.push(`wide ${one.tagName}.${one.className} ${one.scrollWidth}>${one.clientWidth}`);
  if (document.documentElement.scrollWidth > w + 1) bad.push('the page scrolls sideways');
  return bad;
};
for (const [scale, language] of [[1.25, 'fa'], [1.25, 'en'], [1.5, 'fa'], [1.5, 'en']]) {
  const data = join(root, `data-${scale}-${language}`);
  {
    const { app, page } = await start({ data, fresh: false, simulated: false, project, size: [1100, 700] });
    await page.evaluate(async (chosen) => { const { desk: engine } = window; await engine.setSettings({ language: chosen, welcomed: true }); await engine.newConversation((await engine.addProject()).id, 'x'); }, language);
    await app.close();
  }
  const { page, close, problems } = await open(resolve('release/win-unpacked'), data, { args: [`--force-device-scale-factor=${scale}`] });
  await page.waitForSelector('canvas');
  await wait(4000);
  const first = await page.evaluate(() => ({ ratio: devicePixelRatio, inner: [innerWidth, innerHeight], outer: [outerWidth, outerHeight], room: [screen.availWidth, screen.availHeight] }));
  check(`${scale} ${language}: a new window fits the screen`, first.ratio === scale && first.outer[0] <= first.room[0] && first.outer[1] <= first.room[1], first);
  // a laptop with 1366 x 768 points; the bar of Windows and the title take a part of the height
  const [w, h] = [Math.floor(1366 / scale), Math.floor(768 / scale) - 78];
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: Math.max(w, 864), height: Math.max(h, 481), deviceScaleFactor: scale, mobile: false });
  await wait(700);
  const label = (fa, en) => (language === 'fa' ? fa : en);
  const look = async (name, picture) => { await wait(500); const bad = await page.evaluate(outside); check(`${scale} ${language}: ${name}`, bad.length === 0, bad); if (picture) await page.screenshot({ path: join(out, `${scale}-${language}-${name}.jpg`), type: 'jpeg', quality: 80 }); };
  await look('office', true);
  for (const [name, fa, en] of [['hire', 'استخدام', 'Hire'], ['reports', 'گزارش‌ها', 'Reports'], ['accounts', 'حساب‌ها', 'Accounts'], ['settings', 'تنظیمات', 'Settings']]) {
    await page.getByRole('button', { name: label(fa, en), exact: true }).click();
    await page.waitForSelector('dialog[open]');
    await look(name, name === 'hire' || name === 'settings');
    await page.keyboard.press('Escape');
    await page.waitForSelector('dialog[open]', { state: 'detached', timeout: 3000 }).catch(() => page.locator('dialog[open] button').first().click());
  }
  await page.getByRole('button', { name: label(/پیام به مدیر پروژه/, /Message your PM/) }).first().click();
  await look('chat', true);
  check(`${scale} ${language}: no errors`, problems.length === 0, problems);
  await close();
}
console.log(failed ? `${failed} faults` : 'it fits small and enlarged screens');
process.exit(failed ? 1 : 0);
