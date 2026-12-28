// What the team remembers, with the simulated team: checked by hand in the window and pictured in both languages.
// Usage: node scripts/notes-shots.mjs [folder]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { start, untilState } from './shell.mjs';

const out = process.argv[2] ?? 'out/notes-shots';
mkdirSync(out, { recursive: true });
let failed = 0;

async function run(language) {
  const fa = language === 'fa';
  const { app, page, problems } = await start({ data: `out/notes-${language}`, size: [1366, 768] });
  page.setDefaultTimeout(8000);
  const check = (name, good, more = '') => { console.log(good ? 'ok  ' : 'FAIL', language, name, good ? '' : more); if (!good) failed++; };
  const shot = async (name) => { await page.waitForTimeout(400); await page.screenshot({ path: join(out, `${name}-${language}.jpg`), type: 'jpeg', quality: 85 }); };
  const notes = () => page.evaluate(async () => (await window.desk.state()).notes);
  const say = async (text) => {
    const before = await page.locator('.timeline .pm').count();
    await page.locator('.composer textarea').fill(text);
    await page.keyboard.press('Enter');
    await page.waitForFunction((count) => document.querySelectorAll('.timeline .pm').length > count, before);
    await page.waitForTimeout(300);
  };
  try {
    await page.evaluate(async (chosen) => {
      await window.desk.setSettings({ language: chosen, welcomed: true });
      await window.desk.newConversation((await window.desk.addProject()).id, '');
    }, language);
    await page.reload();
    await page.waitForFunction(() => window.officeDebug);
    await page.waitForTimeout(1200);
    await page.locator('.enter').click();
    await say(fa ? 'همیشه گزارش آخر را کوتاه بنویس' : 'always keep the final report short');
    await say(fa ? 'یاد بگیر تست‌ها چطور اجرا می‌شوند' : 'learn how the checks run');
    check('two notes, one in each list', (await notes()).map((one) => `${Boolean(one.projectId)} ${one.about ?? 'team'}`).join() === 'true ceo,true team');
    check('two lines in the chat, each with undo', (await page.locator('.noted button').count()) === 2);
    await shot('1-chat-lines');
    await say(fa ? 'آن یادداشت قدیمی است' : 'that note is outdated');
    check('the note is gone', (await notes()).length === 1);
    await shot('2-chat-removed');
    await page.locator('.noted button').last().click();
    await untilState(page, (s) => s.notes.length === 2);
    await page.waitForTimeout(300);
    check('undo brings it back and is gone itself', (await page.locator('.noted button').count()) === 1, String(await page.locator('.noted button').count()));
    await shot('3-chat-undone');

    await page.locator('.chat [data-do=notes]').click();
    const field = page.locator('dialog .notes').first().locator('> .notefield textarea');
    await field.fill(fa ? 'به جای Postgres از SQLite استفاده می‌کنیم، چون برنامه باید بدون اینترنت کار کند.' : 'We use SQLite and not Postgres, because the app must work offline.');
    await page.keyboard.press('Enter');
    await untilState(page, (s) => s.notes.length === 3);
    await shot('4-project-list');
    await page.locator('dialog .notes li').first().locator('button').first().click();
    await page.locator('dialog .notes li textarea').fill(fa ? 'تست‌ها با `make check` اجرا می‌شوند.' : 'The checks run with `make check`.');
    await shot('5-edit');
    await page.keyboard.press('Enter');
    await untilState(page, (s) => s.notes.some((one) => /make check/.test(one.text) && one.by === 'ceo'));
    await field.fill(fa ? 'رمز پایگاه داده: hunter2x' : 'The database password is hunter2x');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.toast');
    check('a password is not taken', (await notes()).length === 3);
    await shot('6-refused');
    await field.fill('');
    await page.locator('dialog .notes').first().locator('li').last().locator('button').last().click();
    await shot('7-delete');
    await page.locator('dialog .notes li .danger').click();
    await untilState(page, (s) => s.notes.length === 2);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    check('a message outlives the window it was shown in', await page.locator('.toast').isVisible());
    check('the window closes with Escape', (await page.locator('dialog.window').count()) === 0);
    await page.keyboard.press('Escape');
    await page.locator('.menu button').nth(-2).click();
    if (await page.locator('.toast').count()) await page.locator('.toast button').last().click();
    await page.locator('dialog .notes').scrollIntoViewIfNeeded();
    await shot('8-settings');
    check('no errors in the window', !problems.length, problems.join(' | '));
  } catch (error) { check(`${error.message.slice(0, 400)} ${problems.join(' | ').slice(0, 900)}`, false); await shot('failed'); }
  await app.close();
}
await Promise.all([run('fa'), run('en')]);
process.exit(failed ? 1 : 0);
