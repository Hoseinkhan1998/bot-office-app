// The small window of the extension in every state, light and dark, beside each other. The states are given to it here instead
// of by Chrome, so nothing is connected. Usage: npm run build, then node scripts/popup-shots.mjs [folder]
import { createServer } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const out = process.argv[2] ?? 'out/popup-shots';
mkdirSync(out, { recursive: true });
const KINDS = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png' };
const server = createServer((ask, answer) => { const path = ask.url.split('?')[0].slice(1); try { const file = readFileSync(join('out/extension', path)); answer.setHeader('content-type', KINDS[path.split('.').at(-1)] ?? 'text/plain'); answer.end(file); } catch { answer.statusCode = 404; answer.end(); } });
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const at = `http://127.0.0.1:${server.address().port}/popup.html`;
const tab = (tab, name, url, state, doing, title = 'A page') => ({ tab, name, url, state, doing, title });
const FOUR = [tab('1', 'Sara', 'https://shop.example/', 'works', 'reads'), tab('2', 'PM', 'https://vercel.com/login', 'taken', 'asks'), tab('3', 'سارا محمدی با نامی بسیار بلند که جا نمی‌شود', 'https://a-very-long-name-of-a-website-that-never-ends.example/', 'works', 'types'), tab('4', 'Omid', 'https://github.com/', 'paused', 'thinks')];
const base = { state: 'on', paired: true, number: '', note: '', tabs: [] };
const STATES = {
  'not-connected': { ...base, state: 'off', paired: false }, looking: { ...base, state: 'looking', paired: false }, nobody: { ...base, state: 'nobody', paired: false }, number: { ...base, state: 'number', paired: false, number: '482913' }, said: { ...base, state: 'said', paired: false }, away: { ...base, state: 'off' },
  quiet: base, old: { ...base, note: 'old' }, typed: { ...base, note: 'typed' }, given: { ...base, note: 'given' }, no: { ...base, note: 'no' },
  one: { ...base, tabs: FOUR.slice(0, 1) }, waits: { ...base, tabs: FOUR.slice(1, 2) }, asks: { ...base, tabs: [{ ...FOUR[1], state: 'asks' }] }, paused: { ...base, tabs: FOUR.slice(3) }, four: { ...base, tabs: FOUR }, 'four-typed': { ...base, tabs: FOUR, note: 'typed' },
};
const browser = await chromium.launch({ headless: true, executablePath: process.env.BOT_OFFICE_CHROMIUM ?? chromium.executablePath() });
let bad = 0;
const fault = (...what) => { bad++; console.log('BAD ', ...what); };
for (const theme of ['light', 'dark']) {
  const context = await browser.newContext({ viewport: { width: 320, height: 500 }, colorScheme: theme, deviceScaleFactor: 1 });
  await context.addInitScript(() => { window.chrome = { runtime: { connect: () => ({ postMessage: (what) => (window.pressed ??= []).push(what), onMessage: { addListener: (one) => { window.draw = one; } }, onDisconnect: { addListener() {} } }) } }; });
  const page = await context.newPage();
  page.on('pageerror', (error) => fault(error.message));
  await page.goto(at);
  await page.waitForFunction(() => window.draw);
  const pictures = [];
  for (const [name, state] of Object.entries(STATES)) {
    await page.evaluate((now) => window.draw(now), state);
    await page.evaluate(() => Promise.all([...document.images].map((one) => one.decode())));
    const seen = await page.evaluate(() => {
      const lum = (colour) => { const [r, g, b] = colour.match(/[\d.]+/g).map(Number).slice(0, 3).map((one) => { const c = one / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const under = (one) => { for (let at = one; at; at = at.parentElement) { const { backgroundColor } = getComputedStyle(at); if (!/, 0\)$|transparent/.test(backgroundColor)) return backgroundColor; } return getComputedStyle(document.body).backgroundColor; };
      const words = [...document.querySelectorAll('main *')].filter((one) => [...one.childNodes].some((it) => it.nodeType === 3 && it.data.trim()));
      const pale = words.filter((one) => !one.disabled).map((one) => { const [a, b] = [lum(getComputedStyle(one).color), lum(under(one))].sort((x, y) => y - x); return [(a + 0.05) / (b + 0.05), one.textContent.slice(0, 40)]; }).filter(([much]) => much < 4.5);
      const box = document.querySelector('main').getBoundingClientRect();
      const wide = [...document.querySelectorAll('main *')].filter((one) => { const it = one.getBoundingClientRect(); return it.left < box.left - 1 || it.right > box.right + 1; }).map((one) => one.className || one.tagName);
      const foot = document.querySelector('footer').getBoundingClientRect();
      const body = document.querySelector('.body');
      return { pale, wide, low: foot.bottom > box.bottom + 1, height: document.documentElement.scrollHeight, dir: document.documentElement.dir, seen: body.clientHeight, more: body.scrollHeight - body.clientHeight };
    });
    if (seen.pale.length) fault(theme, name, 'too pale', JSON.stringify(seen.pale));
    if (seen.wide.length || seen.low || seen.height !== 500 || seen.dir !== 'ltr') fault(theme, name, JSON.stringify(seen));
    if (seen.more > 2 && !name.startsWith('four')) fault(theme, name, 'has to be scrolled', seen.more);
    pictures.push([name, (await page.screenshot()).toString('base64')]);
  }
  // the dot goes on while what they do changes
  await page.evaluate((now) => window.draw(now), STATES.one);
  const kept = await page.evaluate((now) => { const dot = document.querySelector('.works .dot'); window.draw({ ...now, tabs: [{ ...now.tabs[0], doing: 'clicks' }] }); return dot.isConnected && document.querySelector('.doing').textContent === 'Clicks'; }, STATES.one);
  if (!kept) fault('the card is drawn anew for every step');
  await page.locator('button.stop').hover();
  await page.waitForTimeout(250);
  pictures.push(['stop, mouse over it', (await page.screenshot()).toString('base64')]);
  await page.locator('button:has-text("Disconnect")').click();
  await page.mouse.move(0, 0);
  await page.waitForTimeout(250);
  pictures.push(['really disconnect', (await page.screenshot()).toString('base64')]);
  const sheet = await context.newPage();
  await sheet.setViewportSize({ width: 7 * 336 + 16, height: 1500 });
  await sheet.setContent(`<body style="margin:0;padding:8px;background:#888;display:grid;grid-template-columns:repeat(7,320px);gap:16px;font:14px sans-serif;width:max-content">${pictures.map(([name, data]) => `<figure style="margin:0"><figcaption>${name}</figcaption><img width=320 src="data:image/png;base64,${data}"></figure>`).join('')}</body>`);
  await sheet.screenshot({ path: join(out, `popup-${theme}.png`), fullPage: true });
  await context.close();
}
await browser.close();
server.close();
console.log(bad ? `${bad} faults` : `the small window is fine in every state; pictures in ${out}`);
process.exit(bad ? 1 : 0);
