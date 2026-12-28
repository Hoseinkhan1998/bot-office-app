// The office's own window: it goes nowhere else, embeds nothing, has no permissions, and a link says where it leads.
// Usage: node scripts/window-check.mjs [folder for pictures]
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { start } from './shell.mjs';

const folder = resolve(process.argv[2] ?? 'out/window-pictures');
mkdirSync(folder, { recursive: true });
let bad = 0;
const check = (what, fine, seen) => { if (!fine) bad++; console.log(fine ? 'ok  ' : 'BAD ', what, fine ? '' : JSON.stringify(seen)); };
const { app, page, problems } = await start({ data: 'out/window-check', size: [1366, 768] });
await app.evaluate(({ shell }) => { globalThis.opened = []; shell.openExternal = async (url) => { globalThis.opened.push(url); }; });
const opened = () => app.evaluate(() => globalThis.opened.splice(0));

for (const language of ['en', 'fa']) {
  await page.evaluate(async (said) => { const { desk: engine } = window; await engine.setSettings({ welcomed: true, language: said }); const { id } = await engine.newConversation((await engine.addProject()).id, `links ${said}`); await engine.sendToPm(id, 'links'); }, language);
  await page.reload();
  await page.waitForFunction(() => window.officeDebug); await page.waitForTimeout(800);
  if (!(await page.locator('.composer').count())) await page.click('.enter');
  const links = page.locator('.rich a');
  await links.first().waitFor();
  const shows = (n) => links.nth(n).evaluate((one) => getComputedStyle(one, '::after').content);
  check(`${language}: an address is not in the way`, (await shows(0)) === 'none', await shows(0));
  await links.nth(0).hover();
  check(`${language}: the pointer shows the address`, (await shows(0)).includes('https://docs.example.com/a/long/way/to/the/page'), await shows(0));
  await page.screenshot({ path: join(folder, `${language}-pointer.png`) });
  await page.mouse.move(5, 5);
  await links.nth(0).focus(); await page.keyboard.press('Tab');
  check(`${language}: the keyboard shows it too`, (await shows(1)).includes('github.com.evil.example'), await shows(1));
  await links.nth(0).click();
  check(`${language}: an honest link opens`, (await opened()).join() === 'https://docs.example.com/a/long/way/to/the/page');
  await links.nth(1).click();
  check(`${language}: a link with the name of another site asks first`, (await opened()).length === 0 && await page.locator('.elsewhere').count() === 1);
  await page.screenshot({ path: join(folder, `${language}-elsewhere.png`) });
  await page.locator('.elsewhere button').first().click();
  check(`${language}: and opens on a yes`, (await opened()).join() === 'https://github.com.evil.example/login');
  await links.nth(2).click();
  check(`${language}: the same name leads there without a question`, (await opened()).join() === 'https://github.com/x');
}
const before = await app.evaluate(({ clipboard }) => clipboard.readText());
await page.locator('button.copy').first().click();
check('copying still works', (await app.evaluate(({ clipboard }) => clipboard.readText())).includes('copied()'));
await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), before);

problems.length = 0;
const here = page.url();
const tried = await page.evaluate(async () => {
  const out = {};
  out.window = String(window.open('https://example.com/'));
  out.permission = (await navigator.permissions.query({ name: 'clipboard-read' })).state;
  out.camera = await navigator.mediaDevices.getUserMedia({ video: true }).then(() => 'open', (error) => error.name);
  const frame = Object.assign(document.createElement('iframe'), { src: 'https://example.com/' }), own = Object.assign(document.createElement('iframe'), { src: location.href });
  document.body.append(frame, own);
  const view = Object.assign(document.createElement('webview'), { src: 'https://example.com/' });
  document.body.append(view);
  const form = Object.assign(document.createElement('form'), { action: 'https://example.com/', method: 'post' });
  document.body.append(form);
  form.submit();
  await new Promise((done) => setTimeout(done, 1500));
  out.frames = [frame, own].map((one) => { try { return one.contentDocument?.body?.innerText ?? 'closed'; } catch { return 'closed'; } });
  location.href = 'https://example.com/';
  await new Promise((done) => setTimeout(done, 800));
  for (const one of [frame, own, view, form]) one.remove();
  return out;
});
const all = await app.evaluate(({ webContents, BrowserWindow }) => [webContents.getAllWebContents().map((one) => one.getURL()), BrowserWindow.getAllWindows().length]);
check('no window, no frame, no permission', tried.window === 'null' && tried.permission === 'denied' && tried.camera === 'NotAllowedError', tried);
check('the page is where it was', page.url() === here && all[1] === 1 && !all[0].some((url) => url.includes('example.com')), all);
check('the refusals name the rules', ['frame-src', 'form-action'].every((one) => problems.some((said) => said.includes(one))), problems);
await app.close();
console.log(bad ? `${bad} faults` : 'the window is closed to strangers');
process.exitCode = bad ? 1 : 0;
