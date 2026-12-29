// Every project an office of its own, in the window: the question for a new project, the drawing, the notes and the form
// of the project in front, and that nothing chosen for one is seen in the other. Takes pictures too.
// Usage: npm run build, then node scripts/offices-check.mjs [folder] [fa|en]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { openNotes, start, untilState } from './shell.mjs';

const out = process.argv[2] ?? 'out/offices';
mkdirSync(out, { recursive: true });
let failed = 0;

async function run(language) {
  const fa = language === 'fa', say = (a, b) => (fa ? a : b);
  const { app, page, problems, folder } = await start({ data: `out/offices-${language}`, size: [1700, 900], theme: fa ? 'dark' : 'light' });
  page.setDefaultTimeout(8000);
  const check = (name, good, more = '') => { console.log(good ? 'ok  ' : 'FAIL', language, name, good ? '' : JSON.stringify(more).slice(0, 500)); if (!good) failed++; };
  const size = (w, h) => app.evaluate(({ BrowserWindow }, [x, y]) => BrowserWindow.getAllWindows()[0].setContentSize(x, y), [w, h]);
  const shot = async (name, wide = [1700, 900], narrow = [760, 620]) => {
    for (const [kind, [w, h]] of [['full', wide], ['narrow', narrow]]) { await size(w, h); await page.waitForTimeout(500); await page.screenshot({ path: join(out, `${name}-${kind}-${language}.jpg`), type: 'jpeg', quality: 85 }); }
    await size(...wide); await page.waitForTimeout(300);
  };
  const state = () => page.evaluate(() => window.engine.state());
  const team = async (name) => { const now = await state(); return now.teams[now.projects.find((one) => one.name === name)?.id ?? 'none']; };
  const front = () => page.evaluate(() => [...window.officeDebug.office.world.actors.values()].filter((one) => one.role !== 'ceo').map((one) => [one.id, one.look.color, one.leaving]));
  const pick = (name) => app.evaluate(({ dialog }, path) => { process.getBuiltinModule('node:fs').mkdirSync(path, { recursive: true }); dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }); }, join(folder, name));
  try {
    await page.evaluate(async (chosen) => {
      const { engine } = window;
      await engine.setSettings({ language: chosen, welcomed: true });
      const { project } = await engine.addProject();
      const look = (color) => ({ color, antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false });
      const made = [];
      for (const [name, title, level, color, role] of chosen === 'fa' ? [['سارا', 'برنامه‌نویس', 'full', '#19b3a3', 'developer'], ['امید', 'بازبین', 'read', '#2f7fe0', 'reviewer']] : [['Sara', 'Developer', 'full', '#19b3a3', 'developer'], ['Omid', 'Reviewer', 'read', '#2f7fe0', 'reviewer']]) made.push((await engine.saveEmployee(project.id, { name, title, job: '', provider: 'fake', model: 'fake', effort: null, level, agreed: level === 'full', approver: 'ceo', extra: '', role, desk: null, look: look(color) })).id);
      await engine.setRoutes(project.id, [{ from: 'pm', to: made[0] }, { from: made[0], to: made[1], kind: 'pass', when: 'success' }]);
      await engine.saveNote({ projectId: project.id, text: chosen === 'fa' ? 'تست‌ها با make check اجرا می‌شوند.' : 'The checks run with make check.' });
      await engine.saveNote({ projectId: project.id, about: 'ceo', text: chosen === 'fa' ? 'گزارش آخر کوتاه باشد.' : 'Keep the final report short.' });
      await engine.newConversation(project.id, 'shop talk');
    }, language);
    await page.reload();
    await page.waitForFunction(() => window.officeDebug);
    await page.waitForTimeout(1200);
    const first = await team('shop'), sara = first.employees[1].id;

    // ---- a further project asks who works there
    await page.locator('.enter').click();
    if (!await page.locator('.side-list').count()) await page.locator('.chat [data-do=list]').click();
    await pick('garden');
    await page.locator('button', { hasText: say('افزودن پوشه', 'Add a folder') }).first().click();
    await page.waitForSelector('.who-works');
    check('the same team is chosen', await page.locator('.who-works input[type=radio]').first().isChecked());
    check('all three faces are there', (await page.locator('.who-works .faces > span').count()) === 3);
    check('full access is off', !(await page.locator('.who-works input[type=checkbox]').isChecked()));
    check('nothing was made yet', (await state()).projects.length === 1);
    await shot('1-who-works-there');
    await page.locator('[data-do=who]').click();
    await untilState(page, (s) => s.projects.length === 2);
    await page.waitForTimeout(700);
    const second = await team('garden');
    check('the team was copied with its lines', second.employees.length === 3 && second.routes.length === 2, second);
    check('full access was not', second.employees.find((one) => one.id === sara).level === 'trusted');
    check('nobody walks out or in', (await front()).every(([, , leaving]) => !leaving) && (await front()).length === 3, await front());
    check('the notes stayed in the shop', (await state()).notes.length === 2);

    // ---- the drawing of the project in front
    await page.locator('.menu button').nth(1).click();
    await page.waitForSelector('.node');
    await page.waitForTimeout(1800);
    const ids = Object.fromEntries((await state()).projects.map((one) => [one.name, one.id]));
    check('the title says whose drawing it is', (await page.locator('.drawnfor select').inputValue()) === ids.garden);
    await page.locator('.tag', { hasText: say('اگر خوب بود', 'if good') }).first().click();
    await page.keyboard.press('Delete');
    await page.waitForTimeout(400);
    check('a line taken away here', (await team('garden')).routes.length === 1);
    check('stays in the other', JSON.stringify((await team('shop')).routes) === JSON.stringify(first.routes));
    await shot('2-workflow-garden');
    await page.locator('.drawnfor select').selectOption(ids.shop);
    await page.waitForTimeout(700);
    check('choosing the other shows its lines', (await page.locator('.react-flow__edge').count()) >= 2);
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(300);
    check('undo here does not reach over', (await team('garden')).routes.length === 1 && (await team('shop')).routes.length === 2);
    await shot('3-workflow-shop');
    await page.locator('.drawnfor select').selectOption(ids.garden);
    await page.waitForTimeout(400);
    await page.locator('.drawnfor [data-do=take]').click();
    await page.waitForSelector('.who-works');
    await shot('4-take-over');
    await page.locator('[data-do=who]').click();
    await untilState(page, (s) => s.teams[s.projects.find((one) => one.name === 'garden').id].routes.length === 2);
    check('the team of the shop was taken over', true);
    await page.waitForTimeout(700);
    check('and nothing of the old team is left to undo', await page.locator('.tools button').first().isDisabled());
    // a step from before somebody left can still be undone, without them
    await page.locator('.tag', { hasText: say('اگر خوب بود', 'if good') }).first().click();
    await page.keyboard.press('Delete');
    await untilState(page, (s) => s.teams[s.projects.find((one) => one.name === 'garden').id].routes.length === 1);
    // by hand: past the window it would not hear of it, and the undo would reach for somebody who is gone
    await page.locator('.menu button').nth(1).click();
    await page.locator('.labels button', { hasText: (await team('garden')).employees.at(-1).title }).first().dispatchEvent('click');
    await page.locator('.person button', { hasText: say('حذف', 'Remove') }).click();
    await page.locator('.person .danger').click();
    await page.locator('.menu button').nth(1).click();
    await page.waitForSelector('.node');
    await page.waitForFunction(() => document.querySelectorAll('.node').length === 2);
    await page.keyboard.press('Control+z');
    await page.waitForFunction(() => document.querySelector('.tools button').disabled);
    // calls are answered in their order, so the undo is through after this one
    await state();
    await page.waitForTimeout(100);
    check('undo after somebody left says no fault', (await page.locator('.toast').count()) === 0 && (await team('garden')).routes.length === 1);
    // the whole team again for what follows
    await page.locator('.drawnfor [data-do=take]').click();
    await page.waitForSelector('.who-works');
    await page.locator('[data-do=who]').click();
    await untilState(page, (s) => s.teams[s.projects.find((one) => one.name === 'garden').id].routes.length === 2);
    await page.locator('.menu button').nth(1).click();

    // ---- the form
    await page.waitForTimeout(500);
    await page.locator('.labels button', { hasText: say('برنامه‌نویس', 'Developer') }).first().dispatchEvent('click');
    await page.waitForSelector('.person');
    await page.locator('.person button', { hasText: say('ویرایش', 'Edit') }).first().click();
    await page.waitForSelector('dialog');
    check('the form names the project', (await page.locator('dialog h2').first().textContent()).includes('garden'), await page.locator('dialog h2').first().textContent());
    await shot('5-form');
    await page.locator('dialog input').first().fill(say('مینا', 'Mina'));
    await page.locator('dialog footer .main').click();
    await untilState(page, (s) => s.teams[s.projects.find((one) => one.name === 'garden').id].employees[1].name !== s.teams[s.projects.find((one) => one.name === 'shop').id].employees[1].name);
    check('a new name here only', (await team('shop')).employees[1].name === first.employees[1].name);

    // ---- notes
    await openNotes(page);
    await page.waitForSelector('dialog .notes');
    check('no note of the shop here', (await page.locator('dialog .notes li').count()) === 0);
    await page.keyboard.press('Escape');
    await page.evaluate((id) => window.engine.saveNote({ projectId: id, about: 'ceo', text: document.documentElement.lang === 'fa' ? 'به من ساده و بدون اصطلاح فنی بنویسید.' : 'Write to me without technical words.' }), ids.garden);
    await openNotes(page);
    await page.waitForSelector('.everywhere input');
    await page.locator('.everywhere input').click();
    await untilState(page, (s) => s.notes.some((one) => !one.projectId));
    check('one switch makes a note count everywhere', true);
    await page.keyboard.press('Escape');
    await page.locator('.menu button').nth(1).click();
    await page.locator('.drawnfor select').selectOption(ids.shop);
    await page.locator('.menu button').nth(1).click();
    await page.waitForTimeout(400);
    await openNotes(page);
    await page.waitForSelector('dialog .notes li');
    check('the shop has its two and the shared one', (await page.locator('dialog .notes li').count()) === 3);
    const [title, under] = await page.evaluate(() => ['.titled span', 'small bdi'].map((one) => { const range = document.createRange(); range.selectNodeContents(document.querySelector(`.chat header ${one}`)); const { left, right } = range.getBoundingClientRect(); return document.documentElement.dir === 'rtl' ? right : left; }));
    check('the title and the project begin at the same edge', Math.abs(title - under) < 2, [title, under]);
    await shot('6-notes');
    await page.keyboard.press('Escape');

    // ---- what waits in the other project is seen, and its answer goes there
    await page.locator('.chat [data-do=close]').click();
    await page.evaluate(async (garden) => { const chat = await window.engine.newConversation(garden, 'garden talk'); await window.engine.sendToPm(chat.id, 'ask'); }, ids.garden);
    await untilState(page, (s) => s.questions.some((one) => one.answer === null));
    const card = page.locator('.doorway .card').first();
    await card.waitFor();
    check('the card says that it comes from the garden', (await card.textContent()).includes('garden'), await card.textContent());
    check('the project manager of the shop is free meanwhile', (await page.evaluate(() => window.officeDebug.office.world.actors.get('pm').activity)) === 'idle');
    await shot('7-waits-elsewhere');
    await card.locator('.main').click();
    await page.locator('.timeline .card button').first().waitFor();
    check('answering goes to the garden', (await page.locator('.chat header small').textContent()).includes('garden'));
    await page.locator('.timeline .card button').first().click();
    await untilState(page, (s) => s.questions.every((one) => one.answer !== null));
    const heard = await page.evaluate(async (garden) => { const now = await window.engine.state(); const said = async (id) => (await Promise.all(now.conversations.filter((one) => one.projectId === id).map((one) => window.engine.events({ conversationId: one.id })))).flat().length; return [await said(garden), await said(now.projects.find((one) => one.id !== garden).id)]; }, ids.garden);
    check('the answer went there, and nothing to the shop', heard[0] > 1 && heard[1] === 0, heard);
    await page.evaluate(() => window.engine.stopAll());
    check('no error in the window', !problems.length, problems);
  } catch (error) { check('ran to the end', false, error.message.slice(0, 700)); await page.screenshot({ path: join(out, `failed-${language}.png`) }).catch(() => {}); }
  await app.close();
}
for (const one of process.argv[3] ? [process.argv[3]] : ['fa', 'en']) await run(one);
process.exit(failed ? 1 : 0);
