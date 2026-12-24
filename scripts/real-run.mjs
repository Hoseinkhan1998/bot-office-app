// One real run through the screens with the user's own accounts, in a throwaway folder, on cheap models.
// Usage: node scripts/real-run.mjs <project folder> <folder for pictures and video>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { record, start } from './shell.mjs';

const [project, out] = process.argv.slice(2);
if (!project || !out) throw new Error('Usage: node scripts/real-run.mjs <project folder> <output folder>');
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
  await footer(0);
  await page.locator('.label', { hasText: 'مدیر پروژه' }).focus();
  await page.keyboard.press('Enter');
  await page.locator('.person .buttons button', { hasText: 'ویرایش' }).click();
  await form({ tool: 'codex', model: 'gpt-6-luna' });
  await footer(2);
  await page.waitForSelector('dialog', { state: 'detached' });
  await page.locator('.person button').first().click();
  for (const person of [{ role: 0, tool: 'codex', model: 'gpt-6-luna' }, { role: 1, tool: 'antigravity', model: 'gemini-4-hydrogen' }]) {
    await page.locator('.menu button').first().click();
    await form(person);
    await footer(2);
    await page.waitForSelector('dialog', { state: 'detached' });
  }
  note('hired', (await state()).employees.map((one) => `${one.name} ${one.title} ${one.provider}/${one.model}/${one.effort}`).join(', '));

  // the third tool only answers one tiny question, and only when asked for with --claude
  if (process.argv.includes('--claude')) {
    await page.locator('.menu button').first().click();
  await form({ role: 5, tool: 'claude', model: 'haiku' });
  await footer(0);
  await page.waitForSelector('dialog .card', { timeout: 120000 });
  note('try it, Claude Haiku:', (await page.locator('dialog .card').innerText()).replace(/\s+/g, ' '));
  await page.locator('dialog .card').scrollIntoViewIfNeeded();
  await shot('2-try-it');
  await page.keyboard.press('Escape');
  }

  await page.locator('.enter').click();
  await page.locator('.empty button').click();
  await page.waitForSelector('.empty .example');
  await page.locator('.composer textarea').pressSequentially('یک تابع toPersianText به price.js اضافه کنید که قیمت را با رقم فارسی و واژهٔ «تومان» برگرداند. در price.test.js برایش تست بنویسید و npm test را اجرا کنید. بعد بازبین فقط کد را بخواند و نظر بدهد.', { delay: 12 });
  await shot('3-asked');
  await page.keyboard.press('Enter');
  let answered = 0;
  let quiet = 0;
  let pictured = false;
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
    if (!pictured && await page.locator('.live .task').count() && now.employees.some((one) => one.activity === 'coding')) { pictured = true; await shot('5-working'); }
    quiet = now.tasks.length && now.employees.every((one) => ['idle', 'done', 'error'].includes(one.activity)) && !now.tasks.some((one) => ['waiting', 'running', 'reported', 'returned'].includes(one.status)) ? quiet + 1 : 0;
  }
  await shot('6-finished');
  const end = await state();
  for (const task of end.tasks) note(task.id, task.status, end.employees.find((one) => one.id === task.to)?.title, `${Math.round((task.evidence?.ms ?? 0) / 1000)} s`, `${task.evidence?.tokens} tokens`, JSON.stringify(task.evidence?.commands.map((one) => [one.command.slice(-60), one.exitCode, one.approved])), 'unproven:', JSON.stringify(task.evidence?.unproven));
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
  await clip(join(out, 'real-run.mp4'), 4);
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
