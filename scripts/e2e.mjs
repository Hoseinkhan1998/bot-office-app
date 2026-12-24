// End-to-end checks of the screens with the simulated team, in both languages.
// Usage: node scripts/e2e.mjs
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { start } from './shell.mjs';

let failed = 0;
async function run(language) {
  const fa = language === 'fa';
  const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${language} ${name} ${detail}`); };
  const data = `out/e2e-${language}`;
  let { app, page, problems, work, folder } = await start({ data, size: [1366, 768] });
  try {
    const state = () => page.evaluate(() => window.engine.state());
    const until = async (name, test, ms = 20000) => {
      const end = Date.now() + ms;
      let now;
      do { now = await state(); if (test(now)) { check(name, true); return now; } await page.waitForTimeout(150); } while (Date.now() < end);
      check(name, false, JSON.stringify(now.tasks.map((task) => [task.id, task.status, task.reason])));
      return now;
    };
    const soon = async (name, test, arg) => check(name, await page.waitForFunction(test, arg, { timeout: 5000 }).then(() => true, () => false));
    const menu = (nth) => page.locator('.menu button').nth(nth).click();
    const footer = (nth) => page.locator('dialog footer button').nth(nth).click();
    const ready = () => page.waitForFunction(() => !document.querySelector('dialog button[form=person]')?.disabled);
    const say = async (text) => { await page.locator('.composer textarea').fill(text); await page.keyboard.press('Enter'); };
    const idle = (s) => s.employees.every((one) => ['idle', 'done', 'error'].includes(one.activity));

    // ---- first start, skipped at once
    await page.locator(`dialog button[lang=${language}]`).click();
    await page.waitForFunction((lang) => document.documentElement.lang === lang, language);
    check('direction follows the language', (await page.evaluate(() => document.documentElement.dir)) === (fa ? 'rtl' : 'ltr'));
    await footer(0);
    await until('the first start can be skipped', (s) => s.settings.welcomed);
    check('the simulated team is labelled', await page.locator('.simulated').isVisible());

    // ---- hire, by form
    await menu(0);
    await ready();
    await page.locator('dialog input').first().fill('Ada');
    await footer(0);
    await page.waitForSelector('dialog .card[role=status]');
    check('trying out shows the answer', (await page.locator('dialog .card[role=status]').innerText()).includes(fa ? 'آماده' : 'ready'));
    await footer(2);
    let now = await until('hired, and the PM may give work', (s) => s.employees.length === 2 && s.routes.length === 1);
    const ada = now.employees.find((one) => one.name === 'Ada');
    await soon('she comes in through the door', (id) => window.officeDebug.office.world.actors.get(id)?.arriving === true, ada.id);
    await page.waitForFunction((id) => window.officeDebug.office.world.actors.get(id)?.where === 'desk', ada.id, { timeout: 40000, polling: 300 });

    // ---- a click opens the card, a drag does not
    const at = () => page.evaluate((id) => { const actor = window.officeDebug.office.world.actors.get(id); return window.officeDebug.screenOf([actor.x, 0.9, actor.z]); }, ada.id);
    let [x, y] = await at();
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y, { steps: 6 });
    await page.mouse.up();
    check('a press that moves is a camera drag', !(await page.locator('.person').isVisible()) && Math.abs(await page.evaluate(() => window.officeDebug.view().azimuth)) > 0.01);
    await page.keyboard.press('Home');
    await page.waitForTimeout(1200);
    [x, y] = await at();
    await page.mouse.click(x, y);
    check('a click opens the card', await page.locator('.person').isVisible());

    // ---- edit
    await page.locator('.person .buttons button').nth(1).click();
    await ready();
    await page.locator('dialog input').nth(1).fill('Architect');
    await footer(2);
    await until('edited', (s) => s.employees.some((one) => one.title === 'Architect'));
    await page.waitForFunction(() => [...document.querySelectorAll('.label')].some((one) => one.textContent === 'Architect'));
    await page.keyboard.press('Escape');

    // ---- chat, approval, report
    await page.locator('.enter').click();
    await page.locator('.empty button').click();
    await until('project chosen', (s) => s.projects.length === 1);
    await page.waitForSelector('.empty .example');
    await page.locator('.composer textarea').focus();
    await page.keyboard.type('0');
    check('keys typed in the chat stay there', (await page.locator('.composer textarea').inputValue()) === '0');
    await say(fa ? 'یک یادداشت بنویسید.' : 'Write a note.');
    await page.waitForSelector('.card.ask');
    check('the inner command is shown, not its wrapper', (await page.locator('.card.ask .command').first().innerText()).trim() === 'node --version');
    check('the robot waits', await page.evaluate((id) => window.officeDebug.office.world.actors.get(id).activity === 'waiting', ada.id));
    await page.locator('.chat > header button').last().click();
    check('a waiting card is seen with the chat closed', await page.locator('.doorway .ask').isVisible());
    // the mark over the robot's head opens the chat; it may still be on its way to the desk
    await page.waitForFunction((id) => window.officeDebug.office.world.actors.get(id).where === 'desk', ada.id, { timeout: 30000 });
    await page.waitForTimeout(800);
    [x, y] = await page.evaluate((id) => { const actor = window.officeDebug.office.world.actors.get(id); return window.officeDebug.screenOf([actor.x, (actor.hips + 1.04) * actor.desk.scale, actor.z]); }, ada.id);
    await page.mouse.click(x, y);
    check('the question mark opens the request', await page.locator('.chat .card.ask').isVisible());
    await page.locator('.card.ask .main').click();
    now = await until('allowed, reported and accepted', (s) => s.tasks[0]?.status === 'accepted' && idle(s));
    check('the file was written', existsSync(join(work, 'note.md')));
    await page.locator('.step button.text').first().click();
    await page.waitForSelector('.report .diff');
    check('an unproven claim is marked', (await page.locator('.report .trouble').innerText()).includes('npm test'));
    await page.locator('.report .diff summary').click();
    check('the diff shows the change', (await page.locator('.report .diff pre').innerText()).includes('+simulated'));
    const saved = join(folder, 'report.md');
    await app.evaluate(({ session }, path) => { session.defaultSession.once('will-download', (_event, item) => { item.setSavePath(path); }); }, saved);
    await page.locator('.report header button').click();
    for (let i = 0; i < 40 && !existsSync(saved); i++) await page.waitForTimeout(100);
    await page.waitForTimeout(300);
    check('the report is exported', existsSync(saved) && readFileSync(saved, 'utf8').includes('+simulated'));
    await page.keyboard.press('Escape');

    // ---- refuse
    await say(fa ? 'یک یادداشت دیگر بنویسید.' : 'Write another note.');
    await page.waitForSelector('.card.ask');
    await page.locator('.card.ask .buttons button').nth(1).click();
    now = await until('refused work is not shown as done', (s) => s.tasks[1] && !['waiting', 'running'].includes(s.tasks[1].status) && idle(s));
    check('its report says so', now.tasks[1].status === 'blocked' && now.tasks[1].evidence.commands[0].approved === 'refused', now.tasks[1].status);

    // ---- stop, then go on
    await say(fa ? 'slow یادداشت بنویسید.' : 'Write a slow note.');
    await page.waitForFunction(() => document.querySelectorAll('.live .task').length === 1);
    await until('working', (s) => s.tasks[2]?.status === 'running');
    await page.locator('.live button.quiet').last().click();
    await until('stopped', (s) => s.tasks[2]?.status === 'stopped');
    await until('quiet again', idle);
    await soon('a stopped task can be continued from the chat', () => document.querySelectorAll('.step')[2]?.querySelectorAll('button').length === 2);

    // ---- question, markdown, a tool without network
    await say('ask');
    await page.waitForSelector('.card.ask form');
    await page.locator('.card.ask .buttons button').nth(1).click();
    await until('question answered', (s) => s.questions[0]?.answer === 'Yellow' && idle(s));
    await say('table');
    await page.waitForSelector('.code');
    check('code is always left to right', await page.evaluate(() => getComputedStyle(document.querySelector('.code pre')).direction === 'ltr'));
    await until('answered', idle);
    await say('offline');
    await page.waitForSelector('.card.trouble');
    check('no network is explained, with a way on', (await page.locator('.card.trouble .main').isVisible()) && (await page.locator('.card.trouble > p').innerText()).includes(fa ? 'اینترنت' : 'internet'));

    // ---- a picture the model cannot see
    await page.locator('.chat > header button').last().click();
    await page.locator('.label', { hasText: fa ? 'مدیر پروژه' : 'Project manager' }).focus();
    await page.keyboard.press('Enter');
    await page.locator('.person .buttons button', { hasText: fa ? 'ویرایش' : 'Edit' }).click();
    await ready();
    const blind = await page.evaluate(() => window.engine.models('fake').then((all) => all.find((one) => !one.images)?.id));
    await page.locator('dialog select').nth(1).selectOption(blind);
    await footer(2);
    await until('the PM is edited', (s) => s.employees[0].model === blind);
    await page.locator('.person button').first().click();
    await page.locator('.enter').click();
    await page.locator('.composer textarea').evaluate((area) => {
      const bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (one) => one.charCodeAt(0));
      const data = new DataTransfer();
      data.items.add(new File([bytes], 'shot.png', { type: 'image/png' }));
      area.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
    });
    await page.waitForSelector('.composer .warn');
    check('a pasted picture the model cannot see is not sent', await page.locator('.composer .round').isDisabled());
    await page.locator('.composer .file button').click();

    // ---- old conversations and search
    await page.locator('.chat > header button').nth(0).click();
    await say(fa ? 'سلام' : 'hello');
    await until('a new conversation', (s) => s.conversations.length === 2 && idle(s));
    await page.locator('.chat > header button').nth(1).click();
    await page.locator('.chats input').fill('offline');
    await page.waitForFunction(() => document.querySelectorAll('.chats li').length === 1);
    check('search finds words inside a conversation', true);
    await page.locator('.chats li button').click();
    await page.waitForSelector('.step');

    // ---- restart: everything is still there
    const before = await state();
    await app.close();
    ({ app, page, problems } = await start({ data, fresh: false, size: [1366, 768] }));
    now = await state();
    check('after a restart everything is there', now.employees.length === 2 && now.tasks.length === before.tasks.length && now.settings.language === language && !(await page.locator('dialog').count()));
    check('people already sit at their desks', await page.evaluate((id) => window.officeDebug.office.world.actors.get(id)?.arriving !== true, ada.id));

    // ---- remove, but keep the reports
    await page.locator('.label', { hasText: 'Architect' }).focus();
    await page.keyboard.press('Enter');
    await page.locator('.person .buttons button.text').click();
    await page.locator('.person .danger').click();
    now = await until('removed', (s) => s.employees.length === 1 && s.former.length === 1);
    await soon('the robot packs and leaves', (id) => window.officeDebug.office.world.actors.get(id)?.leaving === true, ada.id);
    await menu(2);
    check('old reports keep the name', (await page.locator('.side .line').first().innerText()).includes('Ada'));
    await page.keyboard.press('Escape');

    // ---- the PM cannot be removed
    await page.locator('.label', { hasText: fa ? 'مدیر پروژه' : 'Project manager' }).focus();
    await page.keyboard.press('Enter');
    check('the PM has no remove button', (await page.locator('.person .buttons button.text').count()) === 0);
    check('no errors in the window', problems.length === 0, problems.join(' | ').slice(0, 400));
  } catch (error) {
    check('ran to the end', false, error.message.slice(0, 700));
    await page.screenshot({ path: `out/e2e-${language}-failed.png` }).catch(() => {});
  } finally {
    await app.close().catch(() => {});
  }
}

await Promise.all([run('fa'), run('en')]);
console.log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
