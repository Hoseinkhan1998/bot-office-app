// The theme in the running app: the button, the start in the stored theme, what a site in the browser sees, and pictures and
// contrast of the windows that ui-shots.mjs does not visit (workflow, browser, a person with two works, the smallest window).
// Usage: node scripts/theme-check.mjs [folder]
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { faults } from './contrast.mjs';
import { start, untilState } from './shell.mjs';

const out = process.argv[2] ?? 'out/theme';
mkdirSync(out, { recursive: true });
let bad = 0;
const check = (what, fine, seen = '') => { if (!fine) bad++; console.log(fine ? 'ok  ' : 'BAD ', what, fine ? '' : JSON.stringify(seen)); };
const site = createServer((_request, response) => response.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><meta name="color-scheme" content="light dark"><title>Shop</title><h1>Shop</h1><p>A page that follows the theme.')).listen(0, '127.0.0.1');
await new Promise((done) => site.once('listening', done));
const address = `http://127.0.0.1:${site.address().port}/`;

const paper = (page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--paper').trim());

for (const language of ['fa', 'en']) for (const theme of ['dark', 'light']) {
  const { app, page, problems } = await start({ data: `out/theme-${language}-${theme}`, size: [1600, 900], theme });
  const name = `${language}-${theme}`;
  const shot = async (what) => {
    await page.waitForTimeout(500);
    const weak = await faults(page);
    check(`${name} ${what}: contrast`, weak.length === 0, weak.slice(0, 6));
    await page.screenshot({ path: join(out, `${what}-${name}.jpg`), type: 'jpeg', quality: 85 });
  };
  const size = (w, h) => app.evaluate(({ BrowserWindow }, [a, b]) => BrowserWindow.getAllWindows()[0].setContentSize(a, b), [w, h]);
  try {
    const { ids, chats } = await page.evaluate(async (chosen) => {
      const { engine } = window;
      await engine.setSettings({ language: chosen, welcomed: true });
      const project = await engine.addProject();
      const made = [];
      for (const [title, role, color] of [['Developer', 'developer', '#19b3a3'], ['Reviewer', 'reviewer', '#2f7fe0'], ['Researcher', 'researcher', '#8fd12b']]) made.push((await engine.saveEmployee({ name: title, title, job: '', provider: 'fake', model: 'fake', effort: null, level: 'ask', approver: 'ceo', extra: '', role, desk: null, projects: null, look: { color, antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false } })).id);
      await engine.setRoutes([{ from: 'pm', to: made[0] }, { from: made[0], to: made[1], kind: 'pass', when: 'success' }, { from: made[1], to: made[0], kind: 'pass', when: 'failure' }]);
      return { ids: made, chats: [(await engine.newConversation(project.id, 'Prices')).id, (await engine.newConversation(project.id, 'Colours')).id] };
    }, language);
    await page.reload();
    await page.waitForFunction(() => window.officeDebug);
    await page.waitForTimeout(15000);

    // ---- two works of one person: the sign leads to both in one click
    await page.evaluate(async ([to, [one, two]]) => { await window.engine.send(one, to, 'slow, please', []); await window.engine.send(two, to, 'slow too', []); }, [ids[0], chats]);
    await untilState(page, (state) => state.works.length === 2);
    await page.waitForSelector('.label .more');
    await page.waitForTimeout(400);
    const box = await page.locator('.label', { has: page.locator('.more') }).boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForSelector('.person');
    check(`${name} the sign opens the list of works`, (await page.locator('.person .line').count()) === 2 && (await page.locator('.person dl').count()) === 0);
    await shot('two-works');
    await page.locator('.person .line').first().click();
    await page.waitForSelector('.chat');
    check(`${name} and a work leads to its chat`, (await page.locator('.person').count()) === 0);
    await page.locator('.chat > header [data-do=list], .chats [data-do=list]').last().click();
    await page.waitForSelector('.chats li');
    await page.locator('.chats li').nth(1).hover();
    const wide = await page.evaluate(() => { const row = document.querySelector('.chats li:has([aria-current=true])').getBoundingClientRect(); const all = document.querySelector('.chats section').getBoundingClientRect(); return [row.left - all.left, all.right - row.right]; });
    check(`${name} the coloured row fills the list`, wide.every((gap) => Math.abs(gap) < 1), wide);
    await shot('list');
    await page.locator('.chat > header [data-do=list], .chats [data-do=list]').last().click();
    await size(880, 560);
    await page.waitForTimeout(700);
    const inside = await page.evaluate(() => { const button = document.querySelector('.menu .theme').getBoundingClientRect(); const stage = document.querySelector('.stage').getBoundingClientRect(); return document.elementFromPoint(button.x + button.width / 2, button.y + button.height / 2)?.closest('.theme') !== null && button.left >= stage.left - 0.5 && button.right <= stage.right + 0.5; });
    check(`${name} the button is there in the smallest window beside the chat`, inside);
    await shot('smallest');
    await size(1600, 900);
    await page.locator('.chat [data-do=close]').click();

    // ---- workflow and browser
    await page.locator('.menu button').nth(1).click();
    await page.waitForSelector('.node');
    await page.waitForTimeout(1500);
    await shot('workflow');
    await page.locator('.menu button').nth(1).click();
    await page.locator('.menu .web').click();
    await page.waitForSelector('.browser');
    await shot('browser-empty');
    const bar = page.locator('.browser form input, .browser input').first();
    await bar.fill(address);
    await bar.press('Enter');
    await page.waitForTimeout(1500);
    const seen = await app.evaluate(async ({ webContents }, at) => { const one = webContents.getAllWebContents().find((some) => some.getURL().startsWith(at)); return one ? one.executeJavaScript("matchMedia('(prefers-color-scheme: dark)').matches") : null; }, address);
    check(`${name} a site sees the theme`, seen === (theme === 'dark'), seen);
    await shot('browser-page');
    await bar.fill('http://127.0.0.1:9/');
    await bar.press('Enter');
    await page.waitForTimeout(1800);
    await shot('browser-fault');

    // ---- the button changes everything at once
    if (language === 'en') {
      await page.evaluate(() => { document.querySelector('.browser') && window.scrollTo(0, 0); });
      const before = await paper(page);
      await page.evaluate((next) => window.engine.setSettings({ theme: next }), theme === 'dark' ? 'light' : 'dark');
      await page.waitForFunction((old) => getComputedStyle(document.documentElement).getPropertyValue('--paper').trim() !== old, before, { timeout: 1000 });
      check(`${name} the other theme at once`, true);
    }
    check(`${name} nothing went wrong`, problems.length === 0, problems);
  } catch (error) { check(`${name} ran to its end`, false, error.message.split('\n').slice(0, 3)); await page.screenshot({ path: join(out, `stopped-${name}.jpg`), type: 'jpeg' }).catch(() => {}); } finally { await app.close(); }
}

// ---- the button itself, and the next start without a word from outside
{
  const first = await start({ data: 'out/theme-kept', theme: 'light', size: [1200, 800] });
  await first.page.evaluate(() => window.engine.setSettings({ welcomed: true }));
  await first.page.reload();
  await first.page.waitForSelector('.menu .theme');
  // the office has been drawn
  await first.page.waitForTimeout(6000);
  await first.page.locator('.menu .theme').click();
  await first.page.waitForFunction(() => matchMedia('(prefers-color-scheme: dark)').matches, null, { timeout: 1000 });
  check('the button makes it dark', (await first.page.evaluate(() => window.engine.state())).settings.theme === 'dark');
  await first.app.close();
  const second = await start({ data: 'out/theme-kept', fresh: false, theme: '', size: [1200, 800] });
  check('the next start is dark from its first page', await second.page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches));
  check('and Windows knows it', (await second.app.evaluate(({ nativeTheme }) => nativeTheme.themeSource)) === 'dark');
  await second.page.evaluate(() => window.engine.setSettings({ theme: 'system' }));
  const follows = await second.app.evaluate(({ nativeTheme }) => nativeTheme.themeSource);
  check('like Windows is handed to Windows', follows === 'system', follows);
  await second.app.close();
}
site.close();
writeFileSync(join(out, 'result.txt'), bad ? `${bad} faults` : 'all well');
console.log(bad ? `${bad} faults` : 'all well');
process.exit(bad ? 1 : 0);
