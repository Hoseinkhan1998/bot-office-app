// Pictures of everything the user sees of an update, in both languages, both themes and the smallest window. Nothing is loaded: the
// states are set by hand. Usage: npm run build, then node scripts/update-shots.mjs [folder = out/update-shots]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { start } from './shell.mjs';

const folder = process.argv[2] ?? 'out/update-shots';
mkdirSync(folder, { recursive: true });
const offer = { version: '1.3.0', date: '2027-01-20', size: 123_300_000, news: { en: ['People can wait for each other.', 'Pictures in a chat open larger.', 'Fewer pauses when many work at once.'], fa: ['کارمندها می‌توانند منتظر هم بمانند.', 'عکس‌های گفت‌وگو بزرگ‌تر باز می‌شوند.', 'وقتی چند نفر کار می‌کنند، مکث کمتر است.'] } };
const none = { able: true, version: '1.2.0', phase: 'idle', offer: null, later: false, loaded: null, fault: null, plan: null, hold: null, from: null };
const states = {
  found: { phase: 'found', offer }, loading: { phase: 'loading', offer, loaded: { done: 41_000_000, total: 123_300_000 } }, ready: { phase: 'ready', offer }, working: { phase: 'ready', offer, hold: 'work' },
  waiting: { phase: 'ready', offer, hold: 'work', plan: 'free' }, close: { phase: 'ready', offer, plan: 'close' }, refused: { phase: 'found', offer, fault: 'refused' }, offline: { fault: 'offline' }, failed: { fault: 'installer' },
};
let bad = 0;
await Promise.all([['fa', 'light', [1536, 960]], ['en', 'dark', [1536, 960]], ['fa', 'dark', [880, 520]], ['en', 'light', [880, 520]]].map(async ([language, theme, size], turn) => {
  const { app, page, problems } = await start({ data: `out/update-shots-data-${turn}`, size, theme });
  await page.evaluate((to) => window.desk.setSettings({ language: to.language, theme: to.theme, welcomed: true }), { language, theme });
  await page.reload();
  await page.waitForFunction(() => window.officeDebug && document.querySelector('.menu'));
  await page.waitForTimeout(5000);
  const show = (state) => page.evaluate((now) => window.officeDebug.update(now), { ...none, ...state });
  const small = size[0] < 1000 ? '-small' : '';
  const shot = async (name) => { await page.waitForTimeout(250); await page.screenshot({ path: join(folder, `${name}-${language}-${theme}${small}.png`) }); };
  const fits = async (what) => {
    // nothing over anything else in the top line, and nothing beyond the window
    const wrong = await page.evaluate(() => {
      const box = (one) => one.getBoundingClientRect(), all = [...document.querySelectorAll('.menu, .fresh, .simulated')].filter((one) => !one.closest('[data-away=true]')).map(box), out = [];
      for (const one of [...document.querySelectorAll('.fresh, dialog[open]')].map(box)) if (one.left < 0 || one.top < 0 || one.right > innerWidth + 0.5 || one.bottom > innerHeight + 0.5) out.push('outside');
      all.forEach((one, i) => all.slice(i + 1).forEach((other) => { if (one.left < other.right && other.left < one.right && one.top < other.bottom && other.top < one.bottom) out.push('over each other'); }));
      const dialog = document.querySelector('dialog[open]');
      if (dialog && dialog.scrollWidth > dialog.clientWidth + 1) out.push('too wide');
      return out;
    });
    if (wrong.length) { bad++; console.log('BAD ', what, language, theme, size.join('x'), wrong.join()); }
  };
  // every way the window can be filled: the bar is above all of it and over nothing, and after "later" there is one small sign
  const bad1 = (what, more = '') => { bad++; console.log('BAD ', what, language, theme, size.join('x'), more); };
  const whole = async () => { const button = page.locator('.browser [data-do=whole]'); if (await button.count()) await button.click(); };
  const layouts = {
    office: async () => {}, beside: () => page.locator('.doorway .enter').click(), full: () => page.locator('.chat > header [data-do=full]').click(),
    browser: async () => { await page.locator('.chat > header [data-do=web]').click(); await page.waitForTimeout(400); await whole(); },
    flow: async () => { await whole(); await page.evaluate(() => document.activeElement?.blur()); if (await page.locator('.browser .home').count()) await page.locator('.browser .home').click(); else await page.locator('.chat > header [data-do=web]').click(); await page.waitForTimeout(300); await page.locator('.chat > header [data-do=close]').click(); await page.waitForTimeout(300); await page.locator('.menu button').nth(1).click(); },
  };
  for (const [layout, go] of Object.entries(layouts)) {
    await show({}); await go(); await page.waitForTimeout(700);
    for (const [name, state] of [['bar', states.found], ['bar-loading', states.loading], ['bar-working', states.working], ['bar-waiting', states.waiting], ['bar-refused', states.refused]]) {
      await show(state); await page.waitForTimeout(300);
      const seen = await page.evaluate(() => {
        const box = (one) => one?.getBoundingClientRect(), bar = document.querySelector('.update-bar'), at = box(bar), app = box(document.querySelector('.app'));
        const parts = [...bar.querySelectorAll('button, p, progress')].map(box);
        return { top: at.top, wide: at.width === innerWidth, over: app.top - at.bottom, end: app.bottom - innerHeight, high: at.height, inside: parts.every((one) => one.left >= 0 && one.right <= innerWidth && one.bottom <= at.bottom),
          cut: [...bar.querySelectorAll('button')].some((one) => one.scrollWidth > one.clientWidth + 1), apart: parts.every((one, i) => parts.slice(i + 1).every((other) => one.right <= other.left + 1 || other.right <= one.left + 1 || one.bottom <= other.top + 1 || other.bottom <= one.top + 1)),
          signs: document.querySelectorAll('.update-chip, .fresh:not(.full-sign)').length };
      });
      if (seen.top || !seen.wide || Math.abs(seen.over) > 0.6 || Math.abs(seen.end) > 0.6 || seen.high > 80 || !seen.inside || seen.cut || !seen.apart || seen.signs) bad1(`${name} ${layout}`, JSON.stringify(seen));
      if (name === 'bar' || layout === 'office') await shot(`${name}-${layout}`);
    }
    for (const [name, state] of [['small', states.found], ['small-loading', states.loading], ['small-ready', states.ready]]) {
      await show({ ...state, later: true }); await page.waitForTimeout(150);
      const signs = await page.evaluate(() => [...document.querySelectorAll('.update-bar, .update-chip, .fresh:not(.full-sign)')].filter((one) => !one.closest('[data-away=true]')).map((one) => {
        const at = one.getBoundingClientRect(), on = document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2);
        return { what: one.className, free: one.contains(on), inside: at.left >= 0 && at.right <= innerWidth && at.top >= 0, near: [...one.parentElement.children].filter((other) => other !== one && other.matches('button, .grow, .list, nav')).some((other) => { const its = other.getBoundingClientRect(); return its.width && its.left < at.right - 1 && at.left < its.right - 1 && its.top < at.bottom - 1 && at.top < its.bottom - 1; }) };
      }));
      if (signs.length !== 1 || !signs[0].free || !signs[0].inside || signs[0].near || signs[0].what === 'update-bar') bad1(`${name} ${layout}`, JSON.stringify(signs));
      if (name === 'small') { await fits(`small sign, ${layout}`); await shot(`${name}-${layout}`); }
    }
  }
  await page.locator('.menu button').nth(1).click();
  await show({ from: '1.2.0', version: '1.3.0' }); await fits('updated'); await shot('updated');
  await show(states.failed); await fits('failed sign'); await shot('sign-failed');
  await show({ ...states.found, later: true });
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
}));
console.log(bad ? `${bad} faults` : 'every window of an update fits');
process.exit(bad ? 1 : 0);
