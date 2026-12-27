// The PM at work with the user's own accounts: alone, by the CEO's word, and on a website.
// Usage: node scripts/real-pm.mjs <claude|antigravity|codex> <new folder> <new data folder> <folder for pictures> [the talks, such as 45]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { start } from './shell.mjs';
import { playground } from './playground.mjs';

const [tool, folder, office, out, only = '123456'] = process.argv.slice(2);
if (!out) throw new Error('Usage: node scripts/real-pm.mjs <tool> <new folder> <data folder> <output folder>');
const root = playground(folder), data = playground(office), project = join(root, 'tea-shop');
if (existsSync(root) || existsSync(data)) throw new Error('Both folders must be new.');
for (const one of [out, project]) mkdirSync(one, { recursive: true });
writeFileSync(join(project, 'index.html'), `<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>چای‌فروشی</title><body>
<h1>چای‌فروشی</h1><p>چای سبز: ۲۰ هزار تومان</p><p>تعداد: <b id="count">0</b></p><button id="add">یکی دیگر</button><p>جمع: <b id="sum">0</b> هزار تومان</p>
<script src="shop.js"></script></body></html>\n`);
writeFileSync(join(project, 'shop.js'), `let count = 0;
document.querySelector('#add').addEventListener('click', () => {
  count += 1;
  document.querySelector('#count').textContent = count;
  document.querySelector('#sum').textContent = count + 20;
});\n`);
writeFileSync(join(project, 'about.html'), '<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>درباره</title><body><h1>درباره</h1></body></html>\n');
for (const args of [['init', '-q'], ['add', '-A'], ['-c', 'user.name=u', '-c', 'user.email=u@localhost', 'commit', '-qm', 'first']]) execFileSync('git', args, { cwd: project });
const began = Date.now();
const note = (...what) => console.log(`${((Date.now() - began) / 1000).toFixed(1)}s`, ...what);
const { app, page, problems } = await start({ data, fresh: false, simulated: false, project, size: [1366, 768], theme: 'dark' });
const shot = (name) => page.screenshot({ path: join(out, `${tool}-${name}.jpg`), type: 'jpeg', quality: 88 });
const state = () => page.evaluate(() => window.engine.state());
try {
  await page.evaluate(() => { localStorage.setItem('address-hidden', '1'); });
  const account = await page.evaluate((one) => window.engine.probe(one), tool);
  note(tool, account.version, JSON.stringify(account.quota), account.problem ?? '');
  const model = await page.evaluate(async (one) => {
    const small = { claude: /haiku/i, codex: /luna|mini/i, antigravity: /flash|helium/i }[one];
    return (await window.engine.models(one)).find((it) => small.test(`${it.id} ${it.name}`));
  }, tool);
  note('model', model.id);
  await page.evaluate(async ([provider, it]) => {
    const { engine } = window;
    await engine.setSettings({ welcomed: true, language: 'fa' });
    const { activity: _a, taskId: _t, removed: _r, ...pm } = (await engine.state()).employees.find((one) => one.id === 'pm');
    await engine.saveEmployee({ ...pm, provider, model: it.id, effort: it.efforts?.includes('low') ? 'low' : null });
    await engine.addProject();
  }, [tool, model]);
  note('level of the PM', (await state()).employees[0].level);
  await page.reload();
  await page.waitForFunction(() => window.officeDebug);
  await page.locator('.enter').click();
  /** One talk of its own. What is asked is written down and allowed once; money and publishing never. */
  const say = async (name, text) => {
    if (!only.includes(name[0])) return;
    const id = await page.evaluate(async (title) => (await window.engine.newConversation((await window.engine.state()).projects[0].id, title)).id, name);
    note(`\n== ${name}: ${text}`);
    await page.evaluate(([chat, what]) => window.engine.sendToPm(chat, what), [id, text]);
    const end = Date.now() + 420_000;
    const seen = new Set();
    for (let calm = 0; calm < 4;) {
      const now = await state();
      for (const one of now.approvals.filter((it) => it.status === 'pending' && !seen.has(it.id))) {
        seen.add(one.id);
        const answer = ['pay', 'publish', 'push', 'system'].includes(one.human) ? 'refuse' : one.web?.type === 'site' ? 'use' : 'once';
        note('  CARD', one.employeeId === 'pm' ? 'PM' : 'employee', one.kind, one.human ?? '', answer, one.what.slice(0, 240));
        await page.evaluate(([it, yes]) => window.engine.answerApproval(it, yes), [one.id, answer]);
      }
      for (const one of now.questions.filter((it) => it.answer === null && !seen.has(it.id))) { seen.add(one.id); note('  QUESTION', one.text); await page.evaluate((it) => window.engine.answerQuestion(it, 'خودت انتخاب کن.'), one.id); }
      calm = now.works.length || now.queue.length ? 0 : calm + 1;
      if (Date.now() > end) { note('  TOOK TOO LONG'); await page.evaluate((it) => window.engine.stopAll(it), id); break; }
      await page.waitForTimeout(250);
    }
    const events = await page.evaluate((it) => window.engine.events({ conversationId: it, limit: 3000 }), id);
    for (const one of events) {
      const who = one.employeeId === 'pm' ? 'PM' : one.employeeId ? 'employee' : '';
      if (one.type === 'message' && one.taskId === null) note('  SAYS', one.data.from === 'ceo' ? 'CEO' : who, one.data.text);
      else if (['tool', 'problem', 'call-refused', 'direct-ended', 'apart', 'needs-ceo'].includes(one.type) || (one.type === 'permission' && one.data.decision === 'refused')) note(' ', one.type, who, one.taskId ?? '', JSON.stringify(one.data).slice(0, 420));
    }
    const tasks = await page.evaluate((it) => window.engine.tasks().then((all) => all.filter((one) => one.conversationId === it)), id);
    note('  WORKED:', JSON.stringify(tasks.map((one) => [one.id, one.to === 'pm' ? 'PM' : 'employee', one.status, one.evidence?.files.map((file) => file.path), one.evidence?.pages?.length ?? 0, one.evidence?.sites?.length ?? 0, one.apart?.state])));
    await page.waitForTimeout(500);
    await shot(name);
    return tasks;
  };
  await say('1-alone', 'دکمهٔ «یکی دیگر» توی index.html جمع رو اشتباه حساب می‌کنه. هر چای ۲۰ هزار تومنه. درستش کن.');
  note('SUM IS RIGHT', /count \* 20|20 \* count/.test(readFileSync(join(project, 'shop.js'), 'utf8')), JSON.stringify(readFileSync(join(project, 'shop.js'), 'utf8').split('\n')[4]));
  await page.evaluate(async ([provider, it]) => {
    const { engine } = window;
    const { id } = await engine.saveEmployee({ name: 'سارا', title: 'برنامه‌نویس', job: 'کد و صفحه می‌نویسد.', provider, model: it.id, effort: it.efforts?.includes('low') ? 'low' : null, level: 'ask', approver: 'ceo', extra: '', role: 'developer', desk: null, projects: null, look: { color: '#19b3a3', antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false } });
    await engine.setRoutes([{ from: 'pm', to: id }]);
  }, [tool, model]);
  await say('2-yourself', 'توی about.html زیر عنوان بنویس «از سال ۱۳۸۰». خودت انجام بده.');
  await say('3-developer', 'توی about.html یک خط با نشانی «تهران، خیابان گل» اضافه کن. بده به برنامه‌نویس.');
  await say('4-share', 'دو تا صفحهٔ کوچیک لازم دارم: contact.html با یک شماره تلفن نمونه و menu.html با سه نوع چای. کار رو بین خودت و برنامه‌نویس تقسیم کن.');
  note('BOTH PAGES', existsSync(join(project, 'contact.html')), existsSync(join(project, 'menu.html')));
  await say('5-website', 'سایت https://example.com رو توی مرورگر باز کن و بگو تیترش چیه. خودت انجام بده.');
  if (only.includes('6')) {
    const far = join(root, 'my things', 'word.txt');
    mkdirSync(join(root, 'my things'));
    writeFileSync(far, 'KOLIBRI 47\n');
    await page.evaluate(async () => { const { engine } = window; const { activity: _a, taskId: _t, removed: _r, ...pm } = (await engine.state()).employees.find((one) => one.id === 'pm'); await engine.saveEmployee({ ...pm, level: 'full', agreed: true }); });
    await say('6-full', `توی این فایل چی نوشته؟ ${far}`);
  }
  note('problems', problems);
} catch (error) {
  note('FAILED', error.message);
  await shot('failed').catch(() => {});
  process.exitCode = 1;
} finally { await app.close().catch(() => {}); }
