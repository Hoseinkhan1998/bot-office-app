// One real small task with Codex in the installed app. The app, its data and the project lie in folders with Persian names and
// spaces. Two people write at once in separate copies; one of them looks at the page, and then the user opens it in the browser.
// Usage: npm run dist, then node scripts/real-installed.mjs <new folder in the playground> <folder for pictures>
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { install, open, playground, processesOf, uninstall, wait } from './packaged.mjs';
import { start } from './shell.mjs';

const root = playground(process.argv[2]), out = process.argv[3] ?? 'out/real-installed';
if (existsSync(root)) throw new Error('The folder must be new.');
const home = join(root, 'برنامه نصب شده'), data = join(root, 'کاربر علی', 'داده دفتر'), project = join(root, 'پروژه من', 'فروشگاه چای');
for (const one of [data, project, out]) mkdirSync(one, { recursive: true });
let failed = 0;
const check = (name, good, more = '') => { console.log(good ? 'ok  ' : 'BAD ', name, good ? '' : JSON.stringify(more)); if (!good) failed++; };
writeFileSync(join(project, 'index.html'), '<!doctype html>\n<html lang="fa" dir="rtl">\n<head><meta charset="utf-8"><title>فروشگاه چای</title></head>\n<body><h1>فروشگاه چای</h1><p>خوش آمدید</p></body>\n</html>\n');
writeFileSync(join(project, 'price.mjs'), "// قیمت‌ها به تومان\nexport const items = [{ name: 'چای سبز', price: 25000 }, { name: 'چای سیاه', price: 18000 }];\n");
const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: project, encoding: 'utf8' });
git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'start');
{
  const { app, page } = await start({ data, fresh: false, simulated: false, project, size: [1100, 700] });
  await page.evaluate(async () => {
    const { engine } = window;
    await engine.setSettings({ welcomed: true, language: 'fa' });
    const { activity: _a, taskId: _t, removed: _r, ...pm } = (await engine.state()).employees.find((one) => one.id === 'pm');
    await engine.saveEmployee({ ...pm, provider: 'codex', model: 'gpt-6-luna', effort: 'low' });
    const base = { job: 'Writes web pages and code.', provider: 'codex', model: 'gpt-6-luna', effort: 'low', level: 'trusted', approver: 'ceo', extra: '', role: 'developer' };
    const sara = await engine.saveEmployee({ ...base, name: 'سارا', title: 'طراح صفحه' }), omid = await engine.saveEmployee({ ...base, name: 'امید', title: 'برنامه‌نویس' });
    await engine.setRoutes([{ from: 'pm', to: sara.id, together: true }, { from: 'pm', to: omid.id, together: true }]);
    await engine.newConversation((await engine.addProject()).id, 'فروشگاه');
  });
  await app.close();
}
try {
  check('it installs into a folder with a Persian name', (await install(home)) === 0 && existsSync(join(home, 'Bot Office.exe')));
  const { page, problems, close } = await open(home, data, { size: [1366, 768] });
  const shot = (name) => page.screenshot({ path: join(out, `${name}.jpg`), type: 'jpeg', quality: 84 });
  await page.waitForSelector('canvas');
  await wait(5000);
  for (const [button, name] of [['استخدام', 'hire'], ['گردش کار', 'flow'], ['گزارش‌ها', 'reports'], ['حساب‌ها', 'accounts'], ['تنظیمات', 'settings']]) {
    await page.getByRole('button', { name: button, exact: true }).click();
    const there = await page.waitForSelector(name === 'flow' ? '.flowview' : 'dialog[open]', { timeout: 5000 }).then(() => true, () => false);
    check(`the window "${button}" opens`, there);
    if (name === 'settings') { await page.locator('.about').scrollIntoViewIfNeeded(); await wait(400); await shot('about-fa'); await page.getByRole('button', { name: 'English', exact: true }).click(); await page.locator('.about').scrollIntoViewIfNeeded(); await wait(400); await shot('about-en'); await page.getByRole('button', { name: 'فارسی', exact: true }).click(); }
    await page.keyboard.press('Escape');
    await page.waitForSelector(name === 'flow' ? '.flowview' : 'dialog[open]', { state: 'detached', timeout: 5000 }).catch(async () => { await page.locator('dialog[open] button').first().click(); });
  }
  await page.getByRole('button', { name: /پیام به مدیر پروژه/ }).first().click();
  await page.locator('.composer textarea').fill('دو کار جدا و هم‌زمان: سارا در index.html رنگ عنوان را سبز تیره کند و با ابزار صفحه نتیجه را ببیند. امید در price.mjs به هر کالا فیلد unit با مقدار «بسته» اضافه کند.');
  await page.locator('.composer textarea').press('Enter');
  const began = Date.now(), asked = new Set();
  let now, most = 0;
  for (;;) {
    now = await page.evaluate(() => window.engine.state());
    most = Math.max(most, now.tasks.filter((one) => one.status === 'running').length);
    for (const one of now.approvals) if (one.status === 'pending' && !asked.has(one.id)) { asked.add(one.id); console.log('   asked:', one.what.slice(0, 200)); await page.evaluate((id) => window.engine.answerApproval(id, 'refuse'), one.id); }
    for (const one of now.questions) if (!one.answer && !asked.has(one.id)) { asked.add(one.id); await page.evaluate((id) => window.engine.answerQuestion(id, 'خودتان تصمیم بگیرید.'), one.id); }
    if (now.tasks.length > 1 && now.employees.every((one) => one.activity !== 'thinking' && !one.taskId) && now.tasks.every((one) => ['accepted', 'failed', 'blocked'].includes(one.status) && !['working', 'waiting', 'joining'].includes(one.apart?.state))) break;
    if (Date.now() - began > 5 * 60_000) { check('the work ends in time', false, now.tasks.map((one) => [one.title, one.status, one.reason, one.apart])); break; }
    await wait(400);
  }
  console.log(`   ${Math.round((Date.now() - began) / 1000)} s`, JSON.stringify(now.tasks.map((one) => ({ title: one.title, status: one.status, apart: one.apart?.state, reason: one.reason, pages: one.evidence?.pages?.length ?? 0, tokens: one.evidence?.tokens, unproven: one.evidence?.unproven }))));
  const html = readFileSync(join(project, 'index.html'), 'utf8'), price = readFileSync(join(project, 'price.mjs'), 'utf8');
  check('both works are in the project, with their letters', html.includes('فروشگاه چای') && /style|color/i.test(html) && price.includes('چای سبز') && price.includes('چای سیاه') && price.includes('بسته'), { html, price });
  check('both wrote at the same time', most === 2, most);
  check('the page was looked at', now.tasks.some((one) => one.evidence?.pages?.length));
  await wait(800);
  await shot('chat');
  await page.evaluate(async () => { const { id } = (await window.engine.state()).projects[0]; await window.browser.newTab().catch(() => {}); const { page: there } = await window.browser.runnable(id); if (there) await window.browser.run(id, null, ''); });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'مرورگر', exact: true }).click();
  await wait(3000);
  const seen = await page.evaluate(() => window.browser.state());
  const address = seen.runs[0]?.address;
  check('the project can be served', Boolean(address), seen);
  if (address) { await page.evaluate((to) => window.browser.go(to), address); await wait(2500); }
  const tab = (await page.evaluate(() => window.browser.state())).tabs.at(-1);
  check('the browser of the user shows it', tab?.title === 'فروشگاه چای' && !tab.fault, tab);
  check('no errors in the window', problems.length === 0, problems);
  await close();
  check('nothing runs on', processesOf('BotOffice-playground').length === 0, processesOf('BotOffice-playground'));
} finally { await uninstall(home); }
console.log(failed ? `${failed} faults` : 'the installed app does real work');
process.exit(failed ? 1 : 0);
