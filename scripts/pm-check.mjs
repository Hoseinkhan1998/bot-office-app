// The PM works itself, on the screen, with the simulated team: from the first start with nobody hired to a finished change, and beside a colleague.
// Persian in the dark theme, English in the light one. Usage: node scripts/pm-check.mjs [folder for the pictures]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { start, untilState } from './shell.mjs';

const out = process.argv[2] ?? 'out/pm-shots';
mkdirSync(out, { recursive: true });
let failed = 0;
for (const [language, theme] of [['fa', 'dark'], ['en', 'light']]) {
  const fa = language === 'fa';
  const { app, page, problems, work } = await start({ data: `out/pm-${language}`, size: [1366, 768], theme });
  const check = (name, good, more = '') => { console.log(good ? 'ok  ' : 'BAD ', language, name, good ? '' : JSON.stringify(more)); if (!good) failed++; };
  const shot = async (name) => { await page.waitForTimeout(700); await page.screenshot({ path: join(out, `${name}-${language}-${theme}.jpg`), type: 'jpeg', quality: 86 }); };
  const next = () => page.locator('dialog footer button').last().click();
  const say = async (text) => { await page.locator('.composer textarea').fill(text); await page.keyboard.press('Enter'); };
  const state = () => page.evaluate(() => window.engine.state());
  const yes = async () => {
    await untilState(page, (s) => s.approvals.some((one) => one.status === 'pending' && one.employeeId === 'pm'));
    await page.evaluate(async () => { const { engine } = window; await engine.answerApproval((await engine.state()).approvals.find((one) => one.status === 'pending').id, 'once'); });
  };
  try {
    // ---- the first start, hiring nobody
    await page.locator(`dialog button[lang=${language}]`).click();
    await page.waitForFunction((lang) => document.documentElement.lang === lang, language);
    await next();
    await page.locator('dialog .fields button').first().click();
    await untilState(page, (s) => s.projects.length === 1);
    await next();
    await page.waitForSelector('dialog ul.team');
    await page.waitForFunction(() => !document.querySelector('dialog .fields select[disabled]'));
    await shot('1-first-start');
    check('hiring is an offer and the way goes on without it', (await page.locator('dialog footer button.main').count()) === 1);
    await next();
    await next();
    await untilState(page, (s) => s.settings.welcomed);
    check('nobody was hired', (await state()).employees.length === 1);
    if (await page.locator('.composer textarea').count() === 0) await page.locator('.enter').click();
    await page.waitForSelector('.empty .example');
    await shot('2-empty-talk');

    // ---- its own work, asked about like that of anybody
    await say(fa ? 'عنوان مغازه را بنویس. خودت انجام بده.' : 'Write the title of the shop. Do it yourself.');
    await untilState(page, (s) => s.approvals.some((one) => one.status === 'pending'));
    check('the CEO is asked about its command', (await state()).approvals.find((one) => one.status === 'pending').approver === 'ceo');
    await yes();
    await untilState(page, (s) => s.tasks.some((one) => one.to === 'pm' && one.status === 'accepted'));
    check('the file is changed', readFileSync(join(work, 'title.txt'), 'utf8').includes('Tea shop'));
    await page.locator('.facts-seen summary').click();
    await page.waitForSelector('.facts-seen h4');
    await shot('3-its-work');
    await page.locator('.facts-seen > div > button.text').last().click();
    await page.waitForSelector('.report');
    check('its report carries its name', (await page.locator('.reports .side li').innerText()).includes(fa ? 'مدیر پروژه' : 'Project manager'));
    await shot('4-its-report');
    await page.keyboard.press('Escape');

    // ---- the form
    await page.locator(`.composer button[aria-label^="${fa ? 'سطح دسترسی' : 'Permission'}"]`).click();
    check('its level is one click away', (await page.locator('.levels [aria-checked="true"]').count()) === 1);
    await page.keyboard.press('Escape');
    const [x, y] = await page.evaluate(() => { const actor = window.officeDebug.office.world.actors.get('pm'); return window.officeDebug.screenOf([actor.x, 0.9, actor.z]); });
    await page.mouse.click(x, y);
    await page.locator('.person .buttons button', { hasText: fa ? 'ویرایش' : 'Edit' }).click();
    const level = page.locator('dialog select').filter({ has: page.locator('option[value="full"]') });
    await page.waitForFunction(() => !document.querySelector('dialog button[form=person]')?.disabled);
    check('the form has its level, that of a new employee', (await level.inputValue()) === 'ask');
    await shot('5-its-form');
    await level.selectOption('full');
    await page.waitForSelector('[data-do="full-yes"]');
    await shot('6-full-question');
    await page.locator('dialog', { has: page.locator('[data-do="full-yes"]') }).locator('footer button').nth(0).click();
    check('full access is asked about first', (await level.inputValue()) === 'ask');
    await page.keyboard.press('Escape');

    // ---- taken back
    await page.locator('.backwards').click();
    await page.locator('dialog footer button').last().click();
    await page.waitForTimeout(800);
    check('and taken back', !existsSync(join(work, 'title.txt')));
    await page.keyboard.press('Escape');

    // ---- beside a colleague
    writeFileSync(join(work, 'one.txt'), 'one');
    execFileSync('git', ['init', '-q'], { cwd: work });
    await page.evaluate(async (persian) => {
      const { engine } = window;
      const { id } = await engine.saveEmployee({ name: persian ? 'سارا' : 'Sara', title: persian ? 'نویسنده' : 'Writer', job: '', provider: 'fake', model: 'fake', effort: null, level: 'trusted', approver: 'ceo', extra: '', role: 'writer', desk: null, projects: null, look: { color: '#19b3a3', antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false } });
      await engine.setRoutes([{ from: 'pm', to: id }]);
    }, fa);
    await say(fa ? 'یادداشت را بده به سارا و عنوان را خودت بنویس، هر دو کنار هم.' : 'Give the note to Sara and write the title yourself, both of you beside each other.');
    await yes();
    await untilState(page, (s) => ['pm', 'T'].every((who) => s.tasks.some((one) => (who === 'pm' ? one.to === 'pm' && one.apart?.state === 'joined' : one.to !== 'pm' && one.status === 'accepted'))), 60000).catch(async (error) => { throw new Error(`${error.message} ${JSON.stringify((await state()).tasks.map((one) => [one.id, one.to, one.status, one.apart]))}`); });
    check('both works are in the project', existsSync(join(work, 'title.txt')) && readdirSync(work).some((one) => one.startsWith('note-')));
    await shot('7-beside-sara');
    await page.keyboard.press('Escape');
    check('no errors in the window', problems.length === 0, problems);
  } catch (error) { check('ran', false, error.message); await shot('failed'); } finally { await app.close().catch(() => {}); }
}
console.log(failed ? `${failed} faults` : 'the PM works');
process.exit(failed ? 1 : 0);
