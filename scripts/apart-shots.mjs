// Two writers at once with the simulated team, checked and pictured in both languages: work beside each other, a clash and its way back,
// work left behind in its copy, throwing it away, and a project where people take turns.
// Usage: node scripts/apart-shots.mjs [folder]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { start, untilState } from './shell.mjs';

const out = process.argv[2] ?? 'docs/progress/08';
mkdirSync(out, { recursive: true });
let failed = 0;

async function run(language) {
  const fa = language === 'fa';
  const { app, page, problems, work } = await start({ data: `out/apart-${language}`, size: [1600, 900] });
  const check = (name, good, more = '') => { console.log(good ? 'ok  ' : 'FAIL', language, name, good ? '' : more); if (!good) failed++; };
  const shot = (name) => page.screenshot({ path: join(out, `${name}-${language}.jpg`), type: 'jpeg', quality: 84 });
  const say = (words) => page.evaluate(async (text) => { const { conversations } = await window.engine.state(); await window.engine.sendToPm(conversations[0].id, text); }, words);
  const state = () => page.evaluate(() => window.engine.state());
  const ready = async () => { await page.waitForFunction(() => window.officeDebug); await page.waitForTimeout(1200); };
  try {
    execFileSync('git', ['init', '-q'], { cwd: work });
    writeFileSync(join(work, 'note.md'), '# Note\n\nempty\n');
    await page.evaluate(async (chosen) => {
      await window.engine.setSettings({ language: chosen, welcomed: true });
      const project = await window.engine.addProject();
      await window.engine.newConversation(project.id, '');
    }, language);
    await page.reload();
    await ready();
    const names = fa ? [['سارا', 'developer', 'برنامه‌نویس'], ['امیر', 'writer', 'نویسنده']] : [['Sara', 'developer', 'Developer'], ['Amir', 'writer', 'Writer']];
    await page.evaluate(async (people) => {
      const made = [];
      for (const [i, [name, role, title]] of people.entries()) made.push((await window.engine.saveEmployee({ name, title, job: '', provider: 'fake', model: 'fake', effort: null, level: 'ask', approver: 'ceo', extra: '', role, desk: null, projects: null, look: { color: ['#19b3a3', '#f5871f'][i], antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false } })).id);
      await window.engine.setRoutes(made.map((to) => ({ from: 'pm', to, together: true })));
    }, names);
    await page.reload();
    await ready();
    await page.locator('.menu button').nth(1).click();
    await page.waitForSelector('.node');
    await page.waitForTimeout(1500);

    await say(fa ? 'کنار هم یک یادداشت بنویسید' : 'write a note beside each other');
    await untilState(page, (s) => s.tasks.length === 2 && s.tasks.every((one) => one.apart?.state === 'separate'));
    await page.waitForTimeout(400);
    const both = (await state()).employees.filter((one) => one.taskId).length;
    check('two people write at once', both === 2, String(both));
    await shot('1-working-separately');
    await untilState(page, (s) => s.tasks.every((one) => one.status === 'accepted'));
    check('both notes are in the project', names.every(([name]) => existsSync(join(work, `note-1-${name}.md`))));
    await page.waitForTimeout(300);
    await shot('2-joined');

    await say(fa ? 'با تداخل' : 'now with a clash');
    await untilState(page, (s) => s.tasks[3]?.apart?.clashes?.length === 1);
    await page.waitForTimeout(400);
    check('the project has only one side', readFileSync(join(work, 'note.md'), 'utf8') === `# Note\n\n${names[0][0]}\n`, readFileSync(join(work, 'note.md'), 'utf8'));
    await shot('3-clash-on-the-line');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(1500);
    await page.locator('.enter').click();
    await untilState(page, (s) => s.tasks[3]?.status === 'accepted');
    check('both sides are in the project in the end', readFileSync(join(work, 'note.md'), 'utf8').includes('both'));
    await page.waitForTimeout(800);
    await shot('4-chat-after-a-clash');

    await say(fa ? 'کنار هم دوباره' : 'beside each other again');
    await untilState(page, (s) => s.tasks.length === 6 && s.tasks.slice(4).every((one) => one.apart?.state === 'separate'));
    await page.evaluate(() => window.engine.stopAll());
    await untilState(page, (s) => s.tasks[5].apart?.state === 'kept');
    await page.waitForTimeout(500);
    await page.locator('.apart[data-state=kept] button.text').last().click();
    await page.waitForTimeout(300);
    await shot('5-throw-away');
    await page.locator('.apart .danger').click();
    await untilState(page, (s) => s.tasks.some((one) => one.apart?.state === 'lost'));
    check('work can be thrown away after a question', true);
    await page.locator('.step button.text', { hasText: fa ? 'گزارش' : 'Report' }).nth(3).click();
    await page.waitForTimeout(700);
    await shot('6-report-after-a-clash');
    await page.keyboard.press('Escape');

    // the same office with a project that keeps large files with Git LFS
    writeFileSync(join(work, '.gitattributes'), '*.psd filter=lfs\n');
    await page.reload();
    await ready();
    await page.locator('.menu button').nth(1).click();
    await page.waitForSelector('.node');
    await page.waitForTimeout(1800);
    await shot('7-one-after-the-other');
  } catch (error) { check(error.message.slice(0, 500), false); await shot('failed'); }
  check('no error in the window', problems.length === 0, problems.join('\n'));
  await app.close();
}
await Promise.all(['en', 'fa'].map(run));
process.exit(failed ? 1 : 0);
