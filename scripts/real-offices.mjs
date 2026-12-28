// Two projects at once with the user's own accounts and the smallest models: another tool for each project manager and
// for the same person in each. Which model answered is read from what the tools themselves said.
// Usage: node scripts/real-offices.mjs <new folder in the playground> <folder for the picture>
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { playground } from './playground.mjs';
import { start } from './shell.mjs';

const [folder, out] = process.argv.slice(2);
if (!out) throw new Error('Usage: node scripts/real-offices.mjs <new folder> <output folder>');
const root = playground(folder);
if (existsSync(root)) throw new Error('The folder must be new.');
const WORDS = { shop: 'saffron-4417', garden: 'juniper-9062' };
const TOOLS = { shop: { pm: 'codex', sara: 'antigravity' }, garden: { pm: 'claude', sara: 'codex' } };
const SMALL = { claude: /haiku/i, codex: /luna|mini/i, antigravity: /flash|helium/i };
mkdirSync(out, { recursive: true });
for (const [name, word] of Object.entries(WORDS)) { mkdirSync(join(root, name), { recursive: true }); writeFileSync(join(root, name, 'code.txt'), `The code of this project is ${word}.\n`); }
let failed = 0;
const began = Date.now(), note = (...what) => console.log(`${((Date.now() - began) / 1000).toFixed(1)}s`, ...what);
const check = (name, good, more = '') => { console.log(good ? 'ok  ' : 'FAIL', name, good ? '' : JSON.stringify(more).slice(0, 600)); if (!good) failed++; };
const { app, page, problems } = await start({ data: join(root, 'data'), fresh: false, simulated: false, project: join(root, 'shop'), size: [1500, 860] });
const state = () => page.evaluate(() => window.engine.state());
try {
  const chosen = {};
  for (const tool of Object.keys(SMALL)) {
    const { version, quota, problem } = await page.evaluate((one) => window.engine.probe(one), tool);
    const it = (await page.evaluate((one) => window.engine.models(one), tool)).find((one) => SMALL[tool].test(`${one.id} ${one.name}`));
    if (!it) throw new Error(`No small model of ${tool}: ${JSON.stringify(problem)}`);
    chosen[tool] = { provider: tool, model: it.id, effort: it.efforts?.includes('low') ? 'low' : null };
    note(tool, version, it.id, chosen[tool].effort, JSON.stringify(quota));
  }
  const pick = (name) => app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }); }, join(root, name));
  const ids = {};
  await page.evaluate(() => window.engine.setSettings({ welcomed: true, language: 'en' }));
  ids.shop = await page.evaluate(async (tool) => {
    const { engine } = window, { project } = await engine.addProject();
    const sara = await engine.saveEmployee(project.id, { name: 'Sara', title: 'Developer', job: 'Reads files.', ...tool, level: 'read', approver: 'ceo', extra: '', role: 'developer', desk: null, look: { color: '#19b3a3', antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false } });
    await engine.setRoutes(project.id, [{ from: 'pm', to: sara.id }]);
    return project.id;
  }, chosen.antigravity);
  await pick('garden');
  ids.garden = await page.evaluate(async (from) => { const { asks } = await window.engine.addProject(); return (await window.engine.settleProject(asks.folder, { from, alone: false, free: false })).id; }, ids.shop);
  for (const name of Object.keys(ids)) await page.evaluate(async ([id, pm, sara]) => {
    for (const { activity: _a, taskId: _t, removed: _r, projectId: _p, ...one } of (await window.engine.state()).teams[id].employees) await window.engine.saveEmployee(id, { ...one, ...(one.id === 'pm' ? pm : sara) });
  }, [ids[name], chosen[TOOLS[name].pm], chosen[TOOLS[name].sara]]);
  const chats = {};
  for (const name of Object.keys(ids)) chats[name] = await page.evaluate(async ([id, title]) => (await window.engine.newConversation(id, title)).id, [ids[name], name]);
  await page.reload();
  await page.waitForFunction(() => window.officeDebug);
  await page.evaluate((both) => Promise.all(both.map((id) => window.engine.sendToPm(id, 'Give Sara one reading task: read code.txt and report the code in it. Do not read it yourself. Then tell me the code in one short line.'))), Object.values(chats));
  let together = false, seen = new Set();
  for (let calm = 0; calm < 6;) {
    const now = await state();
    together ||= new Set(now.works.map((one) => one.projectId)).size === 2;
    for (const one of now.approvals.filter((it) => it.status === 'pending' && !seen.has(it.id))) { seen.add(one.id); note('refused:', one.kind, one.what.slice(0, 160)); await page.evaluate((id) => window.engine.answerApproval(id, 'refuse'), one.id); }
    calm = now.works.length || now.queue.length ? 0 : calm + 1;
    if (Date.now() - began > 420_000) { note('TOOK TOO LONG'); await page.evaluate(() => window.engine.stopAll()); break; }
    await page.waitForTimeout(500);
  }
  check('both projects worked at the same time', together);
  for (const name of Object.keys(ids)) {
    const other = name === 'shop' ? 'garden' : 'shop';
    const events = await page.evaluate((id) => window.engine.events({ conversationId: id, limit: 5000 }), chats[name]);
    for (const one of events) if (one.type === 'message' && one.taskId === null) note(name, 'SAYS', one.data.from, one.data.text.slice(0, 200)); else if (one.type === 'problem') note(name, 'problem', JSON.stringify(one.data).slice(0, 300));
    const [task] = (await page.evaluate(() => window.engine.tasks())).filter((one) => one.conversationId === chats[name]);
    const told = (who) => [...new Set(events.filter((one) => one.type === 'settings' && (one.employeeId === 'pm') === (who === 'pm')).map((one) => one.data.model))];
    note(name, 'the tools said: PM', JSON.stringify(told('pm')), 'Sara', JSON.stringify(told('sara')));
    for (const who of ['pm', 'sara']) check(`${name}: ${who} was answered by the small model of ${TOOLS[name][who]}`, told(who).length > 0 && told(who).every((one) => SMALL[TOOLS[name][who]].test(one)), told(who));
    check(`${name}: Sara did the task`, task?.status === 'accepted' && JSON.stringify(task.report).includes(WORDS[name]), task && [task.status, task.report]);
    check(`${name}: the answer has its own code`, events.some((one) => one.type === 'message' && one.data.from === 'pm' && one.data.text.includes(WORDS[name])));
    check(`${name}: nothing of the other project`, !JSON.stringify([events, task]).includes(WORDS[other]));
  }
  await page.screenshot({ path: join(out, 'real-two-projects.jpg'), type: 'jpeg', quality: 85 });
  check('no error in the window', !problems.length, problems);
} catch (error) { check('ran to the end', false, error.message); }
await app.close();
process.exit(failed ? 1 : 0);
