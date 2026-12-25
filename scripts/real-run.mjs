// One real run through the screens with the user's own accounts, in a throwaway folder, on cheap models.
// Usage: node scripts/real-run.mjs <project folder> <folder for pictures and video>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { record, start } from './shell.mjs';
import { playground } from './playground.mjs';

const [folder, out] = process.argv.slice(2);
if (!out) throw new Error('Usage: node scripts/real-run.mjs <project folder> <output folder>');
const project = playground(folder);
mkdirSync(out, { recursive: true });
const began = Date.now();
const note = (...what) => console.log(`${((Date.now() - began) / 1000).toFixed(1)}s`, ...what);
const setup = { data: 'out/real', simulated: false, project, size: [1366, 768] };
let { app, page, problems } = await start(setup);
const clip = await record(app, 'out/real-frames');
const shot = (name) => page.screenshot({ path: join(out, `${name}.jpg`), type: 'jpeg', quality: 85 });
const state = () => page.evaluate(() => window.engine.state());
const footer = (nth) => page.locator('dialog footer button').nth(nth).click();
const form = async ({ role, tool, model }) => {
  if (role !== undefined) await page.locator('dialog .choices button').nth(role).click();
  await page.locator('dialog .three select').first().selectOption(tool);
  await page.waitForFunction((id) => [...document.querySelectorAll('dialog .three select option')].some((one) => one.value === id), model, { timeout: 60000 });
  await page.locator('dialog .three select').nth(1).selectOption(model);
  await page.locator('dialog .three select').nth(2).selectOption('low');
};
try {
  await page.waitForFunction(() => document.querySelectorAll('.account .chip').length === 3, null, { timeout: 60000 });
  await shot('1-accounts');
  note('limits:', (await page.locator('.account').allInnerTexts()).join(' / ').replace(/\s+/g, ' ').slice(0, 900));
  await footer(0);
  await page.locator('.label', { hasText: 'مدیر پروژه' }).focus();
  await page.keyboard.press('Enter');
  await page.locator('.person .buttons button', { hasText: 'ویرایش' }).click();
  await form({ tool: 'codex', model: 'gpt-6-luna' });
  await footer(2);
  await page.waitForSelector('dialog', { state: 'detached' });
  await page.locator('.person button').first().click();
  // the reviewer knows a rule of the house that nobody told the developer, so the first review has something real to find
  const RULE = 'قاعدهٔ این پروژه: بالای هر تابعی که export می‌شود باید یک توضیح JSDoc با یک نمونه (@example) باشد. اگر برای تابع تازه نبود، کار ایراد دارد و باید برگردد.';
  for (const person of [{ role: 0, tool: 'codex', model: 'gpt-6-luna' }, { role: 1, tool: 'antigravity', model: 'gemini-4-hydrogen', level: 'trusted', extra: RULE }]) {
    await page.locator('.menu button').first().click();
    await form(person);
    if (person.level) await page.locator('dialog label', { hasText: 'سطح دسترسی' }).locator('select').selectOption(person.level);
    if (person.extra) {
      await page.locator('dialog details summary').last().click();
      await page.locator('dialog textarea').last().fill(person.extra);
    }
    await footer(2);
    await page.waitForSelector('dialog', { state: 'detached' });
  }
  note('hired', (await state()).employees.map((one) => `${one.name} ${one.title} ${one.provider}/${one.model}/${one.effort}/${one.level}`).join(', '));
  await page.waitForTimeout(9000); // they walk in
  await page.locator('.menu button').nth(1).click();
  await page.waitForSelector('.node');
  await page.waitForTimeout(1500);
  await page.locator('.drawings button').nth(1).click();
  await page.waitForTimeout(1500);
  await shot('2-drawn');
  note('drawn', JSON.stringify((await state()).routes.map(({ from, to, kind, when, retry }) => [from, to, kind, when, retry])));
  await page.evaluate(() => { window.moves = []; window.engine.subscribe((event) => { if (event.type === 'handover') window.moves.push([event.at, event.data.from, event.data.to, event.data.what]); }); });
  await page.locator('.menu button').nth(1).click();
  await page.waitForTimeout(1500);

  await page.locator('.enter').click();
  await page.locator('.empty button').click();
  await page.waitForSelector('.empty .example');
  await page.locator('.composer textarea').pressSequentially('یک تابع toPersianText به price.js اضافه کنید که قیمت را با رقم فارسی و واژهٔ «تومان» برگرداند. در price.test.js برایش تست بنویسید و npm test را اجرا کنید.', { delay: 12 });
  await shot('3-asked');
  const asked = Date.now();
  await page.keyboard.press('Enter');
  let answered = 0;
  let quiet = 0;
  // the chat closes, and the drawing shows how the work moves; now and then a look at the office
  await page.waitForTimeout(3000);
  await page.locator('.chat > header button').last().click();
  await page.locator('.menu button').nth(1).click();
  let seen = 0;
  while (quiet < 4 && Date.now() - began < 540000) {
    await page.waitForTimeout(1000);
    const now = await state();
    const waiting = now.approvals.filter((one) => one.status === 'pending' && one.approver === 'ceo');
    if (waiting.length && await page.locator('.card.ask .main').count()) {
      note('asks:', waiting[0].what, waiting[0].unsandboxed ? '(without sandbox)' : '', waiting[0].outside ? '(outside)' : '');
      await page.waitForTimeout(1500);
      await shot(`4-approval-${++answered}`);
      await page.locator('.card.ask .main').first().click();
      note('allowed once');
    }
    const moves = await page.evaluate(() => window.moves);
    if (moves.length > seen) {
      const [, from, to, what] = moves.at(-1);
      seen = moves.length;
      note('hand-over:', from, '>', to, what);
      await page.waitForTimeout(150);
      await shot(`5-hand-over-${seen}`);
      // after the second one the office is watched, where the work flies
      if (seen === 2 || seen === 3) { await page.locator('.menu button').nth(1).click(); await page.waitForTimeout(6500); await shot(`5-office-${seen}`); await page.locator('.menu button').nth(1).click(); }
    }
    quiet = now.tasks.length && now.employees.every((one) => ['idle', 'done', 'error'].includes(one.activity)) && !now.tasks.some((one) => ['waiting', 'running', 'reported', 'returned'].includes(one.status)) ? quiet + 1 : 0;
  }
  if (await page.locator('.node').count()) await shot('6-drawing-at-the-end');
  if (await page.locator('.node').count()) await page.locator('.menu button').nth(1).click();
  await page.waitForTimeout(1500);
  await page.locator('.enter').click();
  await page.waitForTimeout(1200);
  await shot('6-finished');
  note('from the question to the end:', Math.round((Date.now() - asked) / 1000), 's');
  const end = await state();
  for (const task of end.tasks) note(task.id, task.status, `returned ${task.returns}`, `verdict ${task.report?.verdict ?? '-'}`, end.employees.find((one) => one.id === task.to)?.title, `${Math.round((task.evidence?.ms ?? 0) / 1000)} s`, `${task.evidence?.tokens} tokens`, JSON.stringify(task.evidence?.commands.map((one) => [one.command.slice(-60), one.exitCode, one.approved])), 'unproven:', JSON.stringify(task.evidence?.unproven));
  const turns = await page.evaluate(() => window.engine.events({ types: ['turn-ended'] }));
  note('PM', JSON.stringify(turns.filter((one) => one.employeeId === 'pm').map((one) => [Math.round(one.data.ms / 1000), one.data.tokens])));
  writeFileSync(join(out, 'tasks.json'), JSON.stringify(end.tasks, null, 1));
  await page.locator('.step button.text').first().click();
  await page.waitForSelector('.report');
  await page.waitForTimeout(1500);
  await shot('7-report');
  await page.locator('.report').evaluate((box) => { box.querySelectorAll('.diff').forEach((one) => { one.open = true; }); box.querySelector('.diff')?.scrollIntoView(); });
  await page.waitForTimeout(2500);
  await shot('8-diff');
  await clip(join(out, 'real-run.mp4'), 3);
  await app.close();

  ({ app, page, problems } = await start({ ...setup, fresh: false }));
  await page.waitForTimeout(3000);
  const again = await state();
  note('after opening again:', again.employees.length, 'people,', again.tasks.length, 'tasks,', again.conversations.length, 'conversation, dialogs open:', await page.locator('dialog').count());
  await page.locator('.enter').click();
  await page.waitForSelector('.step');
  await page.waitForTimeout(800);
  await shot('9-opened-again');
  note('errors in the window:', problems.length, problems.join(' | ').slice(0, 300));
} catch (error) {
  note('FAILED', error.message.slice(0, 600));
  await shot('failed').catch(() => {});
  process.exitCode = 1;
} finally {
  await app.close().catch(() => {});
}
