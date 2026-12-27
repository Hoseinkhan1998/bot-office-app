// Full access on the screen, with the simulated team: the notice for whoever had it before, the question at choosing, and a report with files outside.
// Persian in the dark theme, English in the light one. Usage: node scripts/full-shots.mjs [folder]
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { start, untilState } from './shell.mjs';

const out = process.argv[2] ?? 'out/full-shots';
mkdirSync(out, { recursive: true });
let failed = 0;
for (const [language, theme] of [['fa', 'dark'], ['en', 'light']]) {
  const fa = language === 'fa';
  // beside the data folder, not in it: there nobody may change anything
  const place = resolve(`out/full-work-${language}`);
  rmSync(place, { recursive: true, force: true });
  mkdirSync(join(place, 'my notes'), { recursive: true });
  const { app, page, problems } = await start({ data: `out/full-${language}`, project: join(place, 'shop'), size: [1366, 768], theme });
  const check = (name, good, more = '') => { console.log(good ? 'ok  ' : 'BAD ', language, name, good ? '' : JSON.stringify(more)); if (!good) failed++; };
  const shot = async (name) => { await page.waitForTimeout(600); await page.screenshot({ path: join(out, `${name}-${language}-${theme}.jpg`), type: 'jpeg', quality: 86 }); };
  const who = (id) => page.evaluate(async (one) => (await window.engine.state()).employees.find((it) => it.id === one), id);
  try {
    const ids = await page.evaluate(async (persian) => {
      const { engine } = window;
      await engine.setSettings({ welcomed: true, language: persian ? 'fa' : 'en' });
      const project = await engine.addProject();
      const base = { title: persian ? 'برنامه‌نویس' : 'Developer', job: '', provider: 'fake', model: 'dev', effort: null, approver: 'ceo', extra: '', role: 'developer', desk: null, projects: null };
      const look = { antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false };
      const sara = await engine.saveEmployee({ ...base, name: persian ? 'سارا' : 'Sara', level: 'full', look: { ...look, color: '#19b3a3' } });
      const omid = await engine.saveEmployee({ ...base, name: persian ? 'امید' : 'Omid', level: 'trusted', look: { ...look, color: '#2f7fe0' } });
      await engine.setRoutes([{ from: 'pm', to: sara.id }]);
      await engine.newConversation(project.id, persian ? 'منوی مغازه' : 'Shop menu');
      window.old = true; location.reload();
      return [sara.id, omid.id];
    }, fa).catch(() => null) ?? await page.waitForFunction(() => window.officeDebug && !window.old).then(() => page.evaluate(async () => (await window.engine.state()).employees.filter((one) => one.id !== 'pm').map((one) => one.id)));
    await page.waitForFunction(() => window.officeDebug && !window.old, null, { timeout: 30000 });
    await page.click('.enter');
    // nobody is asked anything new until the CEO has answered
    check('whoever had it is named', (await page.locator('.full-sign').innerText()).includes(fa ? 'سارا' : 'Sara'));
    await shot('1-sign');
    await page.click('.full-sign');
    await page.waitForSelector('[data-do="full-agree"]');
    await shot('2-notice');
    check('not agreed yet', !(await who(ids[0])).agreed);
    // "Change" leads to the person, and there to the question at choosing
    await page.locator('.full-access .row button').first().click();
    await page.waitForSelector('select option[value="full"]', { state: 'attached', timeout: 8000 });
    const level = page.locator('select').filter({ has: page.locator('option[value="full"]') });
    await level.selectOption('trusted');
    await level.selectOption('full');
    await page.waitForSelector('[data-do="full-yes"]');
    await shot('3-question');
    check('nothing is chosen before the answer', await level.inputValue() === 'trusted');
    await page.click('[data-do="full-yes"]');
    check('chosen after it', await level.inputValue() === 'full');
    await shot('4-level');
    await page.keyboard.press('Escape');
    if (await page.locator('.full-sign').count() === 0) check('the notice waits for an answer', false);
    await page.click('.full-sign');
    await page.waitForSelector('[data-do="full-agree"]');
    await page.click('[data-do="full-agree"]');
    await page.waitForSelector('.full-sign', { state: 'detached' });
    check('agreed, and the notice is gone', (await who(ids[0])).agreed === true);
    // a report with files outside
    await page.evaluate(async (text) => window.engine.sendToPm((await window.engine.state()).conversations[0].id, text), `eyes ${JSON.stringify([['write', 'menu.md', '# Menu\n'], ['write', '../my notes/shop menu.txt', 'Tea\n']])} end`);
    await untilState(page, (now) => now.tasks[0]?.status === 'accepted');
    check('the file outside was written', existsSync(join(place, 'my notes', 'shop menu.txt')));
    await page.locator('.step button', { hasText: fa ? 'گزارش' : 'Report' }).last().click();
    await page.waitForSelector('.report .outside');
    await page.locator('.report .outside').scrollIntoViewIfNeeded();
    await shot('5-report');
    check('no errors in the window', problems.length === 0, problems);
  } catch (error) { check('ran', false, error.message); await shot('failed'); } finally { await app.close().catch(() => {}); }
}
console.log(failed ? `${failed} faults` : 'full access is told');
process.exit(failed ? 1 : 0);
