// The finished app without installing it: first start, a small real job with Codex, quit, and nothing left behind.
// The sample day in the same app is looked at by sample-packaged.mjs.
// Usage: npm run dist, then node scripts/unpacked-day.mjs [new folder in the playground] [folder for pictures]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { open, playground, processesOf, wait } from './packaged.mjs';
import { start } from './shell.mjs';

const root = playground(process.argv[2] ?? `day-${Date.now()}`), out = process.argv[3] ?? 'out/unpacked-day';
if (existsSync(root)) throw new Error('The folder must be new.');
const APP = resolve('release/win-unpacked'), data = join(root, 'data'), project = join(root, 'shop');
for (const one of [project, out]) mkdirSync(one, { recursive: true });
let failed = 0;
const check = (name, good, more = '') => { console.log(good ? 'ok  ' : 'BAD ', name, good ? '' : JSON.stringify(more)); if (!good) failed++; };

/** Names and times only: the places a program could leave something without being asked. */
const real = join(process.env.APPDATA, 'Bot Office');
const listed = (folder) => { try { return readdirSync(folder).sort(); } catch { return []; } };
const timesOf = (folder, deep = 0) => { try { return readdirSync(folder, { withFileTypes: true }).flatMap((one) => { const path = join(folder, one.name); return one.isDirectory() && deep < 4 ? timesOf(path, deep + 1) : [`${path} ${statSync(path).mtimeMs}`]; }); } catch { return []; } };
const places = () => ({ home: listed(homedir()), roaming: listed(process.env.APPDATA), local: listed(process.env.LOCALAPPDATA), documents: listed(join(homedir(), 'Documents')), temp: listed(tmpdir()).filter((one) => /bot.?office/i.test(one)), app: timesOf(APP), real: timesOf(real) });
const before = places();

{
  const { page, problems, close } = await open(APP, data, { size: [1366, 768] });
  const first = await page.waitForSelector('dialog .steps', { timeout: 15_000 }).then(() => true, () => false);
  check('the first start shows the first window', first);
  await wait(3000);
  await page.screenshot({ path: join(out, 'first.jpg'), type: 'jpeg', quality: 84 });
  const about = await page.evaluate(() => window.engine.about());
  check('it says its version', JSON.stringify(about).includes(JSON.parse(readFileSync('package.json', 'utf8')).version), about);
  check('no errors at the first start', problems.length === 0, problems);
  await close();
}

const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@localhost', ...args], { cwd: project, encoding: 'utf8' });
writeFileSync(join(project, 'price.mjs'), "export const items = [{ name: 'green tea', price: 25000 }, { name: 'black tea', price: 18000 }];\n");
git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'start');
const gitWas = readFileSync(join(project, '.git/config'), 'utf8');
// the folder dialog of Windows cannot be answered from here, so the app from the sources puts project and people into the office
{
  const { app, page } = await start({ data, fresh: false, simulated: false, project, size: [1100, 700] });
  await page.evaluate(async () => {
    const { engine } = window;
    await engine.setSettings({ welcomed: true, language: 'en' });
    const { activity: _a, taskId: _t, removed: _r, ...pm } = (await engine.state()).employees.find((one) => one.id === 'pm');
    await engine.saveEmployee({ ...pm, provider: 'codex', model: 'gpt-6-luna', effort: 'low' });
    const sara = await engine.saveEmployee({ name: 'Sara', title: 'Developer', job: 'Writes code.', provider: 'codex', model: 'gpt-6-luna', effort: 'low', level: 'trusted', approver: 'ceo', extra: '', role: 'developer' });
    await engine.setRoutes([{ from: 'pm', to: sara.id }]);
    await engine.newConversation((await engine.addProject()).id, 'shop');
  });
  await app.close();
}
{
  const { page, problems, close } = await open(APP, data, { size: [1366, 768] });
  await wait(4000);
  const began = Date.now(), asked = new Set();
  await page.evaluate(async () => { const now = await window.engine.state(); await window.engine.sendToPm(now.conversations[0].id, "Let Sara add a field unit with the value 'pack' to both items in price.mjs. Nothing else, no tests."); });
  let now;
  for (;;) {
    now = await page.evaluate(() => window.engine.state());
    for (const one of now.approvals) if (one.status === 'pending' && !asked.has(one.id)) { asked.add(one.id); console.log('   asked:', one.human ?? '', one.what.slice(0, 160)); await page.evaluate(([id, say]) => window.engine.answerApproval(id, say), [one.id, one.human || one.outside ? 'refuse' : 'once']); }
    if (now.tasks.length && now.tasks.every((one) => ['accepted', 'failed', 'blocked'].includes(one.status)) && now.employees.every((one) => !one.taskId && one.activity !== 'thinking')) break;
    if (Date.now() - began > 4 * 60_000) { check('the work ends in time', false, now.tasks.map((one) => [one.title, one.status, one.reason])); break; }
    await wait(400);
  }
  console.log(`   ${Math.round((Date.now() - began) / 1000)} s, asked ${asked.size} times`, JSON.stringify(now.tasks.map((one) => [one.title, one.status, one.evidence?.warnings, one.evidence?.unproven])));
  const { items } = await import(`file:///${join(project, 'price.mjs').replaceAll('\\', '/')}`);
  check('the real work is done and accepted', now.tasks.every((one) => one.status === 'accepted') && items.length === 2 && items.every((one) => one.unit === 'pack'), items);
  check('the report names no change of Git\'s own files', now.tasks.every((one) => !(one.evidence?.warnings ?? []).length), now.tasks.map((one) => one.evidence?.warnings));
  await wait(1500);
  await page.screenshot({ path: join(out, 'job.jpg'), type: 'jpeg', quality: 84 });
  check('no errors in the window', problems.length === 0, problems);
  await close();
}
await wait(2500);
const running = [...processesOf(APP), ...processesOf(root.split(/[\\/]/).at(-1))];
check('nothing runs on', running.length === 0, running);
const after = places();
for (const [name, was] of Object.entries(before)) check(`nothing new in: ${name}`, JSON.stringify(after[name]) === JSON.stringify(was), after[name].filter((one) => !was.includes(one)));
check('the project holds the work and nothing of ours', listed(project).join() === '.git,price.mjs' && git('status', '--short').trim() === 'M price.mjs' && readFileSync(join(project, '.git/config'), 'utf8') === gitWas, [listed(project), git('status', '--short')]);
console.log('   in the data folder:', listed(data).join(', '));
console.log(failed ? `${failed} faults` : 'the finished app does real work and leaves nothing');
process.exit(failed ? 1 : 0);
