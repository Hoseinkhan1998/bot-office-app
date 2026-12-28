// What a real PM on a small model proposes when it is asked for a team, and that it proposes nobody when it is not.
// Two short turns with the user's own account; nobody is hired. Usage: node scripts/real-hiring.mjs <new folder in the playground> <codex|claude|antigravity> team|plain
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { playground } from './playground.mjs';
import { start } from './shell.mjs';

const [folder, tool, what] = process.argv.slice(2);
if (!['team', 'plain'].includes(what)) throw new Error('Usage: node scripts/real-hiring.mjs <new folder> <tool> team|plain');
const root = playground(folder);
if (existsSync(root)) throw new Error('The folder must be new.');
const SMALL = { claude: /haiku/i, codex: /luna|mini/i, antigravity: /flash|helium/i };
const shop = join(root, 'shop');
mkdirSync(shop, { recursive: true });
writeFileSync(join(shop, 'index.html'), '<!doctype html><title>Tea shop</title><h1>Tea shop</h1><ul id="teas"></ul><script src="teas.js"></script>\n');
writeFileSync(join(shop, 'teas.js'), "const teas = [{ name: 'Green', price: 4 }, { name: 'Black', price: 3 }];\ndocument.querySelector('#teas').innerHTML = teas.map((t) => `<li>${t.name} ${t.price}</li>`).join('');\n");
const began = Date.now(), note = (...words) => console.log(`${((Date.now() - began) / 1000).toFixed(1)}s`, ...words);
const { app, page, problems } = await start({ data: join(root, 'data'), fresh: false, simulated: false, project: shop, size: [1500, 900] });
try {
  const { quota } = await page.evaluate((one) => window.engine.probe(one), tool);
  const it = (await page.evaluate((one) => window.engine.models(one), tool)).find((one) => SMALL[tool].test(`${one.id} ${one.name}`));
  const own = { provider: tool, model: it.id, effort: it.efforts?.includes('low') ? 'low' : null };
  note(tool, it.id, own.effort, JSON.stringify(quota.map((one) => [one.name, one.usedPercent])));
  if (quota.some((one) => one.usedPercent > 80)) throw new Error('Too little of a limit is left.');
  const chat = await page.evaluate(async (own) => {
    const { desk } = window;
    await desk.setSettings({ welcomed: true, language: 'fa' });
    const project = await desk.addProject();
    const { activity: _a, taskId: _t, removed: _r, projectId: _p, ...pm } = (await desk.state()).employees.find((one) => one.id === 'pm');
    await desk.saveEmployee({ ...pm, ...own });
    const sara = await desk.saveEmployee({ name: 'سارا', title: 'برنامه‌نویس', job: 'صفحه‌های سایت را می‌سازد.', ...own, level: 'ask', approver: 'ceo', extra: '', role: 'developer', desk: null, look: { color: '#19b3a3', antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false } });
    await desk.setRoutes([{ from: 'pm', to: sara.id }]);
    return (await desk.newConversation(project.id, 'tea')).id;
  }, own);
  await page.reload();
  await page.waitForFunction(() => window.officeDebug);
  await page.evaluate(([id, words]) => window.engine.sendToPm(id, words), [chat, what === 'team' ? 'برای این پروژه یک تیم کوچک بچین' : 'در teas.js چند چای هست و گران‌ترینش کدام است؟ خودت در یک خط جواب بده.']);
  for (let calm = 0; calm < 6;) {
    const now = await page.evaluate(() => window.engine.state());
    for (const one of now.approvals.filter((one) => one.status === 'pending')) { note('refused:', one.kind, one.what.slice(0, 160)); await page.evaluate((id) => window.engine.answerApproval(id, 'refuse'), one.id); }
    calm = now.works.length ? 0 : calm + 1;
    if (Date.now() - began > 240_000) { note('TOOK TOO LONG'); await page.evaluate(() => window.engine.stopAll()); break; }
    await page.waitForTimeout(500);
  }
  const events = await page.evaluate((id) => window.engine.events({ conversationId: id, limit: 5000 }), chat);
  for (const { type, data } of events) if (type === 'message') note('SAYS', data.from, data.text); else if (['problem', 'usage', 'tool-refused', 'office-tool'].includes(type)) note(type, JSON.stringify(data).slice(0, 700));
  const { proposals, employees } = await page.evaluate(async () => { const state = await window.engine.state(); return { proposals: state.proposals, employees: Object.values(state.teams)[0].employees.map((one) => one.name) }; });
  note('people', JSON.stringify(employees), 'kinds of events', JSON.stringify([...new Set(events.map((one) => one.type))]));
  note('PROPOSALS', JSON.stringify(proposals.map(({ why, people, lines, status }) => ({ why, status, people: people.map(({ look: _l, extra: _e, ...one }) => one), lines })), null, 1));
  const good = employees.length === 2 && (what === 'team' ? proposals.length <= 1 : proposals.length === 0) && !problems.length;
  console.log(good ? 'ok' : 'FAIL', problems);
  if (!good) process.exitCode = 1;
  const folderOut = 'out/real-hiring';
  mkdirSync(folderOut, { recursive: true });
  if (!(await page.locator('.composer').count())) await page.locator('.enter').click();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: join(folderOut, `${what}-${tool}.png`) });
} catch (error) { console.log('FAIL', error.message); process.exitCode = 1; }
await app.close();
