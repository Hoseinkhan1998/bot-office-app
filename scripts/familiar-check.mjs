// The message box with everything it carries, in both languages: files, folders, names of files, skills, a plan first, taking back, drafts.
// Usage: node scripts/familiar-check.mjs [folder for the pictures]
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { faults } from './contrast.mjs';
import { start, untilState } from './shell.mjs';

const folder = resolve(process.argv[2] ?? 'out/familiar-pictures');
mkdirSync(folder, { recursive: true });
let bad = 0;
const put = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };

for (const [language, theme] of [['fa', 'light'], ['en', 'dark']]) {
  const fa = language === 'fa';
  const check = (what, fine, seen = '') => { if (!fine) bad++; console.log(fine ? 'ok  ' : 'BAD ', language, what, fine ? '' : JSON.stringify(seen)); };
  const data = resolve(`out/familiar-${language}`);
  const { app, page, problems, work } = await start({ data, size: [1366, 768], theme });
  try {
    const home = join(data, 'home');
    const skill = (root, name, about) => put(join(root, name, 'SKILL.md'), `---\nname: ${name}\ndescription: ${about}\n---\n\n# ${name}\n\n1. Read the page first.\n2. Change one thing at a time.\n`);
    skill(join(home, '.claude/skills'), 'clear-writing', 'Rewrites texts of a shop so that customers understand them at once');
    skill(join(home, '.codex/skills'), 'clear-writing', 'Rewrites texts of a shop so that customers understand them at once');
    skill(join(home, '.codex/skills'), 'price-lists', 'Builds price lists that stay readable on a phone');
    skill(join(home, '.agents/skills'), 'tea-photos', 'Cuts and names pictures of products');
    put(join(home, '.agents/skills/empty/SKILL.md'), '');
    skill(join(work, '.agents/skills'), 'shop-rules', 'How this shop writes prices');
    for (const one of ['index.html', 'src/price.js', 'src/cart/total.js', 'docs/our plan.md']) put(join(work, one), 'x\n');
    put(join(work, 'title.txt'), 'Before\n');
    const other = join(data, 'brand'); put(join(other, 'colours.txt'), 'teal');
    const big = join(data, 'offer.pdf'); put(big, `%PDF${'x'.repeat(300_000)}`);

    const state = () => page.evaluate(() => window.engine.state());
    await page.evaluate(async (lang) => {
      await window.engine.setSettings({ language: lang, welcomed: true });
      await window.engine.addProject();
      const models = await window.engine.models('fake');
      await window.engine.saveEmployee({ name: lang === 'fa' ? 'سارا' : 'Sara', title: lang === 'fa' ? 'برنامه‌نویس' : 'Developer', job: '', provider: 'fake', model: models[0].id, effort: null, level: 'full', approver: 'ceo', extra: '', role: 'developer', desk: 'desk-1' }).catch(() => {});
    }, language);
    await page.reload();
    await page.waitForFunction(() => window.officeDebug, null, { timeout: 30000 });
    let now = await state();
    const sara = now.employees.find((one) => one.id !== 'pm');
    check('Sara is here', Boolean(sara), now.employees);
    await page.click('.enter');
    const box = page.locator('.composer textarea');
    const shot = (name) => page.screenshot({ path: join(folder, `${name}-${language}-${theme}.png`) });
    const soon = async (what, test, arg) => check(what, await page.waitForFunction(test, arg, { timeout: 8000 }).then(() => true, () => false), await page.locator('.composer').innerText().catch(() => ''));
    const quiet = async () => { await page.waitForTimeout(300); await untilState(page, (s) => !s.works.length); await page.waitForTimeout(200); };

    // ---- the menu
    await page.click('.kit .plus');
    check('the menu offers five things', await page.locator('.pop [role^=menuitem]').count() === 5, await page.locator('.pop').innerText());
    check('its first line has the keyboard', await page.evaluate(() => document.activeElement?.closest('.pop') !== null));
    await shot('menu');
    check('contrast of the menu', !(await faults(page)).length, await faults(page));
    await page.keyboard.press('Escape');
    check('Escape closes only the menu', await page.locator('.pop').count() === 0 && await page.locator('.composer').count() === 1);

    // ---- who, by "@", and their level
    await box.pressSequentially(fa ? '@سار' : '@Sar');
    await page.waitForSelector('.recipient [role=option]');
    await page.keyboard.press('Enter');
    await soon('"@" at the beginning chooses the person', (name) => document.querySelector('.recipient .to').innerText.includes(name), sara.name);
    check('and leaves the box empty', await box.inputValue() === '');
    await page.locator('.kit .popper .small').last().click();
    await shot('level');
    await page.locator('.levels button').nth(1).click();
    await untilState(page, (s) => s.employees.some((one) => one.level === 'ask'));
    check('the level changes the person', true);
    await page.locator('.levels button').nth(3).click();
    await untilState(page, (s) => s.employees.some((one) => one.level === 'full'));
    await page.keyboard.press('Escape');
    await page.locator('.kit .popper .small').first().click();
    await page.waitForSelector('.pop select:not(:disabled)');
    await shot('model');
    await page.keyboard.press('Escape');

    // ---- files of the project
    await box.pressSequentially(fa ? 'این را ببین @pri' : 'Look at @pri');
    await page.waitForSelector('.recipient [role=option]');
    await shot('files');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('.composer textarea').value.includes('src/price.js '));
    await box.pressSequentially('@our');
    await page.waitForSelector('.recipient [role=option]');
    await page.keyboard.press('Enter');
    await soon('a name with a space is quoted', () => document.querySelector('.composer textarea').value.includes('@"docs/our plan.md" '));
    check('both are marked in the text', await page.locator('.mirror mark').count() === 2);
    const same = await page.evaluate(() => { const a = document.querySelector('.mirror'), b = document.querySelector('.composer textarea'); const x = getComputedStyle(a), y = getComputedStyle(b); return ['fontSize', 'lineHeight', 'fontFamily', 'paddingLeft', 'paddingTop', 'letterSpacing'].filter((one) => x[one] !== y[one]).concat(Math.abs(a.clientWidth - b.clientWidth) > 1 ? ['width'] : []); });
    check('the marks lie exactly under the words', !same.length, same);

    // ---- a skill, a file, a folder, a plan
    await box.press('End');
    await box.pressSequentially('/pho');
    await page.waitForSelector('.recipient [role=option]');
    await shot('slash');
    await page.keyboard.press('Enter');
    await soon('a skill becomes a chip', () => document.querySelector('.file[data-kind=skill]')?.innerText.includes('tea-photos'));
    await page.setInputFiles('.composer input[type=file]', big);
    await soon('a large file is a chip with its size', () => [...document.querySelectorAll('.composer .file')].some((one) => /offer\.pdf/.test(one.innerText) && /300|۳۰۰/.test(one.innerText)));
    await app.evaluate(({ dialog }, picked) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] }); }, other);
    await page.click('.kit .plus'); await page.locator('.pop [role=menuitem]').nth(1).click();
    await soon('a folder is a chip', () => [...document.querySelectorAll('.composer .file')].some((one) => /brand/.test(one.innerText)));
    await box.pressSequentially(fa ? '/نقشه' : '/plan');
    await page.waitForSelector('.recipient [role=option]');
    await page.keyboard.press('Enter');
    await soon('a plan is a chip', () => document.querySelector('.file[data-kind=plan]') !== null);
    await shot('full-box');
    check('contrast of the full box', !(await faults(page)).length, await faults(page));
    const wide = await page.evaluate(() => { const box = document.querySelector('.box'); return box.scrollWidth - box.clientWidth; });
    check('nothing sticks out of the box', wide <= 0, wide);

    // ---- drafts stay with their conversation
    const text = await box.inputValue();
    await page.locator('.chat header .quiet').nth(1).click();
    await page.waitForTimeout(200);
    check('a chat that has not begun keeps its words', await box.inputValue() === text, await box.inputValue());
    check('and whom it is for', (await page.locator('.recipient .to').innerText()).includes(sara.name));
    await box.press('Enter');
    await soon('it is sent and the box is empty', () => document.querySelector('.composer textarea').value === '' && document.querySelectorAll('.me').length === 1);
    now = await state();
    const chat = now.conversations[0];
    check('the folder belongs to the conversation', chat.folders?.length === 1, chat);
    await page.waitForSelector('.card.planned');
    check('nothing was changed by the plan', readFileSync(join(work, 'title.txt'), 'utf8') === 'Before\n');
    await page.waitForTimeout(400);
    await shot('plan');
    check('contrast of the plan', !(await faults(page)).length, await faults(page));
    check('how full the session is stands beside the button', await page.locator('.ring').count() === 1);
    await page.locator('.popper:has(.ring) > button').click();
    await shot('ring');
    await page.keyboard.press('Escape');
    await page.locator('.planned button.main').click();
    await page.waitForSelector('.backwards', { timeout: 15000 });
    await quiet();
    check('"Do it" does it', readFileSync(join(work, 'title.txt'), 'utf8').startsWith('Tea shop'));
    check('and planning is switched off', await page.locator('.file[data-kind=plan]').count() <= 1 && !(await state()).conversations[0].plan);

    // ---- taking back
    await page.locator('.backwards').last().click();
    await page.waitForSelector('.backward li');
    await shot('backward');
    check('contrast of taking back', !(await faults(page)).length, await faults(page));
    await page.locator('dialog footer button.main').click();
    await soon('the chat says so', () => [...document.querySelectorAll('.note')].some((one) => /title|عنوان|پس گرفته|taken back/.test(one.innerText)));
    check('the file is as before', readFileSync(join(work, 'title.txt'), 'utf8') === 'Before\n', readFileSync(join(work, 'title.txt'), 'utf8'));

    // ---- once more, and two chats with their own drafts
    await box.focus();
    await page.keyboard.press('ArrowUp');
    await soon('arrow up brings the last message', () => document.querySelector('.composer textarea').value.length > 3);
    await box.fill('first words');
    await page.locator('.chat header .quiet').nth(1).click();
    await soon('a new chat begins empty', () => document.querySelector('.composer textarea').value === '');
    await box.fill('second words');
    await page.locator('.chat header .quiet').nth(2).click();
    await page.locator('.chats li .open').first().click();
    await soon('the first chat still has its draft', () => document.querySelector('.composer textarea').value === 'first words');
    await box.fill('');
    await page.locator('.me').first().hover();
    await page.locator('.me .acts button').nth(1).click();
    await soon('an own message comes back whole', () => document.querySelectorAll('.composer .file').length === 4 && document.querySelector('.composer textarea').value.includes('price.js'));
    await box.fill('');

    // ---- the window of the skills
    await page.click('.kit .plus'); await page.locator('.pop [role=menuitem]').nth(3).click();
    await box.pressSequentially('skills');
    await page.waitForSelector('.recipient [role=option]');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.skills details');
    while (await page.locator('.skills details:not([open]) summary').count()) await page.locator('.skills details:not([open]) summary').first().click();
    check('the same skill stands there once', await page.locator('.skills li', { hasText: 'clear-writing' }).count() === 1);
    check('a skill of the project is off', await page.locator('.skills li', { hasText: 'shop-rules' }).getAttribute('data-on') === 'false');
    await page.locator('.skills .open').first().click();
    await page.waitForSelector('.reading .rich');
    await shot('skills');
    check('contrast of the skills', !(await faults(page)).length, await faults(page));
    await page.locator('.skills li', { hasText: 'shop-rules' }).locator('input').click();
    await soon('it can be switched on', () => [...document.querySelectorAll('.skills li')].some((one) => /shop-rules/.test(one.innerText) && one.dataset.on === 'true'));
    await page.keyboard.press('Escape');
    check('the attached file is still where it was', existsSync(big));

    // ---- which of them a person may look up
    await page.evaluate(() => { document.querySelector('.chat header .quiet:last-of-type').click(); });
    await page.locator('.label, .tag', { hasText: fa ? 'برنامه‌نویس' : 'Developer' }).first().click({ force: true }).catch(() => {});
    if (!(await page.locator('.person').count())) { const at = await page.evaluate((id) => { const actor = window.officeDebug.office.world.actors.get(id); return window.officeDebug.screenOf([actor.x, 0.9, actor.z]); }, sara.id); await page.mouse.click(...at); }
    await page.locator('.person .buttons button', { hasText: fa ? 'ویرایش' : 'Edit' }).click();
    await page.waitForFunction(() => !document.querySelector('dialog button[form=person]')?.disabled);
    await page.locator('dialog details summary').last().click();
    await page.locator('.skill-choice input[type=radio]').nth(1).click();
    await page.locator('.skill-choice .picks input').first().click();
    await page.locator('.skill-choice').scrollIntoViewIfNeeded();
    await shot('may');
    check('contrast of the form', !(await faults(page)).length, await faults(page));
    await page.locator('dialog button[form=person]').click();
    await untilState(page, (s) => s.employees.some((one) => one.skills?.length === 1));
    check('a person may look up the chosen one', true);
    await page.evaluate(() => { if (!document.querySelector('.composer')) document.querySelector('.enter').click(); });

    // ---- the smallest window
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(880, 600));
    await page.waitForTimeout(500);
    await page.click('.kit .plus');
    await shot('small');
    const out = await page.evaluate(() => { const pop = document.querySelector('.pop').getBoundingClientRect(); const send = document.querySelector('.box .round').getBoundingClientRect(); return [pop.left < 0, pop.right > innerWidth, pop.top < 0, send.right > innerWidth, send.left < 0]; });
    check('everything fits in the smallest window', !out.includes(true), out);
    check('no errors in the window', !problems.length, problems);
  } catch (error) { bad++; console.log('BAD ', language, String(error).slice(0, 700)); await page.screenshot({ path: join(folder, `stopped-${language}.png`) }).catch(() => {}); }
  await app.close();
}
console.log(bad ? `${bad} faults` : 'all fine');
process.exitCode = bad ? 1 : 0;
