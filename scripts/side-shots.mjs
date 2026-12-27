// Pictures of the whole window, the native page included, in every arrangement of the columns.
// Usage: node scripts/side-shots.mjs [folder] [fa-dark|en-light ...]
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { start, untilState } from './shell.mjs';

const [target = 'out/side', ...which] = process.argv.slice(2);
const folder = resolve(target);
mkdirSync(folder, { recursive: true });
const site = createServer((_request, response) => response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<!doctype html><title>Tea shop</title><meta name=viewport content="width=device-width"><style>body{margin:0;font:17px/1.6 "Segoe UI",sans-serif;background:#fdf6e3;color:#3b2f20;border:6px solid #c0392b;min-height:100vh;box-sizing:border-box}header{padding:26px 30px;background:#2d6a4f;color:#fff}main{padding:24px 30px;display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:16px}div{padding:18px;background:#fff;border-radius:12px}h1{margin:0}</style><header><h1>Tea shop</h1>Fresh tea, every morning</header><main>${['Green tea', 'Black tea', 'White tea', 'Mint', 'Jasmine', 'Saffron'].map((one, i) => `<div><b>${one}</b><br>${i + 4}.50</div>`).join('')}</main>`));
await new Promise((done) => site.listen(0, '127.0.0.1', done));
const address = `http://localhost:${site.address().port}/`;

async function run(language, theme) {
  const fa = language === 'fa';
  const name = `${language}-${theme}`;
  const say = (persian, english) => (fa ? persian : english);
  const { app, page, problems } = await start({ data: `out/side-${name}`, theme, size: [1600, 900] });
  const pid = await app.evaluate(() => process.pid);
  const size = async (w, h) => { await app.evaluate(({ BrowserWindow }, [x, y]) => BrowserWindow.getAllWindows()[0].setContentSize(x, y), [w, h]); await page.waitForTimeout(900); };
  const shot = async (file) => { await page.waitForTimeout(700); execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/window-shot.ps1', String(pid), join(folder, `${file}-${name}.png`)]); };
  const press = (what) => page.locator(`.chat > header [data-do=${what}]`).click();
  const folders = [say('فروشگاه چای', 'tea-shop'), say('باغچه', 'garden'), say('سایت شخصی', 'home-page')].map((one) => join(resolve(`out/side-${name}`), one));
  for (const one of folders) { mkdirSync(one, { recursive: true }); writeFileSync(join(one, 'readme.md'), '# Demo\n'); }
  await page.evaluate((said) => window.engine.setSettings({ welcomed: true, language: said, maxAgents: 6 }), language);
  const projects = [];
  for (const one of folders) {
    await app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }); }, one);
    projects.push((await page.evaluate(() => window.engine.addProject())).id);
  }
  await page.evaluate(async ([ids, persian]) => {
    const { engine } = window;
    const look = (color) => ({ color, antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false });
    const hire = async (who, title, desk, color, role, level) => { const { id: to } = await engine.saveEmployee({ name: who, title, job: '', provider: 'fake', model: '', effort: null, level, approver: 'ceo', extra: '', look: look(color), desk, role }); const { routes } = await engine.state(); await engine.setRoutes([...routes, { from: 'pm', to }]); };
    await hire(persian ? 'سارا' : 'Sara', persian ? 'توسعه‌دهنده' : 'Developer', 'green', '#19b3a3', 'developer', 'ask');
    await hire(persian ? 'امید' : 'Omid', persian ? 'طراح' : 'Designer', 'blue', '#4d7bd6', 'designer', 'read');
    await hire(persian ? 'نیلوفر' : 'Nilo', persian ? 'بازبین' : 'Reviewer', 'pink', '#d65b9a', 'reviewer', 'read');
    const titles = persian ? [['منوی تازه برای صفحهٔ اول', 'عکس‌های محصول را کوچک کن', 'خطای سبد خرید', 'متن دربارهٔ ما', 'رنگ دکمه‌ها', 'صفحهٔ تماس', 'سرعت باز شدن', 'ترجمهٔ انگلیسی'], ['تقویم کاشت گوجه و خیار', 'فهرست بذرها'], ['رزومهٔ تازه', 'نشانی دامنه']]
      : [['A new menu for the first page', 'Make the product pictures smaller', 'The basket counts wrong', 'Text about us', 'Colour of the buttons', 'Contact page', 'Speed of the first page', 'Translation into Persian'], ['When to plant tomatoes', 'List of seeds'], ['A new résumé', 'The domain name']];
    for (const [i, list] of titles.entries()) for (const title of list.toReversed()) { const { id } = await engine.newConversation(ids[i], title); await engine.sendToPm(id, persian ? 'سلام، از اینجا شروع کنیم.' : 'hello, let us begin here'); await new Promise((done) => setTimeout(done, 60)); }
    const first = (await engine.state()).conversations.find((one) => one.title === titles[0][0]).id;
    await engine.sendToPm(first, 'table');
  }, [projects, fa]);
  await untilState(page, (s) => !s.works.length);
  await page.evaluate(() => { sessionStorage.clear(); location.reload(); }).catch(() => {});
  await page.waitForTimeout(500);
  await page.waitForFunction(() => window.officeDebug, null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  await shot('4-office-alone');
  await page.click('.menu .web');
  await page.fill('.address', address); await page.press('.address', 'Enter');
  await page.locator('.enter').click();
  await page.waitForTimeout(1200);
  await shot('2-office-talk-browser');
  await page.locator('.browser [data-do=whole]').click();
  await shot('10-browser-whole');
  await page.locator('.browser [data-do=whole]').click();
  await press('list');
  await shot('3-office-list');
  await page.keyboard.press('Escape');
  await press('full');
  await page.locator('.chats .open').nth(2).hover();
  await shot('1-full-list-browser');
  // ---- two projects at work: one waits for a yes, one is busy
  const ask = async (title, text) => page.evaluate(async ([wanted, words]) => { const { id } = (await window.engine.state()).conversations.find((one) => one.title === wanted); await window.engine.sendToPm(id, words); }, [title, text]);
  await ask(say('منوی تازه برای صفحهٔ اول', 'A new menu for the first page'), say('سه یادداشت slow بنویسید', 'three slow notes'));
  await ask(say('تقویم کاشت گوجه و خیار', 'When to plant tomatoes'), say('یک یادداشت بنویسید', 'write a note'));
  await untilState(page, (s) => s.approvals.length > 0 && s.works.length >= 3);
  await page.locator('.chats .open').first().hover();
  await page.mouse.move(700, 500);
  await shot('5-two-projects');
  await press('full');
  await shot('5-two-projects-office');
  // ---- the browser fills the window while somebody waits
  await page.locator('.browser [data-do=whole]').click();
  await shot('10-browser-whole-waits');
  await page.locator('.browser [data-do=whole]').click();
  // ---- the workflow beside the browser
  await page.locator('.menu button').nth(1).click();
  await shot('9-workflow');
  await page.locator('.menu button').nth(1).click();
  // ---- small: the list over the talk, a menu and a window over the page
  await size(960, 620);
  await press('full');
  await page.locator('.chats [data-do=list], .chat > header [data-do=list]').first().click();
  if (!(await page.locator('.chats').count())) await page.locator('.chat > header [data-do=list]').click();
  await shot('6-list-over-talk');
  await page.keyboard.press('Escape');
  await size(880, 520);
  await shot('7-880x520-full');
  await press('full');
  await shot('7-880x520-beside');
  await press('list');
  await page.locator('.chats li').nth(1).click({ button: 'right', position: { x: 300, y: 14 } });
  await shot('8-menu-over-page');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.locator('.browser [data-do=whole]').click();
  await shot('7-880x520-browser-whole');
  await page.locator('.browser [data-do=whole]').click();
  await page.click('.browser .home');
  await shot('7-880x520-office');
  await page.click('.menu .web');
  await size(1600, 900);
  await page.locator('.menu button').nth(5).click();
  await shot('8-window-over-page');
  await page.keyboard.press('Escape');
  if (problems.length) console.log(name, 'problems', problems.join(' | ').slice(0, 600));
  await app.close();
}
const all = [['fa', 'dark'], ['en', 'light']].filter(([language, theme]) => !which.length || which.includes(`${language}-${theme}`));
const done = await Promise.allSettled(all.map(([language, theme]) => run(language, theme)));
for (const one of done) if (one.status === 'rejected') { console.log(String(one.reason).slice(0, 900)); process.exitCode = 1; }
site.close();
process.exit();
