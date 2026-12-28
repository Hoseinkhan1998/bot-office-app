// The PM proposes a team in the real window with the simulated team, in both languages: change one, leave one out, say yes, a task along
// the new lines, another proposal, no, desks full, something changed meanwhile, a restart. Usage: node scripts/hiring-check.mjs [folder for pictures]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { start, untilState } from './shell.mjs';

const [out] = process.argv.slice(2);
let failed = 0;
async function run(language) {
  const fa = language === 'fa';
  const say = (persian, english) => (fa ? persian : english);
  const check = (name, good, more = '') => { console.log(good ? 'ok  ' : 'FAIL', language, name, good ? '' : JSON.stringify(more)); if (!good) failed++; };
  const setup = { data: `out/hiring-check-${language}`, size: [1280, 860], theme: fa ? 'dark' : 'light' };
  let { app, page, problems } = await start(setup);
  const soon = async (name, test, arg, timeout = 15000) => check(name, await page.waitForFunction(test, arg, { timeout }).then(() => true, () => false));
  const state = () => page.evaluate(() => window.desk.state());
  const quiet = () => untilState(page, (s) => !s.works.length && !s.queue.length, 60000);
  const size = (w, h) => app.evaluate(({ BrowserWindow }, [x, y]) => BrowserWindow.getAllWindows()[0].setContentSize(x, y), [w, h]);
  const toEnd = () => page.evaluate(() => { const list = document.querySelector('.timeline'); list.scrollTop = list.scrollHeight; });
  /** The card beside the office, and with the chat over the whole window. `top` begins at the head of the card. */
  const shot = async (name, top = true) => {
    if (!out) return;
    mkdirSync(out, { recursive: true });
    for (const wide of [false, true]) {
      if (wide) await page.locator('.chat [data-do=full]').click();
      await page.waitForTimeout(600);
      if (top) await page.evaluate(() => document.querySelector('.offer')?.scrollIntoView({ block: 'start' })); else await toEnd();
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(out, `${name}-${language}-${wide ? 'full' : 'narrow'}.png`) });
    }
    await page.locator('.chat [data-do=full]').click();
    await page.waitForTimeout(300);
  };
  const ready = async () => { await page.waitForFunction(() => window.officeDebug); if (!(await page.locator('.composer').count())) await page.locator('.enter').click(); await page.waitForSelector('.composer'); await page.waitForTimeout(1500); };
  const write = async (words) => { await page.fill('.composer textarea', words); await page.press('.composer textarea', 'Enter'); };
  const card = page.locator('.offer');
  const inside = () => page.evaluate(() => { const list = document.querySelector('.timeline'); return list.scrollWidth <= list.clientWidth + 1 && [...document.querySelectorAll('.offer *')].every((one) => one.getBoundingClientRect().width <= list.clientWidth); });
  const hire = (names) => page.evaluate(async (all) => { for (const name of all) await window.desk.saveEmployee({ name, title: name, job: '', provider: 'fake', model: 'fake', effort: null, level: 'read', approver: 'ceo', extra: '', role: 'analyst', desk: null, look: { color: '#5566e0', antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false } }); }, names);
  const [one, two, three] = say(['سارا', 'امید', 'لنا'], ['Sara', 'Omid', 'Lena']);
  try {
    await page.evaluate(async (persian) => { await window.desk.setSettings({ welcomed: true, language: persian ? 'fa' : 'en' }); await window.desk.addProject(); }, fa);
    await page.reload();
    await ready();

    // ---- an ordinary message brings no proposal
    await write(say('سلام', 'hello'));
    await quiet();
    check('nothing is proposed unasked', (await state()).proposals.length === 0);

    // ---- asked
    await write(say('برای این پروژه یک تیم کوچک بچین', 'Build me a team for this project, hire who is needed'));
    await card.waitFor();
    await quiet();
    check('three are on the card and nobody is hired', (await card.locator('.people > li').count()) === 3 && (await state()).employees.length === 1);
    check('the button counts them', /[3۳]/.test(await card.locator('[data-do=hire]').textContent()), await card.locator('[data-do=hire]').textContent());
    check('the lines are sentences', (await card.locator('.meaning li').count()) === 2, await card.locator('.meaning').textContent());
    check('the list says it waits', (await state()).conversations[0].state === 'waits');
    check('nothing runs out of the column', await inside());
    await shot('open');
    await card.locator('summary').first().click();
    check('the whole job is there', (await card.locator('.job').first().textContent()).endsWith(say('دست نمی‌زند.', 'to others.')));
    await shot('unfolded');
    await card.locator('summary').first().click();

    // ---- change one
    await card.locator('.people > li').nth(2).locator('[data-do=change]').click();
    await page.waitForSelector('dialog #person');
    const levels = await page.locator('dialog #person select').evaluateAll((all) => all.flatMap((select) => [...select.options].map((option) => option.value)));
    check('full access is not in this form', levels.includes('read') && !levels.includes('full'), levels);
    await page.locator('dialog #person input').first().fill(say('نورا', 'Nora'));
    if (out) { await page.waitForTimeout(400); await page.screenshot({ path: join(out, `form-${language}.png`) }); }
    await page.locator('dialog button[type=submit]').click();
    await soon('the changed name is on the card, and the lines follow', (name) => !document.querySelector('dialog[open]') && document.querySelector('.offer .people > li:nth-child(3) b').textContent === name && document.querySelector('.offer .meaning').textContent.includes(name), say('نورا', 'Nora'));
    check('still nobody is hired', (await state()).employees.length === 1);
    await shot('changed');

    // ---- leave the reviewer out
    await card.locator('.people > li').nth(1).locator('[data-do=out]').click();
    await soon('who is left out leaves the lines too', (name) => document.querySelector('.offer li[data-out=true]') !== null && !document.querySelector('.offer .meaning').textContent.includes(name), two);
    check('the button counts two', /[2۲]/.test(await card.locator('[data-do=hire]').textContent()));
    await card.locator('.people > li').nth(1).locator('[data-do=back]').click();
    await soon('and comes back into them', (name) => document.querySelector('.offer .meaning').textContent.includes(name), two);

    // ---- a restart with the open card
    await app.close();
    ({ app, page, problems } = await start({ ...setup, fresh: false }));
    await ready();
    if (!(await page.locator('.offer').count())) { await page.locator('.chat [data-do=list]').first().click(); await page.locator('.chats .open').first().click(); }
    await page.waitForSelector('.offer');
    const again = page.locator('.offer');
    check('the open card is there after a restart, as it was left', (await again.locator('.people > li').nth(2).locator('b').first().textContent()) === say('نورا', 'Nora'));
    await again.locator('.people > li').nth(2).locator('[data-do=out]').click();
    await page.waitForSelector('.offer li[data-out=true]');

    // ---- yes, twice as fast as a hand can
    await again.locator('[data-do=hire]').evaluate((button) => { button.click(); button.click(); });
    await untilState(page, (s) => s.employees.length === 3);
    let now = await state();
    const idOf = (name) => now.employees.find((who) => who.name === name)?.id;
    check('exactly the two are here, with their line', now.employees.length === 3 && now.routes.length === 2 && now.routes.some((line) => line.from === idOf(one) && line.to === idOf(two) && line.kind === 'pass'), now.routes);
    check('each has a desk', new Set(now.employees.map((who) => who.desk)).size === 3);
    await soon('they come in through the door', (id) => window.officeDebug.office.world.actors.get(id)?.arriving === true, idOf(one));
    await page.waitForSelector('.offered[data-status=hired]');
    check('the card became a quiet record', (await page.locator('.offer').count()) === 0 && (await page.locator('.offered .faces span').count()) === 2);
    await quiet();
    await soon('the PM says that they are here', (words) => [...document.querySelectorAll('.flow article.pm')].at(-1)?.textContent.includes(words), say('تیم آماده است', 'The team is here'));
    await page.waitForFunction((id) => window.officeDebug.office.world.actors.get(id)?.arriving !== true, idOf(two), { timeout: 60000 });
    await toEnd();
    await shot('decided', false);

    // ---- work along the new lines
    await write(say('طبق خط یک یادداشت بنویس', 'write a note in a flow'));
    await untilState(page, (s) => s.tasks.length === 2 && s.tasks.every((task) => task.status === 'accepted'), 60000);
    now = await state();
    check('the work went from one to the other', now.tasks.map((task) => task.to).join() === [idOf(one), idOf(two)].join() && now.tasks[1].via !== undefined, now.tasks.map((task) => task.to));
    await quiet();

    // ---- another proposal, then no
    await write(say('سه نفر دیگر استخدام کن', 'hire three more'));
    await page.waitForSelector('.offer');
    await quiet();
    await page.locator('.offer [data-do=other]').click();
    await page.locator('.offer textarea').press('Escape');
    check('Esc closes only the field', (await page.locator('.offer textarea').count()) === 0 && (await page.locator('.offer').count()) === 1);
    await page.locator('.offer [data-do=other]').click();
    await page.locator('.offer textarea').fill(say('فقط یک نفر استخدام کن', 'hire only one'));
    await page.locator('.offer form button[type=submit]').click();
    await soon('the wish stands in the talk and a new card came', () => document.querySelector('.offered[data-status=another]') !== null && document.querySelectorAll('.offer .people > li').length === 1);
    await quiet();
    await page.locator('.offer [data-do=no]').click();
    await page.waitForSelector('.offered[data-status=refused]');
    await quiet();
    check('after a no nobody came and nothing is asked again', (await state()).employees.length === 3 && (await page.locator('.offer').count()) === 0);

    // ---- a long job, and desks that were taken meanwhile
    await write(say('سه نفر با شرح کار بلند استخدام کن', 'hire three with a long job'));
    await page.waitForSelector('.offer');
    await quiet();
    check('a long job is named', (await page.locator('.offer .people .warn').count()) === 1);
    await hire(['Zed', 'Yan']);
    await page.locator('.offer [data-do=hire]').click();
    await page.waitForSelector('.offer > .warn');
    check('desks full: nobody came, and the card says why', (await state()).employees.length === 5 && /[2۲]/.test(await page.locator('.offer > .warn').textContent()), await page.locator('.offer > .warn').textContent());
    check('nothing runs out of the column', await inside());
    await shot('desks-full');
    await page.locator('.offer .people > li').nth(2).locator('[data-do=out]').click();
    await soon('leaving one out repairs it', () => document.querySelector('.offer > .warn') === null);
    await page.locator('.offer [data-do=hire]').click();
    await untilState(page, (s) => s.employees.length === 7);
    await quiet();
    await write(say('یک نفر استخدام کن', 'hire one'));
    await quiet();
    await page.waitForTimeout(500);
    check('with every desk taken the PM only says so', (await page.locator('.offer').count()) === 0 && (await page.evaluate(() => [...document.querySelectorAll('.flow article.pm')].at(-1).textContent)).includes(say('پر است', 'desks are taken')));

    // ---- the smallest window
    await size(880, 640);
    await page.waitForTimeout(700);
    check('no error in the window', problems.length === 0, problems);
  } catch (error) { check('went through', false, String(error)); await page.screenshot({ path: `out/hiring-check-${language}.png` }).catch(() => {}); } finally { await app.close(); }
}
for (const language of ['fa', 'en']) await run(language);
console.log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
