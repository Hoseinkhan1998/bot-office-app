// The sample day from the first window to its end, and that the office which opened it stays as it was.
// Usage: node scripts/sample-check.mjs [folder for pictures] [fa|en] [--patient]   --patient lets the question wait for its own end
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { desk } from './desk.mjs';
import { start } from './shell.mjs';

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const check = (name, good) => { console.log(`${good ? 'ok  ' : 'FAIL'} ${name}`); if (!good) process.exitCode = 1; };
export const freePort = () => new Promise((done) => { const one = createServer().listen(0, '127.0.0.1', () => { const { port } = one.address(); one.close(() => done(port)); }); });
export const samples = () => readdirSync(tmpdir()).filter((one) => one.startsWith('bot-office-sample-'));

/** The window of the sample, which is another program than the one that opened it. */
export async function sampleWindow(port) {
  let browser, page;
  for (const end = Date.now() + 30_000; !page && Date.now() < end; await wait(100)) {
    browser ??= await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => undefined);
    page = browser?.contexts().flatMap((one) => one.pages()).find((one) => one.url().includes('sample=1'));
  }
  if (!page) throw new Error('The sample did not come up.');
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()); });
  await page.waitForSelector('.simulated.sample', { timeout: 30_000 });
  await desk(page);
  return { browser, page, problems };
}
const stateOf = (page) => page.evaluate(() => window.desk.state());
export async function until(page, test, ms = 120_000) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(150)) { const state = await stateOf(page); if (test(state)) return state; }
  throw new Error(`The sample did not get there: ${test}`);
}
/** The PM has said the last word of the day. */
export const dayIsOver = (state) => state.tasks.length === 3 && state.tasks.every((task) => task.status === 'accepted') && state.employees.every((one) => !one.taskId && one.activity !== 'thinking');

if (process.argv[1]?.endsWith('sample-check.mjs')) {
  const [out = 'out/sample', language = 'en'] = process.argv.slice(2).filter((one) => !one.startsWith('--'));
  const patient = process.argv.includes('--patient');
  mkdirSync(out, { recursive: true });
  const port = await freePort();
  const before = samples();
  const { app, page: office, problems } = await start({ data: `out/sample-office-${language}`, size: [1600, 900], env: { BOT_OFFICE_SAMPLE_PORT: String(port) } });
  const seen = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible());
  await office.waitForSelector('dialog .sample-day');
  await office.locator('dialog button', { hasText: language === 'fa' ? 'فارسی' : 'English' }).click();
  await office.waitForTimeout(1200);
  await office.screenshot({ path: join(out, `${language}-0-first.png`) });
  const was = JSON.stringify(await stateOf(office));
  const clicked = Date.now();
  await office.click('.sample-day button');
  const { browser, page, problems: inside } = await sampleWindow(port);
  await page.setViewportSize({ width: 1600, height: 900 });
  const shot = (name) => page.screenshot({ path: join(out, `${language}-${name}.png`) });
  console.log(`the sample is there after ${Date.now() - clicked} ms`);
  await wait(1500);
  check('the office that opened it has stepped back', !(await seen()));
  await shot('1-begin');
  await until(page, (state) => state.tasks.length > 0);
  const began = Date.now();
  await wait(4000);
  await shot('2-work');
  await until(page, (state) => state.approvals.some((one) => one.status === 'pending'));
  await wait(700);
  await shot('3-question');
  check('it says that it goes on by itself', await page.locator('.goes-on').count() > 0);
  if (!patient) await page.locator('.card.ask button.main').first().click();
  const over = await until(page, dayIsOver);
  await wait(1500);
  console.log(`the day took ${((Date.now() - began) / 1000).toFixed(0)} s from the first task`);
  await shot('4-end');
  check('one piece of work was sent back', over.tasks.some((task) => task.returns === 1));
  check('everything in it is marked as played', over.employees.every((one) => one.provider === 'fake'));
  await page.locator('.chat button').getByText(language === 'fa' ? 'گزارش' : 'Report', { exact: true }).first().click();
  await page.waitForSelector('dialog .report');
  await wait(500);
  check('the report carries the badge', await page.locator('dialog .chip.sampled').count() === 1);
  await shot('5-report');
  await page.keyboard.press('Escape');
  await page.fill('.composer textarea', language === 'fa' ? 'یک سایت برایم بساز' : 'Build me a website');
  await page.keyboard.press('Enter');
  await wait(3000);
  await shot('6-free');
  check('no message makes new work', (await stateOf(page)).tasks.length === 3);
  await page.click('.simulated.sample button').catch(() => {});
  for (let i = 0; i < 100 && !(await seen()); i++) await wait(100);
  check('the office is back', await seen());
  await browser.close().catch(() => {});
  for (let i = 0; i < 60 && samples().length > before.length; i++) await wait(250);
  check('the folder of the sample is gone', samples().length <= before.length && samples().every((one) => before.includes(one)));
  check('the office is unchanged', JSON.stringify(await stateOf(office)) === was);
  check('and still at its first window', await office.locator('dialog .steps').count() === 1);
  await office.screenshot({ path: join(out, `${language}-7-back.png`) });
  check(`no errors ${JSON.stringify([...problems, ...inside])}`, problems.length + inside.length === 0);
  await app.close();
  check('its data are its own', existsSync(`out/sample-office-${language}`));
}
