// The list of steps, the thoughts and the actions in the real window with the simulated team, in both languages:
// one alone, a long course, three at once, a stop in the middle, a restart, folded and opened. Usage: node scripts/course-check.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { start, untilState } from './shell.mjs';

let failed = 0;
async function run(language) {
  const fa = language === 'fa';
  const say = (persian, english) => (fa ? persian : english);
  const check = (name, good, more = '') => { console.log(good ? 'ok  ' : 'FAIL', language, name, good ? '' : more); if (!good) failed++; };
  const setup = { data: `out/course-check-${language}`, size: [1280, 800], theme: fa ? 'dark' : 'light' };
  let { app, page, work, problems } = await start(setup);
  const soon = async (name, test, arg, timeout = 15000) => check(name, await page.waitForFunction(test, arg, { timeout }).then(() => true, () => false));
  const states = () => page.evaluate(() => [...document.querySelectorAll('.lively .todo')].map((one) => [...one.children].map((li) => li.dataset.state).join()));
  const send = (to, words) => page.evaluate(async ([to, words]) => { const { engine } = window; const state = await engine.state(); await engine.send(state.conversations[0].id, to === 'pm' ? 'pm' : state.employees.find((one) => one.id !== 'pm').id, words); }, [to, words]);
  const narrow = () => page.evaluate(() => { const box = document.querySelector('.flow').parentElement; return box.scrollWidth <= box.clientWidth + 1; });
  try {
    mkdirSync(work, { recursive: true });
    for (const name of ['shop.js', 'teas.js', 'index.html']) writeFileSync(join(work, name), '\n');
    await page.evaluate(async (persian) => {
      const { engine } = window;
      await engine.setSettings({ welcomed: true, language: persian ? 'fa' : 'en' });
      const project = await engine.addProject();
      await engine.newConversation(project.id, 'steps');
      const look = { color: '#19b3a3', antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false };
      const made = [];
      for (const [name, level] of [['Sara', 'trusted'], ['Amir', 'read'], ['Leila', 'read']]) made.push(await engine.saveEmployee({ name, title: name, job: '', provider: 'fake', model: 'fake', effort: null, level, approver: 'ceo', extra: '', role: 'developer', desk: null, projects: null, look }));
      await engine.setRoutes(made.map((one) => ({ from: 'pm', to: one.id })));
    }, fa);
    await page.reload();
    await page.waitForFunction(() => window.officeDebug);
    if (!(await page.locator('.composer').count())) await page.locator('.enter').click();
    await page.waitForSelector('.composer');
    // the scene is built in the first seconds, and the window does not draw meanwhile
    await page.waitForFunction(() => window.officeDebug);
    await page.waitForTimeout(4000);

    // ---- one alone
    await send('sara', say('با قدم', 'in steps'));
    await soon('the list is there before the first action', () => document.querySelectorAll('.lively .todo li').length === 4 && !document.querySelector('.lively .act'));
    await soon('thoughts come word by word', () => /\S/.test(document.querySelector('.course .thought')?.textContent ?? ''));
    await soon('a step is ticked, the next one is now', () => [...document.querySelectorAll('.lively .todo li')].map((one) => one.dataset.state).join() === 'done,now,open,open');
    check('the line says the step', (await page.locator('.live .doing').innerText()).includes(say('نوشتن یادداشت', 'Write the note')));
    check('the tick is said politely, the thoughts are not', await page.evaluate(() => document.querySelector('.lively [role=status]').textContent.length > 4 && document.querySelector('.course').getAttribute('aria-live') === 'off'));
    await soon('three files are one line', (word) => [...document.querySelectorAll('.course details.act')].some((one) => one.textContent.includes(word)), say('۳ فایل خواند', '3 files read'));
    await page.locator('.course details.act').first().locator('summary').click();
    check('a click names them', (await page.locator('.course details.act').first().locator('li').allInnerTexts()).join().includes('teas.js'));
    await page.locator('.unfold').click();
    check('it folds, the list stays', (await page.locator('.lively .course').count()) === 0 && (await page.locator('.lively .todo').count()) === 1);
    await page.waitForTimeout(700);
    check('and stays folded while it goes on', (await page.locator('.lively .course').count()) === 0);
    await untilState(page, (s) => !s.works.length);
    await soon('one line under the answer', () => document.querySelectorAll('.facts-seen').length === 1 && !document.querySelector('.lively'));
    const line = await page.locator('.facts-seen > summary').innerText();
    check('it has time, steps, files and commands', [say('۴ از ۴ قدم', '4 of 4 steps'), say('۱ فایل', '1 file'), say('۲ دستور', '2 commands')].every((one) => line.includes(one)), line);
    await page.locator('.facts-seen > summary').click();
    await soon('a click opens everything', () => document.querySelectorAll('.facts-seen .todo [data-state=done]').length === 4 && document.querySelectorAll('.facts-seen .course .act').length === 4 && document.querySelector('.facts-seen .files, .facts-seen .diff'));
    const line1 = () => page.evaluate(() => { const box = document.querySelector('.timeline').getBoundingClientRect(), one = document.querySelector('.facts-seen > summary').getBoundingClientRect(); return one.top >= box.top - 1 && one.bottom <= box.bottom + 1; });
    await page.waitForTimeout(400);
    check('and its first line stays in sight', await line1());
    check('a failed command is seen as failed', (await page.locator('.facts-seen .course [data-bad]').count()) === 1);
    check('the remark is there and the answer is not there again', await page.evaluate(() => { const all = document.querySelector('.facts-seen .course').textContent; return document.querySelectorAll('.facts-seen .course .remark').length === 1 && !all.includes('note.md`') && !all.includes(document.querySelector('article.pm:last-of-type .rich')?.textContent ?? '#'); }));
    check('commands are left to right', await page.evaluate(() => getComputedStyle(document.querySelector('.course .act code')).direction === 'ltr'));
    check('nothing widens the chat', await narrow());
    await page.locator('.facts-seen > summary').click();

    await page.waitForTimeout(300);
    // ---- a long one: the view follows only a reader at the end
    await send('sara', say('با قدم، بلند، آهسته', 'long and slow, in steps'));
    await soon('a long course has its own height', () => { const box = document.querySelector('.lively .course'); return box && box.scrollHeight > box.clientHeight + 300; }, null, 60000);
    const at = () => page.evaluate(() => { const box = document.querySelector('.lively .course'); return [Math.round(box.scrollHeight - box.scrollTop - box.clientHeight), Math.round(box.scrollTop), box.scrollHeight]; });
    check('it is at its end', (await at())[0] < 30, String(await at()));
    check('and the talk went along after the fold was closed', await page.evaluate(() => { const box = document.querySelector('.timeline'); return box.scrollHeight - box.scrollTop - box.clientHeight < 60; }));
    await page.evaluate(() => { document.querySelector('.lively .course').scrollTop = 60; });
    await page.waitForTimeout(300);
    const [, top, height] = await at();
    await page.waitForFunction((was) => document.querySelector('.lively .course').scrollHeight > was + 40, height, { timeout: 20000 });
    check('a reader further up is left alone', Math.abs((await at())[1] - top) < 3, String(await at()));

    // ---- stopped in the middle
    await page.locator('.live button[aria-label]').last().click();
    await untilState(page, (s) => !s.works.length);
    await soon('the list of stopped work stays, with its open steps', (word) => [...document.querySelectorAll('.flow > .working, .flow .working')].some((one) => one.querySelector('[data-state=now]') && one.querySelectorAll('[data-state=open]').length === 2 && one.textContent.includes(word)), say('متوقف شد', 'stopped here'));

    // ---- three at once
    await send('pm', say('سه نفر با هم، با قدم، آهسته', 'three people, in steps, slow'));
    await untilState(page, (s) => s.works.filter((one) => one.employeeId !== 'pm').length === 3, 40000);
    await soon('three lists, each under its name, and the courses folded', () => document.querySelectorAll('.lively .todo').length === 3 && !document.querySelector('.lively .course'));
    check('nobody has another one\'s steps', new Set(await states()).size >= 1 && (await page.locator('.lively .live b').allInnerTexts()).join() === 'Sara,Amir,Leila', (await page.locator('.lively .live b').allInnerTexts()).join());
    await page.locator('.unfold').first().click();
    check('one of them opens alone', (await page.locator('.lively .course').count()) === 1);
    check('nothing widens the chat with three', await narrow());
    const before = await page.evaluate(async () => { const { engine } = window; const all = await engine.courses((await engine.state()).conversations[0].id); return all.length; });

    // ---- the app is closed in the middle, and everything is there again
    await untilState(page, (s) => s.works.length === 3);
    await page.waitForTimeout(3000);
    await app.close();
    ({ app, page, problems } = await start({ ...setup, fresh: false }));
    await untilState(page, (s) => s.tasks.length >= 3);
    if (!(await page.locator('.composer').count())) await page.locator('.enter').click();
    await soon('after a restart the broken lists are there', (word) => [...document.querySelectorAll('.flow .working')].filter((one) => one.textContent.includes(word)).length === 3, say('بسته شد', 'was closed here'));
    check('and all courses', (await page.evaluate(async () => (await window.engine.courses((await window.engine.state()).conversations[0].id)).length)) >= before);
    await page.locator('.facts-seen > summary').first().click();
    await soon('with their parts', () => document.querySelectorAll('.facts-seen .course .thought').length >= 3);

    // ---- under Reports
    await page.locator('.flow .step button', { hasText: say('گزارش', 'Report') }).first().click();
    await page.locator('.report .facts-seen > summary').first().click();
    await soon('the report has the same course', () => document.querySelectorAll('.report .todo li').length > 2 && document.querySelector('.report .course'));
    await page.screenshot({ path: `out/course-report-${language}.png` });
    check('no errors in the window', problems.length === 0, problems.join(' | ').slice(0, 400));
  } catch (error) {
    check('ran to the end', false, error.message.slice(0, 700));
    await page.screenshot({ path: `out/course-${language}-failed.png` }).catch(() => {});
  }
  await app.close().catch(() => {});
}
await Promise.all([run('fa'), run('en')]);
console.log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
