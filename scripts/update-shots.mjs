// Pictures of everything the user sees of an update, in both languages, both themes and the smallest window. Nothing is loaded: the
// states are set by hand. Usage: npm run build, then node scripts/update-shots.mjs [folder = out/update-shots]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { start } from './shell.mjs';

const folder = process.argv[2] ?? 'out/update-shots';
mkdirSync(folder, { recursive: true });
const offer = { version: '1.3.0', date: '2027-01-20', size: 123_300_000, news: { en: ['People can wait for each other.', 'Pictures in a chat open larger.', 'Fewer pauses when many work at once.'], fa: ['کارمندها می‌توانند منتظر هم بمانند.', 'عکس‌های گفت‌وگو بزرگ‌تر باز می‌شوند.', 'وقتی چند نفر کار می‌کنند، مکث کمتر است.'] } };
const none = { able: true, version: '1.2.0', phase: 'idle', offer: null, loaded: null, fault: null, plan: null, hold: null, from: null };
const states = {
  found: { phase: 'found', offer }, loading: { phase: 'loading', offer, loaded: { done: 41_000_000, total: 123_300_000 } }, ready: { phase: 'ready', offer }, working: { phase: 'ready', offer, hold: 'work' },
  waiting: { phase: 'ready', offer, hold: 'work', plan: 'free' }, close: { phase: 'ready', offer, plan: 'close' }, refused: { phase: 'found', offer, fault: 'refused' }, offline: { fault: 'offline' }, failed: { fault: 'installer' },
};
let bad = 0;
for (const [language, theme, size] of [['fa', 'light', [1536, 960]], ['en', 'dark', [1536, 960]], ['fa', 'dark', [880, 520]], ['en', 'light', [880, 520]]]) {
  const { app, page, problems } = await start({ data: 'out/update-shots-data', size, theme });
  await page.evaluate((to) => window.engine.setSettings({ language: to.language, theme: to.theme, welcomed: true }), { language, theme });
  await page.reload();
  await page.waitForFunction(() => window.officeDebug && document.querySelector('.menu'));
  await page.waitForTimeout(5000);
  const show = (state) => page.evaluate((now) => window.officeDebug.update(now), { ...none, ...state });
  const small = size[0] < 1000 ? '-small' : '';
  const shot = async (name) => { await page.waitForTimeout(250); await page.screenshot({ path: join(folder, `${name}-${language}-${theme}${small}.png`) }); };
  const fits = async (what) => {
    // nothing over anything else in the top line, and nothing beyond the window
    const wrong = await page.evaluate(() => {
      const box = (one) => one.getBoundingClientRect(), all = [...document.querySelectorAll('.menu, .fresh, .simulated')].map(box), out = [];
      for (const one of [...document.querySelectorAll('.fresh, dialog[open]')].map(box)) if (one.left < 0 || one.top < 0 || one.right > innerWidth + 0.5 || one.bottom > innerHeight + 0.5) out.push('outside');
      all.forEach((one, i) => all.slice(i + 1).forEach((other) => { if (one.left < other.right && other.left < one.right && one.top < other.bottom && other.top < one.bottom) out.push('over each other'); }));
      const dialog = document.querySelector('dialog[open]');
      if (dialog && dialog.scrollWidth > dialog.clientWidth + 1) out.push('too wide');
      return out;
    });
    if (wrong.length) { bad++; console.log('BAD ', what, language, theme, size.join('x'), wrong.join()); }
  };
  await show(states.found);
  for (const chat of ['closed', 'beside']) {
    if (chat === 'beside') await page.locator('.doorway .enter').click();
    await page.waitForTimeout(700); await fits(`sign, chat ${chat}`); await shot(`sign-${chat}`);
  }
  await show({ from: '1.2.0', version: '1.3.0' }); await fits('updated'); await shot('updated');
  await show(states.failed); await fits('failed sign'); await shot('sign-failed');
  await show(states.found);
  await page.locator('button.fresh:not(.full-sign)').click();
  await page.waitForSelector('dialog[open]');
  for (const [name, state] of Object.entries(states)) { await show(state); await fits(name); await shot(`window-${name}`); }
  await page.keyboard.press('Escape');
  await show(states.found);
  await page.locator('.menu button', { hasText: /Settings|تنظیمات/ }).click();
  await page.waitForSelector('dialog[open]');
  await page.locator('dialog .update, dialog button.main').last().scrollIntoViewIfNeeded().catch(() => {});
  await fits('settings'); await shot('settings');
  if (problems.length) { bad++; console.log('BAD ', problems); }
  await app.close();
}
console.log(bad ? `${bad} faults` : 'every window of an update fits');
process.exit(bad ? 1 : 0);
