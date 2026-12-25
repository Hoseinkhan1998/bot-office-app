// One short real run on cheap models, in a throwaway folder: everything that passed must have flown, once and in order.
// Usage: node scripts/real-flights.mjs <project folder in the playground> <folder for pictures and video>
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { record, start } from './shell.mjs';
import { playground } from './playground.mjs';

const [folder, out] = process.argv.slice(2);
if (!out) throw new Error('Usage: node scripts/real-flights.mjs <project folder> <output folder>');
const project = playground(folder);
mkdirSync(out, { recursive: true });
const began = Date.now();
const note = (...what) => console.log(`${((Date.now() - began) / 1000).toFixed(1)}s`, ...what);
const setup = { data: 'out/real-flights', simulated: false, project, size: [1366, 768] };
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
  for (const person of [{ role: 0, tool: 'codex', model: 'gpt-6-luna', level: 'trusted' }, { role: 1, tool: 'antigravity', model: 'gemini-4-hydrogen', level: 'trusted', extra: RULE }]) {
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
  note('drawn', JSON.stringify((await state()).routes.map(({ from, to, kind, when, retry }) => [from, to, kind, when, retry])));
  await page.locator('.menu button').nth(1).click();
  // what the engine says passed, and what set off in the office
  await page.evaluate(() => {
    window.passed = []; window.flown = new Map();
    window.engine.subscribe((event) => {
      const { from, to, what, status } = event.data;
      if (event.type === 'handover') window.passed.push([event.at, what === 'report' && status !== 'reported' ? 'failed' : what, from, to]);
      if (event.type === 'message' && event.taskId === null) window.passed.push(from === 'ceo' ? [event.at, 'message', 'ceo', 'pm'] : [event.at, 'answer', 'pm', 'ceo']);
    });
    const look = () => { for (const one of window.officeDebug.office.flights.active) if (!window.flown.has(one.key)) window.flown.set(one.key, [Date.now(), one.kind, one.from, one.to]); requestAnimationFrame(look); };
    look();
  });
  await page.waitForTimeout(1000);
  await page.locator('.enter').click();
  await page.locator('.empty button').click();
  await page.waitForSelector('.empty .example');
  await page.locator('.composer textarea').fill('یک تابع toPersianText به price.js اضافه کنید که قیمت را با رقم فارسی و واژهٔ «تومان» برگرداند، و در price.test.js یک تست برایش بنویسید.');
  await page.keyboard.press('Enter');
  let quiet = 0;
  const asked = Date.now();
  while (quiet < 4 && Date.now() - asked < 420000) {
    await page.waitForTimeout(1000);
    const now = await state();
    if (now.approvals.some((one) => one.status === 'pending' && one.approver === 'ceo') && await page.locator('.card.ask .main').count()) { await page.locator('.card.ask .main').first().click(); note('allowed once'); }
    quiet = now.tasks.length && now.employees.every((one) => ['idle', 'done', 'error'].includes(one.activity)) && !now.tasks.some((one) => ['waiting', 'running', 'reported', 'returned'].includes(one.status)) ? quiet + 1 : 0;
  }
  await page.waitForTimeout(4000);
  await shot('finished');
  const end = await state();
  for (const task of end.tasks) note(task.id, task.status, `returned ${task.returns}`);
  const [passed, flown] = await page.evaluate(() => [window.passed, [...window.flown.values()]]);
  const who = (id) => end.employees.find((one) => one.id === id)?.title ?? id;
  passed.forEach(([at, ...what], i) => note(((at - asked) / 1000).toFixed(1).padStart(6), what[0], who(what[1]), '>', who(what[2]), '| flew', flown[i] ? `${flown[i][1]} after ${flown[i][0] - at} ms` : 'NOT'));
  note('the flights match:', JSON.stringify(passed.map((one) => one.slice(1))) === JSON.stringify(flown.map((one) => one.slice(1))), passed.length, flown.length);
  await clip(join(out, 'real.mp4'), 1);
} catch (error) {
  note('FAILED', error.message.slice(0, 600));
  await shot('failed').catch(() => {});
  process.exitCode = 1;
} finally {
  await app.close().catch(() => {});
}
