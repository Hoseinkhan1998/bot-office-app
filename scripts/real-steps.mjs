// Steps, thoughts and actions with the user's own accounts: when each step was ticked, beside what was really done then.
// Usage: node scripts/real-steps.mjs <claude|antigravity|codex|team> <new folder> <new data folder> <folder for pictures> [talks: 1 list, 2 without a list, 3 a hard question]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { start } from './shell.mjs';
import { playground } from './playground.mjs';

const [tool, folder, office, out, only = '1'] = process.argv.slice(2);
if (!out) throw new Error('Usage: node scripts/real-steps.mjs <tool> <new folder> <data folder> <output folder> [talks]');
const root = playground(folder), data = playground(office), project = join(root, 'tea-shop');
if (existsSync(root) || existsSync(data)) throw new Error('Both folders must be new.');
for (const one of [out, project]) mkdirSync(one, { recursive: true });
const files = {
  'index.html': `<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>چای‌فروشی</title><body>
<h1>چای‌فروشی</h1><p>چای سبز: ۲۰ هزار تومان</p><p>تعداد: <b id="count">0</b></p><button id="add">یکی دیگر</button><p>جمع: <b id="sum">0</b> هزار تومان</p>
<script type="module" src="shop.js"></script></body></html>\n`,
  'shop.js': `import { total } from './total.js';
let count = 0;
document.querySelector('#add').addEventListener('click', () => {
  count += 1;
  document.querySelector('#count').textContent = count;
  document.querySelector('#sum').textContent = total(count);
});\n`,
  'total.js': 'export const total = (count) => count + 20;\n',
  'package.json': '{ "name": "tea-shop", "type": "module", "private": true }\n',
};
const fresh = () => { for (const [name, text] of Object.entries(files)) writeFileSync(join(project, name), text); };
fresh();
for (const args of [['init', '-q'], ['add', '-A'], ['-c', 'user.name=u', '-c', 'user.email=u@localhost', 'commit', '-qm', 'first']]) execFileSync('git', args, { cwd: project });
const began = Date.now();
const note = (...what) => console.log(`${((Date.now() - began) / 1000).toFixed(1)}s`, ...what);
const { app, page, problems } = await start({ data, fresh: false, simulated: false, project, size: [1366, 768], theme: 'dark' });
const shot = (name) => page.screenshot({ path: join(out, `${tool}-${name}.png`) });
const state = () => page.evaluate(() => window.engine.state());
const tools = tool === 'team' ? ['claude', 'codex', 'antigravity'] : [tool];
try {
  await page.evaluate(() => { localStorage.setItem('address-hidden', '1'); });
  const models = {};
  for (const one of tools) {
    const account = await page.evaluate((it) => window.engine.probe(it), one);
    note(one, account.version, 'without', JSON.stringify(account.without ?? []), JSON.stringify(account.quota), account.problem ?? '');
    if (account.quota.some((it) => it.usedPercent > 80)) throw new Error('A limit is nearly used up.');
    models[one] = await page.evaluate(async (it) => {
      const small = { claude: /haiku/i, codex: /luna|mini/i, antigravity: /flash|helium/i }[it];
      return (await window.engine.models(it)).find((m) => small.test(`${m.id} ${m.name}`));
    }, one);
    note('model', models[one].id);
  }
  const pick = (one, wanted = 'low') => ({ provider: one, model: models[one].id, effort: models[one].efforts?.includes(wanted) ? wanted : null });
  const pm = (what) => page.evaluate(async (it) => {
    const { activity: _a, taskId: _t, removed: _r, ...old } = (await window.engine.state()).employees.find((one) => one.id === 'pm');
    await window.engine.saveEmployee({ ...old, ...it });
  }, what);
  await page.evaluate(async () => { await window.engine.setSettings({ welcomed: true, language: 'fa' }); await window.engine.addProject(); });
  await pm({ ...pick(tools[0]), level: 'trusted' });
  if (tool === 'team') {
    await page.evaluate(async (list) => {
      const ids = [];
      for (const [name, title, what] of list) ids.push((await window.engine.saveEmployee({ name, title, job: 'کد و صفحه می‌نویسد.', ...what, level: 'trusted', approver: 'ceo', extra: '', role: 'developer', desk: null, projects: null, look: { color: '#19b3a3', antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false } })).id);
      await window.engine.setRoutes(ids.map((to) => ({ from: 'pm', to, together: true })));
    }, [['سارا', 'برنامه‌نویس', pick('codex')], ['امید', 'طراح', pick('antigravity')]]);
  }
  await page.reload();
  await page.waitForFunction(() => window.officeDebug);
  await page.locator('.enter').click();
  const say = async (name, text) => {
    // written into the window itself, so that the pictures show it
    if (await page.locator('.flow article').count()) await page.locator('.chat [data-do=new]').click();
    await page.waitForTimeout(1000);
    const old = (await state()).conversations.map((one) => one.id);
    note(`\n== ${name}: ${text}`);
    await page.locator('.composer textarea').fill(text);
    await page.keyboard.press('Enter');
    let id;
    while (!id) { await page.waitForTimeout(50); id = (await state()).conversations.find((one) => !old.includes(one.id))?.id; }
    const end = Date.now() + 480_000, seen = new Set(), known = {};
    let most = 0;
    for (let calm = 0; calm < 15;) {
      const now = await state();
      for (const one of now.approvals.filter((it) => it.status === 'pending' && !seen.has(it.id))) {
        seen.add(one.id);
        const answer = one.human ? 'refuse' : 'once';
        note('  CARD', one.kind, one.human ?? '', answer, one.what.slice(0, 200));
        await page.evaluate(([it, yes]) => window.engine.answerApproval(it, yes), [one.id, answer]);
      }
      for (const one of now.questions.filter((it) => it.answer === null && !seen.has(it.id))) { seen.add(one.id); note('  QUESTION', one.text); await page.evaluate((it) => window.engine.answerQuestion(it, 'خودت انتخاب کن.'), one.id); }
      const courses = await page.evaluate((it) => window.engine.courses(it), id);
      for (const one of courses) {
        const line = one.steps.map((step) => ({ open: '_', now: '>', done: 'x' })[step.state]).join('');
        if (!line || known[one.id] === line) continue;
        if (!known[one.id]) note('  LIST', one.employeeId === 'pm' ? 'PM' : one.taskId, JSON.stringify(one.steps.map((step) => step.text)));
        known[one.id] = line;
        const whole = await page.evaluate((it) => window.engine.course(it), one.id);
        const last = whole.parts.filter((part) => part.what === 'act').at(-1);
        note('   ', one.employeeId === 'pm' ? 'PM' : one.taskId, line, `files ${one.files} commands ${one.commands}`, 'last:', last ? `${last.kind} ${last.acts.at(-1).name.slice(0, 90)} ${last.acts.at(-1).state}` : '-');
      }
      const busy = now.works.filter((one) => !one.waits).length;
      if (Object.keys(known).length > most) { most = Object.keys(known).length; await page.waitForTimeout(1200); await shot(`${name}-running-${most}`); }
      calm = now.works.length || now.queue.length ? 0 : calm + 1;
      if (busy > 1 && !seen.has(`busy${busy}`)) { seen.add(`busy${busy}`); await page.waitForTimeout(3000); await shot(`${name}-together-${busy}`); }
      if (Date.now() > end) { note('  TOOK TOO LONG'); await page.evaluate((it) => window.engine.stopAll(it), id); break; }
      await page.waitForTimeout(200);
    }
    for (const one of (await page.evaluate(async (it) => Promise.all((await window.engine.courses(it)).map((head) => window.engine.course(head.id))), id)).filter(Boolean)) {
      note(`  COURSE ${one.employeeId === 'pm' ? 'PM' : one.employeeId.slice(0, 4)} ${one.taskId ?? ''} ${one.ended} ${((one.endedAt - one.startedAt) / 1000).toFixed(0)}s files ${one.files} commands ${one.commands} steps ${one.steps.map((step) => step.state).join()}`);
      for (const part of one.parts) console.log('    ', part.what === 'act' ? `[${part.kind}] ${part.acts.map((act) => `${act.name.replaceAll('\n', ' ').slice(0, 100)} ${act.state}`).join(' | ')}` : `${part.what}: ${part.text.trim().replaceAll('\n', ' / ').slice(0, 700)}`);
    }
    for (const one of await page.evaluate((it) => window.engine.events({ conversationId: it, limit: 3000 }), id)) {
      if (one.type === 'message' && one.taskId === null) note('  SAYS', one.data.from === 'ceo' ? 'CEO' : one.employeeId === 'pm' ? 'PM' : 'employee', one.data.text);
      else if (['problem', 'direct-ended', 'session'].includes(one.type)) note(' ', one.type, JSON.stringify(one.data).slice(0, 200), 'TOKENS', JSON.stringify(one.data.tokens));
    }
    await page.waitForTimeout(700);
    await shot(`${name}-folded`);
    if (await page.locator('.facts-seen > summary').count()) { await page.locator('.facts-seen > summary').last().click(); await page.waitForTimeout(900); await shot(`${name}-opened`); }
  };
  const change = 'توی این پروژه چهار کار لازم دارم: ۱) جمع کل در total.js غلطه، هر چای ۲۰ هزار تومنه. ۲) یک دکمهٔ «یکی کمتر» که زیر صفر نره. ۳) از سه چای به بالا بنویسه «ارسال رایگان». ۴) یک تست با node --test برای total.js بنویس و اجراش کن.';
  if (tool === 'team') await say('1-team', 'سه کار جدا از هم، همزمان: برنامه‌نویس جمع کل در total.js رو درست کنه (هر چای ۲۰ هزار تومنه) و با node --test برایش تست بنویسه و اجرا کنه. طراح یک صفحهٔ about.html با عنوان، نشانی نمونه و ساعت کار بسازه و از index.html بهش لینک بده. خودت هم یک README.md کوتاه بنویس که بگه پروژه چیه و چطور اجرا می‌شه. آخرش خلاصه بگو.');
  else {
    if (only.includes('1')) await say('1-list', change);
    if (only.includes('2')) { fresh(); for (const one of readdirSync(project).filter((name) => /test/.test(name))) execFileSync('git', ['clean', '-fdq', '--', one], { cwd: project }); await say('2-without', `${change} فهرست قدم‌ها ننویس.`); }
    if (only.includes('3')) { await pm({ ...pick(tool, 'medium'), level: 'read' }); await say('3-hard', 'صد زندانی و صد جعبه: شمارهٔ زندانی‌ها در جعبه‌ها پخش شده، هر کس فقط پنجاه جعبه را باز می‌کند و همه باید شمارهٔ خود را پیدا کنند. بهترین روش چیست، چرا بهترین است، و احتمالش دقیقاً چقدر است؟ خوب فکر کن و در پنج خط جواب بده.'); }
  }
  note('problems', problems);
} catch (error) {
  note('FAILED', error.message);
  await shot('failed').catch(() => {});
  process.exitCode = 1;
} finally { await app.close().catch(() => {}); }
