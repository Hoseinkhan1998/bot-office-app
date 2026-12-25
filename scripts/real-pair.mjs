// The same request once with two writers beside each other and once with one after the other, with the user's own accounts,
// in a throwaway project, on cheap models. Both parts add a line at the same place, so they really clash; with `clean` they do not.
// Usage: node scripts/real-pair.mjs <new project folder> <data folder> <folder for pictures> <together|turns> [clean]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { start } from './shell.mjs';
import { playground } from './playground.mjs';

const [work, office, out, how, clean] = process.argv.slice(2);
if (!how) throw new Error('Usage: node scripts/real-pair.mjs <new project folder> <data folder> <output folder> <together|turns>');
const folder = playground(work), data = playground(office);
if (existsSync(folder) || existsSync(data)) throw new Error('Both folders must be new.');
mkdirSync(out, { recursive: true });
const put = (path, text) => { mkdirSync(dirname(join(folder, path)), { recursive: true }); writeFileSync(join(folder, path), text); };
put('package.json', '{\n  "name": "shop",\n  "type": "module",\n  "scripts": { "test": "round-check && node --test" }\n}\n');
put('index.js', "export { price } from './price.js';\n");
put('price.js', "import round from 'round';\n\nexport const price = (amount) => round(amount);\n");
put('price.test.js', "import assert from 'node:assert/strict';\nimport test from 'node:test';\nimport { price } from './index.js';\n\ntest('price', () => assert.equal(price(2.5), 3));\n");
put('.gitignore', 'node_modules/\n.env\n');
put('.env', 'TEST=1\n');
// a package as an installer leaves it, with a command of its own
put('node_modules/round/package.json', '{ "name": "round", "version": "1.0.0", "type": "module", "main": "index.js", "bin": { "round-check": "cli.js" } }\n');
put('node_modules/round/index.js', 'export default Math.round;\n');
put('node_modules/round/cli.js', "#!/usr/bin/env node\nconsole.log('round-check fine');\n");
put('node_modules/.bin/round-check.cmd', '@node "%~dp0\\..\\round\\cli.js" %*\r\n');
put('node_modules/.bin/round-check', '#!/bin/sh\nexec node "$(dirname "$0")/../round/cli.js" "$@"\n');
const git = (...args) => execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@localhost', ...args], { cwd: folder, encoding: 'utf8' });
git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'first');
put('price.js', "import round from 'round';\n\n// not committed yet\nexport const price = (amount) => round(amount);\n");
const mine = () => JSON.stringify([git('ls-files', '-s'), git('for-each-ref'), git('stash', 'list'), git('rev-parse', 'HEAD')]);
const before = mine();
const packages = readdirSync(join(folder, 'node_modules'), { recursive: true }).length;

const began = Date.now();
const note = (...what) => console.log(`${((Date.now() - began) / 1000).toFixed(1)}s`, ...what);
const { app, page, problems } = await start({ data, fresh: false, simulated: false, project: folder, size: [1366, 768] });
const shot = (name) => page.screenshot({ path: join(out, `${how}-${name}.jpg`), type: 'jpeg', quality: 85 });
const state = () => page.evaluate(() => window.engine.state());
try {
  const limits = await page.evaluate(async () => (await Promise.all(['codex', 'antigravity'].map((one) => window.engine.probe(one)))).map((one) => [one.provider, one.signedIn, one.quota]));
  note('limits', JSON.stringify(limits).slice(0, 900));
  await page.evaluate(async (together) => {
    const { engine } = window;
    await engine.setSettings({ welcomed: true, language: 'fa' });
    const { activity: _a, taskId: _t, removed: _r, ...pm } = (await engine.state()).employees.find((one) => one.id === 'pm');
    await engine.saveEmployee({ ...pm, provider: 'codex', model: 'gpt-6-luna', effort: 'low' });
    const look = { antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false };
    const base = { title: 'برنامه‌نویس', job: 'Writes code and tests.', effort: 'low', level: 'trusted', approver: 'ceo', extra: '', role: 'developer', desk: null, projects: null };
    const made = [await engine.saveEmployee({ ...base, name: 'سارا', provider: 'codex', model: 'gpt-6-luna', look: { ...look, color: '#19b3a3' } }), await engine.saveEmployee({ ...base, name: 'امید', provider: 'antigravity', model: 'gemini-4-hydrogen', look: { ...look, color: '#2f7fe0' } })];
    await engine.setRoutes(made.map((one) => ({ from: 'pm', to: one.id, together })));
    const project = await engine.addProject();
    const chat = await engine.newConversation(project.id, 'shop');
    window.log = [];
    engine.subscribe((event) => { if (['apart', 'task', 'needs-ceo', 'problem', 'problem-apart', 'chore-failed'].includes(event.type)) window.log.push([event.at, event.type, event.taskId, event.data.status ?? event.data.state ?? '', event.data.reason ?? event.data.message ?? '', event.data.files ?? '']); });
    window.chat = chat.id;
  }, how === 'together');
  await page.reload();
  await page.waitForFunction(() => window.officeDebug);
  await page.evaluate(() => { window.log = []; window.engine.subscribe((event) => { if (['apart', 'task', 'needs-ceo', 'problem', 'problem-apart', 'chore-failed'].includes(event.type)) window.log.push([event.at, event.type, event.taskId, event.data.status ?? event.data.state ?? '', event.data.reason ?? event.data.message ?? '', event.data.files ?? '']); }); });
  await page.locator('.menu button').nth(1).click();
  await page.waitForSelector('.node');
  const asked = Date.now();
  await page.evaluate(async (say) => window.engine.sendToPm((await window.engine.state()).conversations[0].id, say),
    (clean ? (text) => text.replace('هر کدام تابع خودش را با یک خط تازه در آخر index.js هم export کند و', 'فایل index.js را کسی تغییر ندهد. هر کدام') : (text) => text)('دو بخش جدا دارم؛ هر کدام را به یک نفر بده، سارا بخش اول و امید بخش دوم. بخش اول: فایل discount.js با تابع discount(amount, percent) که مبلغ بعد از تخفیف را با همان round از بستهٔ round برمی‌گرداند، و discount.test.js. بخش دوم: فایل tax.js با تابع tax(amount, percent) که مبلغ با مالیات را با همان round برمی‌گرداند، و tax.test.js. هر کدام تابع خودش را با یک خط تازه در آخر index.js هم export کند و npm test را اجرا کند. کسی بررسی جدا لازم نیست.'));
  let quiet = 0, seen = 0, pictures = 0;
  while (quiet < 4 && Date.now() - began < 560000) {
    await page.waitForTimeout(700);
    const now = await state();
    for (const one of now.approvals.filter((item) => item.status === 'pending' && item.approver === 'ceo')) {
      // only the project's own tests; everything else is refused and written down
      const good = one.kind === 'command' && !one.outside && /^[^;&|]*\b(npm(\.cmd)?\s+(run\s+)?test|node\s+--test)[^;&|<>]*$/.test(one.what);
      note(good ? 'allowed:' : 'REFUSED:', now.employees.find((who) => who.id === one.employeeId)?.name, one.kind, one.what, one.unsandboxed ? '(without sandbox)' : '', one.outside ? '(outside)' : '');
      await page.evaluate(([id, answer]) => window.engine.answerApproval(id, answer).catch(() => {}), [one.id, good ? 'once' : 'refuse']);
    }
    const log = await page.evaluate(() => window.log);
    for (const [at, ...rest] of log.slice(seen)) note(`(${((at - asked) / 1000).toFixed(1)})`, rest.join(' ').slice(0, 260));
    if (log.slice(seen).some((one) => one[1] === 'apart')) await shot(`${++pictures}-${log.at(-1)[3]}`);
    seen = log.length;
    quiet = now.tasks.length && now.employees.every((one) => ['idle', 'done', 'error'].includes(one.activity)) && !now.tasks.some((one) => ['waiting', 'running', 'reported', 'returned'].includes(one.status)) ? quiet + 1 : 0;
  }
  note('from the question to the end:', Math.round((Date.now() - asked) / 1000), 's');
  const end = await state();
  for (const task of end.tasks) note(task.id, task.status, `returned ${task.returns}`, end.employees.find((one) => one.id === task.to)?.name, `${Math.round((task.evidence?.ms ?? 0) / 1000)} s`, `${task.evidence?.tokens} tokens`, JSON.stringify(task.apart), JSON.stringify(task.evidence?.commands.map((one) => [one.command.slice(0, 160), one.exitCode, one.approved, one.by])), 'files:', task.evidence?.files.map((one) => one.path).join(), 'unproven:', JSON.stringify(task.evidence?.unproven), 'warnings:', JSON.stringify(task.evidence?.warnings), 'report:', JSON.stringify(task.report?.problems));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1500);
  await page.locator('.enter').click();
  await page.waitForTimeout(1200);
  await shot('9-chat');
  const said = await page.evaluate(() => window.engine.events({ types: ['message'] }));
  note('PM:', said.filter((one) => one.employeeId === 'pm' && !one.taskId).at(-1)?.data.text);
  note('index.js:', JSON.stringify(readFileSync(join(folder, 'index.js'), 'utf8')));
  note('the user\'s Git is unchanged:', mine() === before, '| status:', git('status', '--short').trim().replaceAll('\n', ', '));
  note('packages complete:', readdirSync(join(folder, 'node_modules'), { recursive: true }).length === packages);
  const left = join(data, 'places');
  note('copies left:', existsSync(left) ? readdirSync(left).flatMap((one) => readdirSync(join(left, one))).join() : 'none');
  note('errors in the window:', problems.length, problems.join(' | ').slice(0, 300));
} catch (error) {
  note('FAILED', error.message.slice(0, 600));
  process.exitCode = 1;
} finally {
  await app.close().catch(() => {});
}
