// Pictures of every window in both languages and two sizes, with the simulated team.
// Usage: node scripts/ui-shots.mjs [folder] [light|dark]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { faults } from './contrast.mjs';
import { start, untilState } from './shell.mjs';

const out = process.argv[2] ?? 'out/ui-shots';
const theme = process.argv[3] ?? 'light';
const SIZES = [[1920, 1080], [1366, 768]];
mkdirSync(out, { recursive: true });

const weak = new Map();

async function run(language) {
  const started = await start({ data: `out/shots-${language}-${theme}`, size: SIZES[0], theme });
  try { await visit(language, started); } finally { await started.app.close(); }
  if (started.problems.length) console.log(language, started.problems);
}

async function visit(language, { app, page }) {
  const fa = language === 'fa';
  const size = ([w, h]) => app.evaluate(({ BrowserWindow }, [a, b]) => BrowserWindow.getAllWindows()[0].setContentSize(a, b), [w, h]);
  const shot = async (name) => {
    for (const fault of await faults(page)) weak.set(`${theme} ${fault}`, name);
    for (const one of SIZES) {
      await size(one);
      await page.waitForTimeout(700);
      await page.screenshot({ path: join(out, `${name}-${language}-${one[0]}.jpg`), type: 'jpeg', quality: 82 });
    }
    await size(SIZES[0]);
  };
  const footer = (nth) => page.locator('dialog footer button').nth(nth).click();
  const menu = (nth) => page.locator('.menu button').nth(nth).click();
  const close = () => page.keyboard.press('Escape');
  const say = async (text) => { await page.locator('.composer textarea').fill(text); await page.keyboard.press('Enter'); };
  const quiet = () => page.waitForTimeout(400).then(() => untilState(page, (s) => s.employees.every((one) => ['idle', 'done', 'error'].includes(one.activity))));

  await page.waitForSelector('.account .chip');
  await page.locator(`dialog button[lang=${language}]`).click();
  await page.waitForFunction((lang) => document.documentElement.lang === lang, language);
  await shot('01-start-accounts');
  await footer(1);
  await shot('02-start-project');
  await page.locator('dialog .fields > button').first().click();
  await page.waitForSelector('dialog .fields code');
  await footer(2);
  await page.waitForFunction(() => document.querySelectorAll('dialog select').length === 12 && !document.querySelector('dialog select:disabled'));
  await shot('03-start-team');
  await page.locator('dialog .fields > button.main').click();
  await untilState(page, (s) => s.employees.length === 4 && s.routes.length === 3);
  await footer(2);
  await shot('04-start-ready');
  await footer(2);
  await page.waitForTimeout(16000); // everyone walks in
  await shot('05-office');

  const find = () => page.evaluate(() => { const actor = [...window.officeDebug.office.world.actors.values()].find((one) => one.role === 'developer'); return window.officeDebug.screenOf([actor.x, 0.9, actor.z]); });
  let at = await find();
  await page.mouse.move(at[0], at[1]);
  await page.mouse.move(at[0] + 1, at[1]);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, `06-hover-${language}-1920.jpg`), type: 'jpeg', quality: 82 });
  at = await find(); // it may be walking
  await page.mouse.click(at[0], at[1]);
  await page.waitForSelector('.person');
  await shot('07-card');
  await close();

  await menu(0);
  await page.waitForFunction(() => !document.querySelector('dialog select:disabled'));
  await shot('08-hire');
  await footer(0);
  await page.waitForSelector('dialog .card');
  await page.locator('dialog details summary').nth(0).click();
  await page.locator('dialog details summary').nth(1).click();
  await page.locator('dialog .content').evaluate((box) => { box.scrollTop = box.scrollHeight; });
  await shot('09-hire-open');
  await close();

  await page.locator('.enter').click();
  await shot('10-chat-empty');
  await say(fa ? 'سلام' : 'hello');
  await quiet();
  await say('table');
  await page.waitForSelector('.code');
  await quiet();
  await say(fa ? 'یک یادداشت دربارهٔ README.md بنویسید و note.md را بسازید.' : 'Write a note about the project and create note.md.');
  await page.waitForSelector('.card.ask');
  await shot('11-chat-approval');
  await page.locator('.chat [data-do=close]').click();
  await shot('12-approval-closed-chat');
  await page.locator('.doorway .main').click();
  await quiet();
  await page.locator('.enter').click();
  await say('ask');
  await page.waitForSelector('.card.ask form');
  await shot('13-chat-question');
  await page.locator('.card.ask .buttons button').first().click();
  await quiet();
  await say('offline');
  await page.waitForSelector('.card.trouble');
  await say('limit');
  await page.waitForFunction(() => document.querySelectorAll('.card.trouble').length === 2);
  await shot('14-chat-trouble');
  await page.locator('.chat > header [data-do=list], .chats [data-do=list]').last().click();
  await shot('16-conversations');
  await page.locator('.chat > header [data-do=list], .chats [data-do=list]').last().click();
  // the full chat always shows the list beside it
  await page.locator('.chat [data-do=full]').click();
  await page.waitForSelector('.side-list .chats li');
  await shot('15-chat-full');
  await page.locator('.chat [data-do=close]').click();

  await menu(3);
  await page.waitForSelector('.report');
  await page.locator('.report .diff summary').first().click();
  await shot('17-reports');
  await page.locator('.report').evaluate((box) => { box.querySelectorAll('details').forEach((one) => { one.open = true; }); box.scrollTop = box.scrollHeight; });
  await shot('18-reports-below');
  await close();
  await menu(4);
  await page.waitForSelector('.account .chip');
  await shot('19-accounts');
  await close();
  await menu(5);
  await shot('20-settings');
}

await Promise.all(['fa', 'en'].map((language) => run(language).catch((error) => { console.error(language, error.message.slice(0, 900)); process.exitCode = 1; })));

/** What is left when the graphics card gives nothing: the chat and the windows, and a clear word about the office. */
async function dark(language) {
  for (const [w, h] of SIZES) {
    const { app, page } = await start({ data: `out/dark-${language}-${w}-${theme}`, size: [w, h], theme, args: ['--disable-gpu', '--disable-software-rasterizer'] });
    await page.evaluate((chosen) => window.engine.setSettings({ language: chosen, welcomed: true }), language);
    await page.reload();
    await page.waitForSelector('.status button');
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(out, `21-no-graphics-${language}-${w}.jpg`), type: 'jpeg', quality: 82 });
    await app.close();
  }
}
await dark('fa');
await dark('en');

for (const [fault, where] of weak) console.log('contrast', where, fault);
console.log(weak.size ? `${weak.size} places are too weak` : `${theme}: every text and every meaning border has enough contrast`);
if (weak.size) process.exitCode = 1;
