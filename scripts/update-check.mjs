// An office from the time of an older version, with people, chats, tasks, notes and settings, opened by this version: nothing may
// be missing. The old office is filled by the scripted team of the old sources, so it costs nothing. Both programs are the ones
// out of the installers, unpacked: an installation of the user on this computer is not touched.
// Usage: node scripts/update-check.mjs <old app, unpacked> <new app, unpacked> <folder with the built old sources> <new folder in the playground> <folder for pictures>
import { existsSync, mkdirSync, renameSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { open, playground, processesOf, wait } from './packaged.mjs';

const [old, fresh] = process.argv.slice(2, 4).map((one) => resolve(one)), sources = playground(process.argv[4]), root = playground(process.argv[5]), out = resolve(process.argv[6]);
if (existsSync(root) || ![old, fresh].every((one) => existsSync(join(one, 'Bot Office.exe')))) throw new Error('The folder must be new and both apps there.');
const data = join(root, 'data'), project = join(root, 'فروشگاه');
for (const one of [project, out]) mkdirSync(one, { recursive: true });
let failed = 0;
const check = (name, good, more = '') => { console.log(good ? 'ok  ' : 'BAD ', name, good ? '' : JSON.stringify(more).slice(0, 1500)); if (!good) failed++; };
/** What a person would miss. */
const kept = (page) => page.evaluate(async () => {
  const { desk: engine } = window;
  const { employees, conversations, notes, routes, projects, tasks, settings } = await engine.state();
  const events = [];
  for (const one of conversations) events.push(await engine.events({ conversationId: one.id, limit: 1000 }));
  // since 1.8 a person belongs to one project, and where the cards stand is no setting any more
  for (const one of employees) { delete one.projects; delete one.projectId; }
  delete settings.places;
  return { employees, conversations, notes, routes, projects, tasks, settings, events };
});
/** Whatever the old one knew and the new one knows differently. New things are none. */
const lost = (before, after, at = '') => (before !== null && typeof before === 'object'
  ? Object.keys(before).flatMap((key) => lost(before[key], after?.[key], `${at}.${key}`))
  : before === after ? [] : [`${at}: ${before} -> ${after}`]);
{
  const here = process.cwd();
  process.chdir(sources);
  const { start, untilState } = await import(pathToFileURL(join(sources, 'scripts/shell.mjs')));
  const { app, page } = await start({ data, fresh: false, project, size: [1366, 768] });
  await page.evaluate(async () => {
    const { engine } = window;
    await engine.setSettings({ welcomed: true, language: 'fa', maxAgents: 4 });
    const base = { job: 'Writes code.', provider: 'fake', model: 'fake', effort: null, approver: 'ceo', extra: 'با دقت' };
    const sara = await engine.saveEmployee({ ...base, name: 'سارا', title: 'برنامه‌نویس', level: 'full', role: 'developer' });
    const omid = await engine.saveEmployee({ ...base, name: 'امید', title: 'بازبین', level: 'read', role: 'reviewer' });
    await engine.setRoutes([{ from: 'pm', to: sara.id }, { from: 'pm', to: omid.id }]);
    const { id } = await engine.addProject();
    await engine.saveNote({ projectId: id, text: 'قیمت‌ها همیشه به تومان است.' });
    const chat = await engine.newConversation(id, 'فهرست چای');
    const other = await engine.newConversation(id, 'گفت‌وگوی دوم');
    await engine.sendToPm(chat.id, 'یک فهرست چای بساز.');
    await engine.sendToPm(other.id, 'table');
  });
  await untilState(page, (now) => now.tasks.length > 0 && now.tasks.every((one) => ['accepted', 'failed'].includes(one.status)) && now.employees.every((one) => !one.taskId && one.activity !== 'thinking'), 60_000);
  await app.close();
  process.chdir(here);
  // the scripted team keeps its office in a file of its own; from here on it is the office
  renameSync(join(data, 'simulated.sqlite'), join(data, 'office.sqlite'));
}
{
  const first = await open(old, data, { size: [1366, 768] });
  const was = (await first.page.evaluate(() => window.desk.about())).version;
  await first.page.waitForSelector('canvas');
  const before = await kept(first.page);
  // since 1.5 a PM that could only read may work, asking first: that one change is meant
  const pm = before.employees.find((one) => one.id === 'pm');
  if (pm.level === 'read' && Number(was.split('.')[1]) < 5) pm.level = 'ask';
  console.log(`   version ${was}: ${before.employees.length} people, ${before.conversations.length} chats, ${before.tasks.length} tasks, ${before.notes.length} notes, ${before.events.flat().length} events`);
  check('there is something to lose', before.employees.length === 3 && before.conversations.length === 2 && before.tasks.length > 0 && before.notes.length > 0 && before.events.flat().length > 10);
  await first.close();
  // whoever sets the switches of the developers by accident gets the usual app
  const other = join(root, 'other');
  const env = { BOT_OFFICE_DEBUG: '1', BOT_OFFICE_DATA: other, BOT_OFFICE_SIMULATED: '1', BOT_OFFICE_TIME: '23:30', BOT_OFFICE_THEME: 'dark' };
  const { page, problems, close } = await open(fresh, data, { env, size: [1366, 768] });
  const now = (await page.evaluate(() => window.desk.about())).version;
  await page.waitForSelector('canvas');
  await wait(4000);
  const after = await kept(page);
  console.log(`   version ${now}`);
  check('it is a newer one', now !== was, now);
  for (const part of Object.keys(before)) check(`all ${part} are still there`, lost(before[part], after[part]).length === 0, lost(before[part], after[part]));
  await page.evaluate(() => window.desk.setSettings({ theme: 'light' }));
  await wait(500);
  check('the switches for time, theme and data do nothing', !existsSync(other) && await page.evaluate(() => location.href === 'app://office/index.html' && !('officeDebug' in window) && !matchMedia('(prefers-color-scheme: dark)').matches));
  await page.locator('.enter').click();
  await page.waitForSelector('.composer');
  await wait(800);
  await page.screenshot({ path: join(out, 'after-update.png') });
  await page.locator('.composer button').first().click();
  await wait(300);
  await page.screenshot({ path: join(out, 'after-update-menu.png') });
  check('no errors in the window', !problems.length, problems);
  await page.keyboard.press('Escape');
  await close();
}
check('no process is left', processesOf(root).length === 0, processesOf(root));
console.log(failed ? `${failed} faults` : 'the update keeps everything');
process.exit(failed ? 1 : 0);
