// Pictures and contrast of everything the window says about websites: cards, the bar above a page, the sign in the office,
// the report and the settings; both languages, both themes, and the smallest window. Usage: node scripts/web-shots.mjs [folder]
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { faults } from './contrast.mjs';
import { start } from './shell.mjs';
import { NAMES, sites } from './web-pages.mjs';

const out = resolve(process.argv[2] ?? 'out/web-shots');
mkdirSync(out, { recursive: true });
let bad = 0;
const check = (what, fine, seen = '') => { if (!fine) bad++; console.log(fine ? 'ok  ' : 'BAD ', what, fine ? '' : JSON.stringify(seen)); };
const web = await sites();
const words = { fa: { name: 'سارا', why: 'برای پیدا کردن قیمت نان به این سایت نیاز دارم.', order: 'سفارش یک نان جو، همان‌طور که خواستید.', hand: 'لطفاً اینجا وارد حساب شوید تا سفارش‌ها را ببینم.' }, en: { name: 'Sara', why: 'I need this site to find the price of the bread.', order: 'One loaf of rye, as you asked.', hand: 'Please sign in here so that I can see the orders.' } };
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

for (const [language, theme, size] of [['fa', 'light', [1366, 768]], ['en', 'dark', [1366, 768]], ['fa', 'dark', [880, 620]], ['en', 'light', [880, 620]]]) {
  const say = words[language];
  const name = `${language}-${theme}-${size[0]}`;
  const { app, page, problems } = await start({ data: `out/web-shots-${name}`, size, theme, env: { BOT_OFFICE_TEST_SITES: NAMES.join(',') } });
  try {
    const pid = await app.evaluate(() => process.pid);
    const look = async (what) => {
      const weak = await faults(page);
      check(`${name} ${what}: contrast`, weak.length === 0, weak.slice(0, 5));
      const over = await page.evaluate(() => [...document.querySelectorAll('.web-ask, .strip.hold, .web-sign, .site-list, .report .pages')].filter((one) => { const box = one.getBoundingClientRect(); return box.width && (box.left < -1 || box.right > innerWidth + 1 || one.scrollWidth > one.clientWidth + 1); }).map((one) => one.className));
      check(`${name} ${what}: nothing runs out`, over.length === 0, over);
    };
    const shot = async (what) => { await pause(500); await look(what); await page.screenshot({ path: join(out, `${what}-${name}.jpg`), type: 'jpeg', quality: 85 }); };
    // the page itself lies above the window, so only a picture of the whole window has both
    const whole = async (what) => { await pause(500); await look(what); execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/window-shot.ps1', String(pid), join(out, `${what}-${name}.png`)]); };
    const state = () => page.evaluate(() => window.engine.state());
    const until = async (test) => { for (const end = Date.now() + 30_000; Date.now() < end; await pause(80)) { const found = await test(); if (found) return found; } throw new Error(`Not reached: ${test}`); };
    const card = (type) => until(async () => (await state()).approvals.find((one) => one.status === 'pending' && one.web?.type === type));
    const press = (text) => page.locator('.web-ask button', { hasText: text }).first().click();
    const held = () => page.evaluate(async () => (await window.browser.state()).tabs.find((one) => one.held));

    await page.evaluate(async ([chosen, who]) => {
      const { engine } = window;
      await engine.setSettings({ language: chosen, welcomed: true });
      window.project = (await engine.addProject()).id;
      const { id } = await engine.saveEmployee({ name: who, title: 'Developer', job: '', provider: 'fake', model: 'dev', effort: null, level: 'trusted', approver: 'ceo', extra: '', role: 'developer' });
      await engine.setRoutes([{ from: 'pm', to: id }]);
    }, [language, say.name]);
        await page.reload();
    await page.waitForFunction(() => window.officeDebug, null, { timeout: 30_000 });
    await page.evaluate(async () => { window.project = (await window.engine.state()).projects[0].id; });
    await page.click('.enter');
    const steps = [['web_open', { address: web.shop, why: say.why, use: true }], ['web_act', { action: 'type', selector: '#name', text: 'سارا' }], ['web_act', { action: 'choose', selector: '#kind', text: 'Rye' }], ['web_act', { action: 'click', selector: '#buy', why: say.order }], ['web_open', { address: `${web.shop}sign`, why: say.why, use: true }], ['web_act', { action: 'ask_ceo', why: say.hand }], ['wait', 20_000]];
    await page.locator('.composer textarea').fill(`eyes ${JSON.stringify(steps)} end`);
    await page.keyboard.press('Enter');
    await card('site');
    await page.waitForSelector('.web-ask');
    await shot('01-site-card');
    await press(language === 'fa' ? 'کار کند' : 'Use it');
    await card('act');
    await page.waitForSelector('.web-ask .values');
    await shot('02-order-card');
    const tab = await held();
    check(`${name} the sign leads to the tab`, (await page.locator('.web-sign').count()) === 1);
    await page.locator('.web-sign').click();
    await until(() => page.locator('.strip.hold').count());
    await pause(800);
    await whole('03-page-asks');
    await page.locator('.strip.hold button').first().click();
    await until(async () => (await held()).held.state === 'paused');
    await whole('04-paused');
    await page.locator('.strip.hold button.main').click();
    await until(async () => (await held()).held.state === 'works');
    await press(language === 'fa' ? 'یک بار' : 'Allow once').catch(async () => { await page.evaluate(async () => { const one = (await window.engine.state()).approvals.find((it) => it.status === 'pending'); await window.engine.answerApproval(one.id, 'once'); }); });
    await card('hand');
    await page.waitForSelector('.web-ask');
    await whole('05-needs-you');
    await press(language === 'fa' ? 'رفتن به صفحه' : 'Go to the page');
    await until(async () => (await held()).held.state === 'taken');
    await whole('06-yours');
    await page.locator('.strip.hold button.main').click();
    await until(async () => (await held())?.held.state === 'works');
    await page.locator('.composer .plus').click();
    await page.locator('.composer').getByText(language === 'fa' ? 'اجازهٔ کار با این صفحه' : 'Let them use this page').click();
    check(`${name} the page is handed over from the plus menu`, (await page.locator('.composer .file[data-kind=tab]').count()) === 1);
    await whole('07-given-back');
    await page.locator('.composer .file[data-kind=tab] button').click();
    await page.evaluate(() => [...document.querySelectorAll('.tabs .home')][0].click());
    await pause(900);
    await shot('08-office');
    await until(async () => !(await held()));
    check(`${name} the tab the user looked at stays`, (await page.evaluate(() => window.browser.state())).tabs.some((one) => one.id === tab.id));
    const chat = await page.evaluate(() => window.engine.newConversation(window.project, 'x'));
    await page.evaluate(([id, address]) => window.engine.sendToPm(id, `eyes [["web_open",{"address":"${address}","why":"x"}]] end`), [chat.id, web.other]);
    const other = await card('site');
    await page.evaluate((id) => window.engine.answerApproval(id, 'look-always'), other.id);
    await until(async () => (await state()).tasks.at(-1)?.report);
    await page.locator('.menu button', { hasText: language === 'fa' ? 'گزارش' : 'Reports' }).click();
    await page.waitForSelector('.report');
    await page.locator('.side .line').last().click();
    await pause(500);
    await page.evaluate(() => [...document.querySelectorAll('.report .pages')].at(-1)?.scrollIntoView({ block: 'start' }));
    await shot('09-report');
    await page.keyboard.press('Escape');
    await page.locator('.menu button', { hasText: language === 'fa' ? 'تنظیمات' : 'Settings' }).click();
    await page.waitForSelector('.site-list');
    await page.evaluate(() => document.querySelector('.site-list').scrollIntoView({ block: 'center' }));
    await shot('10-settings');
    check(`${name} no errors`, problems.length === 0, problems);
  } catch (error) { bad++; console.log('BAD ', name, String(error).slice(0, 700)); await page.screenshot({ path: join('out', `web-shots-stopped-${name}.png`) }).catch(() => {}); }
  await app.close().catch(() => {});
}
web.close();
console.log(bad ? `${bad} faults` : 'every word about websites is readable');
process.exit(bad ? 1 : 0);
