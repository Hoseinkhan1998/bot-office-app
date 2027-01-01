// The strip above the message box that says who waits for the user at a page: both languages, light and dark, the chat in every
// size, and the browser that fills the window. Usage: node scripts/strip-shots.mjs [folder]
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { openChat } from './code-story.mjs';
import { faults } from './contrast.mjs';
import { start } from './shell.mjs';
import { NAMES, sites } from './web-pages.mjs';

const out = resolve(process.argv[2] ?? 'out/strip-shots');
mkdirSync(out, { recursive: true });
let bad = 0;
const check = (what, fine, seen = '') => { if (!fine) bad++; console.log(fine ? 'ok  ' : 'BAD ', what, fine ? '' : JSON.stringify(seen)); };
const web = await sites();
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const until = async (test) => { for (const end = Date.now() + 20_000; Date.now() < end; await pause(80)) { const found = await test().catch(() => null); if (found) return found; } throw new Error(`Not reached: ${test}`); };
for (const [language, theme] of [['fa', 'light'], ['en', 'dark']]) {
  const { app, page, problems } = await start({ data: `out/strip-shots-${language}`, size: [1366, 768], theme, env: { BOT_OFFICE_TEST_SITES: NAMES.join(',') } });
  const say = language === 'fa' ? { name: 'سارا', title: 'کار با حساب', other: 'گفت‌وگوی دیگر', why: 'لطفاً کد شش‌رقمی را اینجا بنویسید.', hello: 'سلام' } : { name: 'Sara', title: 'The account', other: 'Another chat', why: 'Please type the code of six digits here.', hello: 'hello' };
  try {
    const sara = await page.evaluate(async ([chosen, who]) => {
      const { desk } = window;
      await desk.setSettings({ language: chosen, welcomed: true });
      await desk.addProject();
      return (await desk.saveEmployee({ name: who, title: 'Developer', job: '', provider: 'fake', model: 'dev', effort: null, level: 'trusted', approver: 'ceo', extra: '', role: 'developer' })).id;
    }, [language, say.name]);
    await page.reload();
    await page.waitForFunction(() => window.officeDebug);
    await page.click('.enter');
    await page.waitForSelector('.composer');
    const pid = await app.evaluate(() => process.pid);
    const look = async (what) => {
      await pause(500);
      const weak = await faults(page);
      check(`${language} ${what}: contrast`, weak.length === 0, weak.slice(0, 4));
      const seen = await page.evaluate(() => [...document.querySelectorAll('.page-strip')].map((strip) => { const box = strip.getBoundingClientRect(), composer = strip.closest('.composer').getBoundingClientRect(); return { inside: box.left >= composer.left - 1 && box.right <= composer.right + 1, high: Math.round(box.height), cut: [...strip.querySelectorAll('button')].filter((one) => { const it = one.getBoundingClientRect(); return it.left < box.left || it.right > box.right; }).length, words: strip.querySelector('.grow').getBoundingClientRect().width, all: strip.querySelector('.grow').scrollWidth }; }));
      check(`${language} ${what}: one line, nothing cut`, seen.length === 1 && seen[0].inside && !seen[0].cut && seen[0].high <= 46 && seen[0].words >= 100, seen);
      console.log('--  ', what, JSON.stringify(seen));
    };
    const shot = async (what) => { await look(what); await page.screenshot({ path: join(out, `${what}-${language}-${theme}.jpg`), type: 'jpeg', quality: 85 }); };
    const size = async (w, h) => { await app.evaluate(({ BrowserWindow }, [x, y]) => BrowserWindow.getAllWindows()[0].setContentSize(x, y), [w, h]); await pause(700); };
    const [chat, other] = await page.evaluate(async ([who, text, first, second, hello]) => { const { desk } = window; const at = (await desk.state()).projects[0].id; const b = await desk.newConversation(at, second); await desk.sendToPm(b.id, hello); const a = await desk.newConversation(at, first); await desk.send(a.id, who, text); return [a.id, b.id]; }, [sara, `eyes ${JSON.stringify([['web_open', { address: `${web.shop}code`, why: 'x', use: true }], ['web_act', { action: 'ask_ceo', why: say.why }], ['wait', 20_000]])} end`, say.title, say.other, say.hello]);
    const state = () => page.evaluate(() => window.desk.state());
    await openChat(page, chat);
    const site = await until(async () => (await state()).approvals.find((one) => one.status === 'pending'));
    await page.evaluate((id) => window.desk.answerApproval(id, 'use'), site.id);
    await page.waitForSelector('.page-strip[data-state=asked]');
    await shot('strip-1-card-open');
    await until(async () => { const one = (await state()).approvals.find((it) => it.status === 'pending' && it.web?.type === 'hand'); await page.evaluate((id) => window.desk.answerApproval(id, 'once'), one.id); return true; });
    await page.waitForSelector('.page-strip[data-state=taken]');
    await pause(600);
    if (!(await page.locator('.chat[data-size=full]').count()) && await page.locator('.chat:not([data-away=true]) [data-do=full]').count()) await page.locator('.chat [data-do=full]').click();
    await shot('strip-2-chat-fills');
    await openChat(page, other);
    await page.waitForSelector('.page-strip');
    await shot('strip-3-other-chat');
    await page.locator('.page-strip button.text').click();
    await until(async () => page.evaluate((id) => document.querySelector(`.chats [data-chat="${id}"]`)?.getAttribute('aria-current') === 'true', chat));
    check(`${language}: from another chat it leads to its own`, true);
    await page.locator('.page-strip button.text').click();
    await page.waitForSelector('.browser');
    await pause(700);
    await look('strip-4-beside-the-page');
    execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/window-shot.ps1', String(pid), join(out, `strip-4-beside-the-page-${language}-${theme}.png`)]);
    await size(880, 620);
    if (await page.locator('.chat:not([data-away=true])').count()) await shot('strip-5-narrow');
    else console.log('--   at 880 only the page is seen');
    await page.locator('.page-strip button.main').first().evaluate((one) => one.click());
    await until(async () => !(await state()).pages.length && !(await page.locator('.page-strip').count()));
    check(`${language}: it goes with the work`, true);
    check(`${language}: no errors`, problems.length === 0, problems);
  } catch (error) { bad++; console.log('BAD ', language, String(error).slice(0, 700)); await page.screenshot({ path: join('out', `strip-stopped-${language}.png`) }).catch(() => {}); }
  await app.close().catch(() => {});
}
web.close();
console.log(bad ? `${bad} faults` : `pictures in ${out}`);
process.exit(bad ? 1 : 0);
