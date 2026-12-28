// Ends the real app in the middle of work, as a crash does, with two people writing in separate copies (simulated team), and starts it again.
// Playwright's own process is only a starter: ending that one would leave the app running and prove nothing.
// Usage: node scripts/crash.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { start, untilState } from './shell.mjs';

let failed = 0;
const check = (name, good, more = '') => { console.log(good ? 'ok  ' : 'FAIL', name, good ? '' : more); if (!good) failed++; };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const setup = { data: 'out/crash', size: [1280, 720] };
let { app, page, work } = await start(setup);
const git = (...args) => execFileSync('git', ['-c', 'user.name=u', '-c', 'user.email=u@localhost', ...args], { cwd: work, encoding: 'utf8' });
const notes = () => readdirSync(work).filter((one) => one.startsWith('note-')).length;
try {
  git('init', '-q');
  writeFileSync(join(work, 'a.txt'), 'a\n');
  git('add', '-A'); git('commit', '-qm', 'first');
  writeFileSync(join(work, 'a.txt'), 'not committed\n');
  const mine = () => JSON.stringify([git('status', '--porcelain', 'a.txt'), git('ls-files', '-s'), git('for-each-ref'), git('stash', 'list')]);
  const before = mine();
  await page.evaluate(async () => {
    const { desk: engine } = window;
    await engine.setSettings({ welcomed: true, language: 'en' });
    const project = await engine.addProject();
    await engine.newConversation(project.id, 'crash');
    const look = { color: '#19b3a3', antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false };
    const made = [];
    for (const name of ['Sara', 'Amir']) made.push(await engine.saveEmployee({ name, title: 'Writer', job: '', provider: 'fake', model: 'fake', effort: null, level: 'ask', approver: 'ceo', extra: '', role: 'writer', desk: null, look }));
    await engine.setRoutes(made.map((one) => ({ from: 'pm', to: one.id, together: true })));
    await engine.sendToPm((await engine.state()).conversations[0].id, 'write a note beside each other until the crash');
  });
  await untilState(page, (s) => s.tasks.length === 2 && s.tasks.every((one) => one.apart?.state === 'separate' && one.status === 'running'));
  await page.waitForTimeout(1200);
  const pid = await app.evaluate(() => process.pid);
  check('the app is another process than the one that was started', pid !== app.process().pid, `${pid}`);
  process.kill(pid, 'SIGKILL');
  for (let i = 0; i < 50 && alive(pid); i++) await new Promise((done) => setTimeout(done, 100));
  check('the app is really gone', !alive(pid));
  await app.close().catch(() => {});

  ({ app, page } = await start({ ...setup, fresh: false }));
  check('a second start is a new process', (await app.evaluate(() => process.pid)) !== pid);
  await untilState(page, (s) => s.tasks.length === 2 && s.tasks.every((one) => one.status === 'interrupted' && one.apart?.state === 'kept'));
  check('both tasks are half done and their copies are kept', true);
  await page.waitForTimeout(1500);
  check('nobody started by itself', await page.evaluate(async () => (await window.desk.state()).employees.every((one) => !one.taskId)));
  check('the project has nothing half done', notes() === 0);
  await page.evaluate(async () => { for (const one of (await window.desk.state()).tasks) await window.desk.continueTask(one.id); });
  await untilState(page, (s) => s.tasks.every((one) => one.apart?.state === 'joined'));
  check('after "continue" both are in the project', notes() === 2, String(notes()));
  check('the user\'s Git is as it was', mine() === before);
  const home = join('out/crash', 'simulated-places');
  await page.waitForTimeout(1500);
  check('no copy is left', !existsSync(home) || readdirSync(home).every((one) => !readdirSync(join(home, one)).some((name) => /^T/.test(name))));

  // the PM itself, in the middle of its own work
  await page.evaluate(async () => { const { desk: engine } = window; await engine.sendToPm((await engine.newConversation((await engine.state()).projects[0].id, 'own')).id, 'do it yourself'); });
  await untilState(page, (s) => s.approvals.some((one) => one.status === 'pending' && one.employeeId === 'pm'));
  const own = await app.evaluate(() => process.pid);
  process.kill(own, 'SIGKILL');
  for (let i = 0; i < 50 && alive(own); i++) await new Promise((done) => setTimeout(done, 100));
  await app.close().catch(() => {});
  ({ app, page } = await start({ ...setup, fresh: false }));
  await untilState(page, (s) => s.works.length === 0 && s.conversations.some((one) => one.title === 'own' && one.state === 'failed'));
  check('the work of the PM is broken off and nothing goes on by itself', true);
  await page.evaluate(async () => { const { desk: engine } = window; await engine.sendToPm((await engine.state()).conversations.find((one) => one.title === 'own').id, 'go on yourself'); });
  await untilState(page, (s) => s.approvals.some((one) => one.status === 'pending' && one.employeeId === 'pm'));
  await page.evaluate(async () => { const { desk: engine } = window; await engine.answerApproval((await engine.state()).approvals.find((one) => one.status === 'pending').id, 'once'); });
  await untilState(page, (s) => s.tasks.some((one) => one.to === 'pm' && one.status === 'accepted'));
  check('after "go on" the PM finishes it', existsSync(join(work, 'title.txt')));
} catch (error) { check(error.message.slice(0, 500), false); }
await app.close().catch(() => {});
process.exit(failed ? 1 : 0);
