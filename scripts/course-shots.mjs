// Pictures of the steps, thoughts and actions (simulated team): running, three at once, folded, opened, stopped.
// Usage: node scripts/course-shots.mjs [folder]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { start, untilState } from './shell.mjs';

const out = process.argv[2] ?? 'out/course-shots';
mkdirSync(out, { recursive: true });
const look = { color: '#19b3a3', antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false };
for (const [language, theme, size, chat] of [['fa', 'dark', [1440, 900], 'beside'], ['en', 'light', [1440, 900], 'beside'], ['fa', 'dark', [1440, 900], 'full'], ['en', 'light', [1440, 900], 'full']]) {
  const fa = language === 'fa';
  const { app, page, work, problems } = await start({ data: `out/course-${language}-${chat}`, size, theme });
  const shot = (name) => page.screenshot({ path: join(out, `${name}-${language}-${chat === 'full' ? 'full' : 'narrow'}.png`) });
  try {
    for (const name of ['shop.js', 'teas.js', 'index.html']) writeFileSync(join(work, name), '\n');
    await page.evaluate(async ({ language, look, fa, chat }) => {
      const { desk: engine } = window;
      await engine.setSettings({ welcomed: true, language });
      const project = await engine.addProject();
      await engine.newConversation(project.id, fa ? 'فروشگاه چای' : 'Tea shop');
      const made = [];
      for (const [name, title, level, role] of [[fa ? 'سارا' : 'Sara', fa ? 'برنامه‌نویس' : 'Developer', 'trusted', 'developer'], [fa ? 'امیر' : 'Amir', fa ? 'بازبین' : 'Reviewer', 'read', 'reviewer'], [fa ? 'لیلا' : 'Leila', fa ? 'پژوهشگر' : 'Researcher', 'read', 'researcher']])
        made.push(await engine.saveEmployee({ name, title, job: '', provider: 'fake', model: 'fake', effort: null, level, approver: 'ceo', extra: '', role, desk: null, look }));
      await engine.setRoutes(made.map((one) => ({ from: 'pm', to: one.id })));
      sessionStorage.setItem('kept', JSON.stringify({ chat }));
      window.sara = made[0].id;
    }, { language, look, fa, chat });
    await page.reload();
    await page.waitForSelector('.composer');
    // the scene is built in the first seconds, and the window does not draw meanwhile
    await page.waitForFunction(() => window.officeDebug);
    await page.waitForTimeout(4000);
    const send = (to, words) => page.evaluate(async ([to, words]) => { const { desk: engine } = window; const state = await engine.state(); await engine.send(state.conversations[0].id, to ?? state.employees.find((one) => one.id !== 'pm').id, words); }, [to, words]);
    await send(null, fa ? 'یک یادداشت برای قیمت‌ها بنویس، با قدم' : 'Write a note about the prices, in steps');
    await page.waitForSelector('.todo [data-state="done"]');
    await page.waitForTimeout(2600);
    await shot('running');
    await untilState(page, (s) => s.approvals.length > 0 || !s.works.length);
    await page.evaluate(async () => { const { desk: engine } = window; for (const one of (await engine.state()).approvals) await engine.answerApproval(one.id, 'task'); });
    await untilState(page, (s) => !s.works.length);
    await page.waitForTimeout(800);
    await shot('folded');
    await page.click('.facts-seen > summary');
    await page.waitForSelector('.facts-seen .todo');
    await page.waitForTimeout(400);
    await shot('opened');
    await page.click('.facts-seen > summary');
    await send('pm', fa ? 'سه نفر با هم کار کنند، با قدم، آهسته' : 'three people at once, in steps, slow');
    await untilState(page, (s) => s.works.filter((one) => one.employeeId !== 'pm').length === 3, 40000);
    await page.waitForTimeout(4000);
    await shot('three');
    await page.evaluate(async () => { const { desk: engine } = window; await engine.stopAll((await engine.state()).conversations[0].id); });
    await untilState(page, (s) => !s.works.length);
    await page.waitForTimeout(900);
    await shot('stopped');
    if (problems.length) console.log(problems);
  } catch (error) { console.log('FAIL', language, chat, error.message.slice(0, 400)); await shot('failed'); }
  await app.close();
}
