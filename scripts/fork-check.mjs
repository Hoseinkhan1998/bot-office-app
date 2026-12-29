// A chat is forked in the real window with the simulated team, in both languages: at the end, in the middle, while the source works,
// a fork of a fork, a restart. Usage: node scripts/fork-check.mjs [folder for pictures [full]]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { start, untilState } from './shell.mjs';

const [out, wide] = process.argv.slice(2);
let failed = 0;
async function run(language) {
  const fa = language === 'fa';
  const say = (persian, english) => (fa ? persian : english);
  const check = (name, good, more = '') => { console.log(good ? 'ok  ' : 'FAIL', language, name, good ? '' : more); if (!good) failed++; };
  const setup = { data: `out/fork-check-${language}`, size: [1280, 800], theme: fa ? 'dark' : 'light' };
  let { app, page, work, problems } = await start(setup);
  const soon = async (name, test, arg, timeout = 15000) => check(name, await page.waitForFunction(test, arg, { timeout }).then(() => true, () => false));
  const shot = async (name) => { if (out) { mkdirSync(out, { recursive: true }); await page.waitForTimeout(400); await page.screenshot({ path: join(out, `${name}-${language}-${wide ? 'full' : 'narrow'}.png`) }); } };
  const state = () => page.evaluate(() => window.desk.state());
  const quiet = () => untilState(page, (s) => !s.works.length && !s.queue.length, 60000);
  const send = (id, to, words) => page.evaluate(async ([id, to, words]) => { const now = await window.desk.state(); await window.desk.send(id, to === 'pm' ? 'pm' : now.employees.find((one) => one.id !== 'pm').id, words); }, [id, to, words]);
  const shown = () => page.evaluate(() => [...document.querySelectorAll('.flow article')].map((one) => one.className + ':' + (one.querySelector(':scope > p, :scope > .rich')?.textContent ?? one.textContent)));
  const ready = async () => {
    await page.waitForFunction(() => window.officeDebug);
    if (!(await page.locator('.composer').count())) await page.locator('.enter').click();
    await page.waitForSelector('.composer');
    if (wide) await page.locator('.chat [data-do=full]').click();
    await page.waitForTimeout(3000);
  };
  const open = async (title) => { await list(); await page.locator('.chats .open', { has: page.locator(`span:text-is("${title}")`) }).click(); await page.waitForTimeout(500); };
  const more = async (title) => { await list(); const row = page.locator('.chats li', { has: page.locator(`span:text-is("${title}")`) }); await row.hover(); return row.locator('.quiet'); };
  const list = async () => { if (!(await page.locator('.chats').count())) { await page.locator('.chat [data-do=list]').first().click(); await page.waitForSelector('.chats'); } };
  try {
    mkdirSync(work, { recursive: true });
    writeFileSync(join(work, 'shop.js'), '\n');
    const first = await page.evaluate(async (persian) => {
      const { desk: engine } = window;
      await engine.setSettings({ welcomed: true, language: persian ? 'fa' : 'en' });
      const project = await engine.addProject();
      const look = { color: '#19b3a3', antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false };
      const sara = await engine.saveEmployee({ name: 'Sara', title: 'Sara', job: '', provider: 'fake', model: 'fake', effort: null, level: 'trusted', approver: 'ceo', extra: '', role: 'developer', desk: null, look });
      await engine.setRoutes([{ from: 'pm', to: sara.id }]);
      return (await engine.newConversation(project.id, 'tea')).id;
    }, fa);
    await page.reload();
    await ready();
    await list();
    await open('tea');
    await send(first, 'pm', say('یک یادداشت بنویس', 'write a note'));
    await quiet();
    await send(first, 'sara', say('عنوان را عوض کن', 'change the title'));
    await quiet();
    await soon('the source stands there', () => document.querySelectorAll('.flow .pm').length >= 3 && document.querySelector('.flow .step') !== null);
    const before = await shown(), tasks = (await page.evaluate(() => window.desk.tasks())).length;

    // ---- at the end, from the list
    await (await more('tea')).click();
    await soon('the menu has it', (word) => [...document.querySelectorAll('.little [role=menuitem]')].some((one) => one.textContent === word), say('فورک', 'Fork'));
    await shot('menu');
    await page.locator('.little [data-do=fork]').press('Enter');
    await soon('the fork is open, with its line at the end', () => document.querySelector('.flow .entry:last-of-type .forked') !== null && (document.querySelector('.chat h2')?.textContent ?? '').includes('tea (2)'));
    await soon('the box is ready', () => document.activeElement?.matches('.composer textarea'));
    check('every word is there', JSON.stringify(await shown()) === JSON.stringify(before), JSON.stringify([await shown(), before]));
    check('and the card of the task with its report', (await page.locator('.flow .step .row').count()) === 1 && (await page.locator('.flow .backwards').count()) === 2, `${await page.locator('.flow .step .row').count()} ${await page.locator('.flow .backwards').count()}`);
    check('and the folded courses', (await page.locator('.flow .facts-seen').count()) >= 1);
    check('nobody began to work', (await state()).works.length === 0);
    check('no task is counted twice', (await page.evaluate(() => window.desk.tasks())).length === tasks);
    check('nothing widens the chat', await page.evaluate(() => { const box = document.querySelector('.timeline'); return box.scrollWidth <= box.clientWidth + 1; }));
    await shot('fork');

    // ---- the two are strangers, and the memory went along
    const second = (await state()).conversations.find((one) => one.title === 'tea (2)').id;
    await page.locator('.composer textarea').fill(say('قبل از این چه نوشتم؟', 'what did I write before?'));
    await page.keyboard.press('Enter');
    await soon('she knows what was said in the source', (word) => [...document.querySelectorAll('.flow .pm')].at(-1)?.textContent.includes(word), say('عنوان را عوض کن', 'change the title'));
    await quiet();
    await page.locator('.forked button').click();
    await soon('the line leads back to the source', () => document.querySelector('.chat h2')?.textContent === 'tea');
    check('which has nothing new', JSON.stringify(await shown()) === JSON.stringify(before));

    // ---- in the middle, while the source works
    await send(first, 'sara', say('آهسته', 'slow, please'));
    await untilState(page, (s) => s.works.length > 0);
    const answer = page.locator('.flow .pm').first();
    await answer.hover();
    await shot('here');
    await answer.locator('[data-do=fork]').click();
    await soon('a fork from the first answer', () => (document.querySelector('.chat h2')?.textContent ?? '').includes('tea (3)') && document.querySelector('.forked') !== null);
    check('with nothing that came later', (await shown()).length === 2, JSON.stringify(await shown()));
    check('the source goes on', (await state()).works.some((one) => one.conversationId === first));
    check('nothing of it is seen here', (await page.locator('.live').count()) === 0);
    await page.evaluate(() => window.desk.stopAll());
    await quiet();

    // ---- a fork of a fork
    await open('tea (2)');
    await page.locator('.flow .pm').last().hover();
    await page.locator('.flow .pm').last().locator('[data-do=fork]').click();
    await soon('a fork of the fork has one line only', () => (document.querySelector('.chat h2')?.textContent ?? '').includes('tea (4)') && document.querySelectorAll('.forked').length === 1);
    check('and both parts', (await shown()).length === before.length + 2);

    // ---- one alone is renamed and put away
    await page.evaluate((id) => window.desk.changeConversation(id, { title: 'other', archived: true }), second);
    const after = (await state()).conversations;
    check('names and the archive are of one alone', after.find((one) => one.id === first).title === 'tea' && !after.find((one) => one.id === first).archived);

    // ---- a chat without an answer
    await page.evaluate(async () => { const { desk: engine } = window; const [project] = (await engine.state()).projects; await engine.newConversation(project.id, 'empty'); });
    // made past the window, which reads again only after what it did itself
    await page.reload();
    await ready();
    await (await more('empty')).click();
    await page.locator('.little [data-do=fork]').click();
    await soon('says why there is nothing to fork', (word) => document.body.textContent.includes(word), say('هنوز جواب تمام‌شده‌ای نیست', 'There is no finished answer'));

    // ---- a restart
    await app.close();
    ({ app, page, problems } = await start({ ...setup, fresh: false }));
    await ready();
    await list();
    // it went into the archive with the one it lies under
    await page.locator('.chats summary').click();
    await open('tea (4)');
    await soon('after a restart it is all there', (many) => document.querySelectorAll('.flow article').length === many && document.querySelector('.forked') !== null, before.length + 2);
    await page.setViewportSize?.({ width: 1280, height: 800 }).catch(() => {});
    check('no errors', problems.length === 0, problems.join('\n'));
  } catch (error) { check('the run', false, error.stack); await page.screenshot({ path: `out/fork-check-${language}.png` }).catch(() => {}); } finally { await app.close(); }
}
await Promise.all(['fa', 'en'].map(run));
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
