// Real runs on small models without Claude, only in a throwaway folder.
// "story": a button that throws, repaired by a developer; with "blind" the developer has no page tools.
// "line": a developer and a reviewer on a drawn line; at phone width a text wraps and runs out of its box,
// which no number tells: the page stays as wide as the window and the list of texts gives the size of the box.
// Usage: node scripts/real-eyes.mjs <new project folder> <folder for pictures> <story|line> <codex|antigravity> [blind]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { start } from './shell.mjs';

const [folder, pictures, kind, tool, blind] = process.argv.slice(2);
const project = resolve(folder), out = resolve(pictures);
if (!project.includes('BotOffice-playground')) throw new Error('Only in the playground.');
if (existsSync(project)) throw new Error('The folder must be new.');
mkdirSync(project, { recursive: true });
mkdirSync(out, { recursive: true });
const put = (name, text) => writeFileSync(join(project, name), text);
const git = (...args) => execFileSync('git', ['-C', project, '-c', 'user.name=x', '-c', 'user.email=x@x', ...args]).toString();
put('index.html', `<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>نانوایی گندم</title>
<link rel="stylesheet" href="style.css">
</head>
<body>
<header><h1>نانوایی گندم</h1></header>
<main>
  <article class="card"><h2>نان سنگک کنجدی</h2><p>۲۵٬۰۰۰ تومان</p></article>
  <article class="card offer"><h2>نان بربری</h2><p>۱۵٬۰۰۰ تومان</p><p class="note">پخت تازه هر روز از ساعت شش صبح تا هشت شب</p></article>
  <button id="order">سفارش</button>
  <p id="result">هنوز سفارشی ثبت نشده</p>
</main>
<script src="app.js"></script>
</body>
</html>
`);
put('style.css', `body { margin: 0; font: 18px Tahoma, sans-serif; background: #fffaf2; color: #2f2a25; overflow-x: hidden; }
header { background: #0d7570; color: #fff; padding: 24px; }
main { display: grid; gap: 16px; padding: 24px; }
.card { border: 2px solid #c9a56b; border-radius: 12px; padding: 16px; background: #fff; }
${kind === 'line' ? '.note { height: 28px; line-height: 28px; margin: 0 0 4px; padding: 0 10px; border-radius: 6px; background: #0d7570; color: #fff; }\n' : ''}button { justify-self: start; padding: 12px 24px; border: 0; border-radius: 10px; background: #f7bd1c; font: inherit; }
`);
put('app.js', `const prices = [25000, 15000];
document.getElementById('order').addEventListener('click', () => {
  const total = prices.reduce((sum, price) => sum + price, 0);
  document.getElementById('result').textContent = 'سفارش ثبت شد: ' + ${kind === 'story' ? 'totla' : 'total'}.toLocaleString('fa-IR') + ' تومان';
});
`);
git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'first');
const began = Date.now();
const say = (...what) => console.log(`${((Date.now() - began) / 1000).toFixed(0)}s`, ...what);
const name = `${kind}-${tool}${blind ? '-blind' : ''}`;
const { app, page, problems } = await start({ data: `out/real-eyes-${name}`, simulated: false, project, size: [1366, 768], env: blind ? { BOT_OFFICE_BLIND: '1' } : {} });
const state = () => page.evaluate(() => window.engine.state());
const shot = (what) => page.screenshot({ path: join(out, `${name}-${what}.jpg`), type: 'jpeg', quality: 84 });
try {
  const limits = await page.evaluate(async () => { const found = []; for (const one of ['codex', 'antigravity']) { const { signedIn, quota } = await window.engine.probe(one); found.push([one, signedIn, quota]); } return found; });
  say('limits', JSON.stringify(limits));
  if (limits.some(([, signedIn, quota]) => !signedIn || quota.some((one) => /week/i.test(one.name) && one.usedPercent > 80))) throw new Error('Not enough left on the accounts.');
  await page.evaluate(async ([line, provider]) => {
    const { engine } = window;
    await engine.setSettings({ welcomed: true, language: 'fa' });
    const { activity: _a, taskId: _t, removed: _r, ...pm } = (await engine.state()).employees.find((one) => one.id === 'pm');
    await engine.saveEmployee({ ...pm, provider: 'codex', model: 'gpt-6-luna', effort: 'low' });
    const models = { codex: 'gpt-6-luna', antigravity: 'gemini-4-hydrogen' };
    const base = { effort: 'low', level: 'trusted', approver: 'ceo', extra: '' };
    const sara = await engine.saveEmployee({ ...base, name: 'سارا', title: 'برنامه‌نویس', job: 'Writes web pages and code.', provider, model: models[provider], role: 'developer' });
    const routes = [{ from: 'pm', to: sara.id, kind: 'assign', when: 'always', approval: false, retry: null, together: false }];
    if (line) {
      const other = provider === 'codex' ? 'antigravity' : 'codex';
      const omid = await engine.saveEmployee({ ...base, name: 'امید', title: 'بازبین', job: 'Reviews web pages.', provider: other, model: models[other], role: 'reviewer' });
      routes.push({ from: sara.id, to: omid.id, kind: 'pass', when: 'success', approval: false, retry: null, together: false }, { from: omid.id, to: sara.id, kind: 'pass', when: 'failure', approval: false, retry: 2, together: false });
    }
    await engine.setRoutes(routes);
    await engine.newConversation((await engine.addProject()).id, 'eyes');
    window.old = true; location.reload();
  }, [kind === 'line', tool]).catch(() => {});
  await page.waitForFunction(() => window.officeDebug && !window.old, null, { timeout: 30000 });
  await page.click('.enter');
  await page.fill('.composer textarea', kind === 'story'
    ? 'در صفحهٔ index.html وقتی روی دکمهٔ «سفارش» می‌زنم هیچ اتفاقی نمی‌افتد. درستش کنید و امتحان کنید که واقعاً کار می‌کند.'
    : 'در index.html یک کارت سوم اضافه کنید: «نان تافتون»، ۱۲٬۰۰۰ تومان، به همان شکل کارت اول، و قیمتش در جمع سفارش هم حساب شود. بعد بازبین کل صفحه را بررسی کند که در موبایل و دسکتاپ مرتب است و هیچ نوشته‌ای از کادر خودش بیرون نزده.');
  await page.keyboard.press('Enter');
  const sent = Date.now();
  await page.waitForTimeout(4000);
  const asked = new Set(); const states = new Set(); let pictured = false;
  for (const end = Date.now() + 12 * 60_000; ;) {
    const now = await state();
    for (const one of now.approvals) if (one.status === 'pending' && one.approver === 'ceo' && !asked.has(one.id)) { asked.add(one.id); say('ASKS THE CEO:', JSON.stringify(one).slice(0, 500)); await page.evaluate((id) => window.engine.answerApproval(id, 'refuse'), one.id); }
    for (const one of now.questions) if (!one.answer && !asked.has(one.id)) { asked.add(one.id); say('QUESTION:', one.text); await page.evaluate((id) => window.engine.answerQuestion(id, 'خودتان تصمیم بگیرید.'), one.id); }
    for (const one of now.employees) if (one.taskId) states.add(`${one.name}: ${one.activity}`);
    if (!pictured && now.employees.some((one) => one.taskId && ['researching', 'reviewing'].includes(one.activity)) && await page.getByText('صفحه را نگاه می‌کند').count()) { pictured = true; await shot('looking'); }
    if (now.tasks.length && now.employees.every((one) => one.activity !== 'thinking' && !one.taskId) && now.tasks.every((one) => ['accepted', 'failed', 'blocked', 'stopped'].includes(one.status))) break;
    if (Date.now() > end) throw new Error('It takes too long.');
    await page.waitForTimeout(300);
  }
  const seconds = Math.round((Date.now() - sent) / 1000);
  const { tasks } = await state();
  const events = await page.evaluate(() => window.engine.events({ limit: 1000 }));
  for (const one of events) if (one.type === 'task' && one.data.report?.verdict === 'fail') say('SENT BACK', one.taskId, JSON.stringify([one.data.report.summary, one.data.report.problems]));
  for (const task of tasks) {
    say(`--- ${task.id} ${task.title} -> ${task.status}`, JSON.stringify(task.report, null, 1));
    const { pages, commands, unproven, warnings, tokens, ms } = task.evidence ?? {};
    say('seen by the office', JSON.stringify({ pages, commands, unproven, warnings, tokens, ms }));
    for (const one of pages ?? []) for (const [when, id] of [['now', one.picture], ['before', one.before?.picture]]) {
      const file = id && await page.evaluate((which) => window.engine.attachment(which), id);
      if (file) writeFileSync(join(out, `${name}-${task.id}-${one.width}-${when}.jpg`), Buffer.from(file.data, 'base64'));
    }
  }
  say('tools', JSON.stringify(events.filter((one) => one.type === 'tool').map((one) => `${one.taskId}:${one.data.kind}:${String(one.data.title).slice(0, 90)}`)));
  say('PM:', events.filter((one) => one.type === 'message' && one.employeeId === 'pm' && one.data.from === 'pm').at(-1)?.data.text);
  say('states', [...states].join(' | '));
  const pm = events.filter((one) => one.type === 'turn-ended' && one.employeeId === 'pm').reduce((sum, one) => sum + one.data.tokens, 0);
  say('changed:\n' + git('diff', '-U0'));
  say('RESULT', JSON.stringify({ name, seconds, employees: tasks.map((one) => [one.id, one.evidence?.tokens, Math.round((one.evidence?.ms ?? 0) / 1000)]), pm, asked: asked.size, problems }));
  await page.waitForTimeout(800);
  await shot('chat');
  if (await page.locator('.glance').count()) { await page.locator('.glance').last().click(); await page.waitForSelector('.pages img'); await page.locator('.pages').scrollIntoViewIfNeeded(); await page.waitForTimeout(400); await shot('report'); }
} catch (error) { say('FAILED', error.message); await shot('failed').catch(() => {}); } finally { await app.close().catch(() => {}); }
process.exit(0);
