// Pictures of everything about the user's Chrome, in real states: the set-up, the cards, the signs and the small window of the
// extension. Both languages, light and dark, wide and narrow. Usage: node scripts/chrome-shots.mjs [folder]
import { mkdirSync, readFileSync } from 'node:fs';
import { browser, pair, pause, small, until, worker } from './chrome-shell.mjs';
import { start } from './shell.mjs';
import { NAMES, sites } from './web-pages.mjs';

const ID = /EXTENSION_ID = '(\w+)'/.exec(readFileSync('src/shared/chrome-link.ts', 'utf8'))[1];
const out = process.argv[2] ?? 'out/chrome-shots';
mkdirSync(out, { recursive: true });
const web = await sites();
const { app, page } = await start({ data: 'out/chrome-shots-data', size: [1366, 768], env: { BOT_OFFICE_TEST_SITES: NAMES.join(',') } });
let bad = 0;
process.on('uncaughtException', async (error) => { console.log('BAD  stopped', error); await context?.close().catch(() => {}); await app.close().catch(() => {}); process.exit(1); });
let context;
await page.evaluate(async () => {
  const { engine } = window;
  await engine.setSettings({ welcomed: true, language: 'fa' });
  await engine.addProject();
  const { id } = await engine.saveEmployee({ name: 'سارا', title: 'پژوهشگر', job: '', provider: 'fake', model: 'dev', effort: null, level: 'full', approver: 'ceo', extra: '', role: 'developer' });
  await engine.setRoutes([{ from: 'pm', to: id }]);
});
await page.reload();
await page.waitForFunction(() => window.officeDebug);
await pause(4000);
const looks = [['fa', 'light', 1366, 768], ['en', 'dark', 1366, 768], ['fa', 'dark', 880, 700], ['en', 'light', 880, 700]];
/** Nothing of ours may stick out of its window. */
const cut = () => page.evaluate(() => [...document.querySelectorAll('dialog[open], .web-ask, .web-signs')].flatMap((box) => [...box.querySelectorAll('*')].filter((one) => { const a = one.getBoundingClientRect(), b = box.getBoundingClientRect(); return a.width && (a.left < b.left - 2 || a.right > b.right + 2) && !one.closest('svg'); }).map((one) => one.className || one.tagName)));
const wear = async ([language, theme, width, height]) => {
  await page.evaluate(([l, t]) => window.engine.setSettings({ language: l, theme: t }), [language, theme]);
  await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), [width, height]);
  // settings changed from outside are seen with the next event
  await page.evaluate(() => window.engine.forgetSite('nothing.test'));
  await pause(900);
};
const shots = async (name, popup = null) => {
  for (const look of looks) {
    await wear(look);
    const [language, theme, width] = look;
    const found = await cut();
    if (found.length) { bad++; console.log('BAD ', name, look.join(), 'sticks out:', found.slice(0, 5)); }
    if (!popup) { await page.screenshot({ path: `${out}/${name}-${language}-${theme}-${width}.jpg`, quality: 82, type: 'jpeg' }); continue; }
    if (width === 880) continue;
    await popup.emulateMedia({ colorScheme: theme });
    // opened anew, as the user does
    if (name !== '04-extension-first') { await popup.reload(); await pause(600); }
    await popup.locator('body').screenshot({ path: `${out}/${name}-${language}-${theme}.png` });
  }
};
const settings = async () => { await page.keyboard.press('Escape'); await page.locator('button:has-text("تنظیمات"), button:has-text("Settings")').first().click(); };
await wear(looks[0]);
await settings();
await page.locator('.own-chrome').scrollIntoViewIfNeeded();
await shots('01-settings');
await page.locator('.own-chrome button').click();
await shots('02-before');
await page.locator('.chrome-begin > button.main').click();
await page.waitForSelector('.chrome-steps');
await page.locator('.chrome-steps').evaluate((one) => one.scrollIntoView({ block: 'nearest' }));
await shots('03-steps');
context = await browser({ profile: 'out/chrome-shots-profile', extensions: [(await page.evaluate(() => window.ownChrome.state())).folder] });
await worker(context, ID);
const popup = await small(context, ID);
await popup.setViewportSize({ width: 340, height: 420 }).catch(() => {});
await shots('04-extension-first', popup);
await popup.locator('button.main').click();
await until(async () => popup.locator('.number').textContent({ timeout: 500 }));
await page.waitForSelector('.chrome-number output');
await shots('05-same-number');
await popup.locator('body').screenshot({ path: `${out}/05-same-number-extension.png` });
await page.locator('.chrome-number button.main').click();
await popup.locator('button.main').click();
await page.waitForSelector('.chrome-on');
await shots('06-connected');
await page.keyboard.press('Escape');
const ask = (text, steps) => page.evaluate(async (words) => window.engine.sendToPm((await window.engine.newConversation((await window.engine.state()).projects[0].id, 'web')).id, words), `${text} eyes ${JSON.stringify(steps)} end`);
await ask('با کروم من', [['web_open', { address: web.shop, why: 'قیمت نان را لازم دارم', use: true }], ['web_act', { action: 'type', selector: '#name', text: 'سارا' }], ['web_act', { action: 'click', selector: '#buy' }], ['web_look', {}], ['wait', 60_000]]);
await page.waitForSelector('.web-ask .where-to');
await shots('07-where');
const answer = (how) => page.evaluate(async (what) => { const one = (await window.engine.state()).approvals.find((it) => it.status === 'pending'); await window.engine.answerApproval(one.id, what, 'chrome'); }, how);
await answer('use');
await until(async () => page.evaluate(async () => (await window.engine.state()).approvals.some((one) => one.status === 'pending' && one.web.type === 'act')));
await shots('08-order');
await answer('once');
await until(async () => (await page.evaluate(() => window.ownChrome.state())).tabs[0]?.held.doing === 'thinks');
await shots('09-office');
await shots('10-extension-works', popup);
const there = context.pages().find((one) => one.url().includes('shop.test'));
await there?.screenshot({ path: `${out}/11-tab-in-chrome.png` });
await page.evaluate(async () => { const { tabs } = await window.ownChrome.state(); await window.ownChrome.holdTab(tabs[0].id, 'take'); });
await pause(500);
await shots('12-yours');
await shots('12-extension-yours', popup);
await context.close();
await app.close();
web.close();
console.log(bad ? `${bad} faults` : `pictures in ${out}`);
process.exit(bad ? 1 : 0);
