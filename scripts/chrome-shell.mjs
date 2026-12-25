// A separate Chromium with a profile of its own for the checks of the extension. It is never the Chrome somebody uses: its
// place is given by BOT_OFFICE_CHROMIUM or it lies where `npx playwright install chromium` put it.
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

export const NAME = 'Bot Office for Chrome';
export async function browser({ profile, extensions, fresh = true, size = [1280, 860], secure = [], shown = false }) {
  const folder = resolve(profile);
  if (!folder.startsWith(resolve('out'))) throw new Error('Only profiles under out/ are used.');
  if (fresh) rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const executablePath = process.env.BOT_OFFICE_CHROMIUM ?? chromium.executablePath();
  if (!existsSync(executablePath)) throw new Error('There is no Chromium of Playwright. Set BOT_OFFICE_CHROMIUM or run "npx playwright install chromium".');
  const context = await chromium.launchPersistentContext(folder, {
    executablePath, headless: false, viewport: null, colorScheme: null, ignoreDefaultArgs: ['--disable-extensions'],
    args: [...(shown ? [] : ['--headless=new']), `--window-size=${size}`, `--load-extension=${extensions.map((one) => resolve(one)).join(',')}`, '--no-proxy-server', '--host-resolver-rules=MAP *.test 127.0.0.1', ...(secure.length ? [`--unsafely-treat-insecure-origin-as-secure=${secure}`] : [])],
  });
  // as the user does in the second step: without it Chrome switches such an extension off sooner or later
  if (fresh) {
    const page = await context.newPage();
    await page.goto('chrome://extensions');
    await page.evaluate(() => new Promise((done) => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }, done)));
    await page.close();
  }
  return context;
}
export const pause = (ms) => new Promise((done) => setTimeout(done, ms));
/** Waits for something that is true at some time, and says whether it came. */
export async function until(test, ms = 15_000) { for (const end = Date.now() + ms; Date.now() < end;) { const found = await test().catch(() => null); if (found) return found; await pause(100); } return null; }
/** The part of our extension that is always there. */
export const worker = (context, id) => until(async () => context.serviceWorkers().find((one) => one.url().includes(id)));
/** Its small window, here in a tab, with a click on the button of these words. */
export async function small(context, id) {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${id}/popup.html`);
  await page.waitForSelector('header');
  return page;
}
/** Both sides say yes to the same number. */
export async function pair(office, popup) {
  await popup.locator('button.main').click();
  const number = await until(async () => popup.locator('.number').textContent({ timeout: 500 }));
  const other = await until(async () => (await office.evaluate(() => window.ownChrome.state())).number);
  if (number !== other || !/^\d{6}$/.test(number ?? '')) throw new Error(`Two numbers: ${number} and ${other}`);
  await office.evaluate(() => window.ownChrome.answer(true));
  await popup.locator('button.main').click();
  if (!(await until(async () => (await office.evaluate(() => window.ownChrome.state())).state === 'on'))) throw new Error('Chrome did not connect.');
  return number;
}
