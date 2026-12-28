// The sign with names of every kind, on twelve floors, beside and without the chat. Usage: npm run build, then node scripts/sign-shots.mjs [folder] [fa|en]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { start } from './shell.mjs';

const out = process.argv[2] ?? 'out/names', language = process.argv[3] ?? 'fa';
mkdirSync(out, { recursive: true });
const NAMES = ['x', '🌿 گلخانه', 'my-very-long-internal-billing-service-with-reports-v2', 'سامانهٔ بسیار بزرگ مدیریت انبار و فروش و حسابداری شرکت بازرگانی', 'shop & &lt;b&gt;bold&lt;-b&gt; {name}', 'اپ iOS نسخهٔ 2', 'Wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww', 'سایت', 'api', 'blog', 'docs', 'tools'];
const { app, page, folder } = await start({ data: `out/names-${language}`, size: [1366, 768], theme: 'light' });
const pick = (path) => app.evaluate(({ dialog }, at) => { process.getBuiltinModule('node:fs').mkdirSync(at, { recursive: true }); dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [at] }); }, path);
await page.evaluate((l) => window.engine.setSettings({ language: l, welcomed: true }), language);
for (const name of NAMES) {
  await pick(join(folder, name));
  await page.evaluate(async () => { const found = await window.engine.addProject(); if (found.asks) await window.engine.settleProject(found.asks.folder, { from: null, alone: true, free: false }); });
}
await page.reload();
await page.waitForFunction(() => window.officeDebug);
await page.evaluate(() => window.officeDebug.setTime('2026-06-20T12:00'));
await page.waitForTimeout(1500);
for (let i = 0; i < 7; i++) {
  await page.locator('.floors button').nth(NAMES.length - 1 - i).click();
  await page.waitForTimeout(1000);
  const [x, y] = await page.evaluate(() => window.officeDebug.screenOf([-0.5, 2.68, -11.6]));
  await page.mouse.move(x, y);
  await page.waitForTimeout(450);
  // whole, because a cut picture moves the window and the pointer is off the sign
  await page.screenshot({ path: join(out, `name-${i + 1}-${language}.jpg`), type: 'jpeg', quality: 90 });
}
await page.mouse.move(3, 300);
await page.waitForTimeout(500);
await page.screenshot({ path: join(out, `twelve-${language}.jpg`), type: 'jpeg', quality: 88 });
await app.close();
