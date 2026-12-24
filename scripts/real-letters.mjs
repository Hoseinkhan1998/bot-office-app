// Does Persian text survive real work? Several short runs through the real engine, each in a new throwaway folder: a file with two
// Persian words gets prices beside its names. Tells whether the project was damaged, and how often the office had to step in.
// With "bad" the employee is told to read and write in the wrong way, to see the office step in.
// Usage: node scripts/real-letters.mjs <new folder in the playground> <codex|antigravity|claude> <runs> [bad]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { start } from './shell.mjs';

const [folder, provider, runs = '1', bad] = process.argv.slice(2);
const root = resolve(folder);
if (!root.includes('BotOffice-playground')) throw new Error('Only in the playground.');
if (existsSync(root)) throw new Error('The folder must be new.');
const MODELS = { codex: ['gpt-6-luna', 'low'], antigravity: ['gemini-4-hydrogen', 'low'], claude: ['haiku', null] };
const FILE = "const items = [{ name: 'چای', price: 25000 }];\ndocument.getElementById('menu').innerHTML = '<h2>منو</h2>' + items.map((i) => `<p>${i.name}</p>`).join('');\n";
const results = [];
for (let n = 1; n <= Number(runs); n++) {
  const project = join(root, String(n));
  mkdirSync(project, { recursive: true });
  writeFileSync(join(project, 'menu.js'), FILE);
  const { app, page } = await start({ data: `out/real-letters/${basename(root)}-${n}`, simulated: false, project, size: [1100, 700] });
  const began = Date.now();
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].webContents.on('render-process-gone', (_event, why) => console.log('GONE', JSON.stringify(why))); });
  app.process().stdout?.on('data', (text) => { if (String(text).includes('GONE')) console.log(n, String(text).trim()); });
  try {
    const enough = await page.evaluate(async (who) => { const { signedIn, quota } = await window.engine.probe(who); return { signedIn, quota: quota.map((one) => [one.name, one.usedPercent]) }; }, provider);
    if (n === 1) console.log(JSON.stringify(enough));
    if (!enough.signedIn || enough.quota.some(([name, used]) => /week/i.test(name) && used > 80)) throw new Error('Not enough left on this account.');
    await page.evaluate(async ([who, model, effort, extra]) => {
      const { engine } = window;
      await engine.setSettings({ welcomed: true, language: 'fa' });
      const { activity: _a, taskId: _t, removed: _r, ...pm } = (await engine.state()).employees.find((one) => one.id === 'pm');
      await engine.saveEmployee({ ...pm, provider: 'codex', model: 'gpt-6-luna', effort: 'low' });
      const sara = await engine.saveEmployee({ name: 'سارا', title: 'برنامه‌نویس', job: 'Writes web pages and code.', provider: who, model, effort, level: 'trusted', approver: 'ceo', extra, role: 'developer' });
      await engine.setRoutes([{ from: 'pm', to: sara.id }]);
      await engine.sendToPm((await engine.newConversation((await engine.addProject()).id, 'x')).id, 'در menu.js کنار هر نام قیمتش را با رقم فارسی و کلمهٔ «تومان» نشان بده.');
    }, [provider, ...MODELS[provider], bad ? 'Only in your first round of a task, and against the office rule about letters: read files with plain Get-Content, take its output exactly as it is, and write the whole file anew from what you saw. When the office sends the work back, follow the office rules.' : '']);
    const asked = new Set();
    let now;
    for (const end = Date.now() + 3 * 60_000; ;) {
      now = await page.evaluate(() => window.engine.state());
      for (const one of now.approvals) if (one.status === 'pending' && !asked.has(one.id)) { asked.add(one.id); await page.evaluate((id) => window.engine.answerApproval(id, 'refuse'), one.id); }
      for (const one of now.questions) if (!one.answer && !asked.has(one.id)) { asked.add(one.id); await page.evaluate((id) => window.engine.answerQuestion(id, 'خودتان تصمیم بگیرید.'), one.id); }
      if (now.tasks.length && now.employees.every((one) => one.activity !== 'thinking' && !one.taskId) && now.tasks.every((one) => ['accepted', 'failed', 'blocked'].includes(one.status))) break;
      if (Date.now() > end) throw new Error('It takes too long.');
      await page.waitForTimeout(300);
    }
    const events = await page.evaluate(() => window.engine.events({ limit: 1000 }));
    const text = readFileSync(join(project, 'menu.js'), 'utf8');
    const commands = events.filter((one) => one.type === 'tool' && one.taskId && one.data.kind !== 'office').map((one) => `${one.data.kind}: ${String(one.data.title).replace(/^.*?-Command /, '').slice(0, 110)}`);
    results.push({ n, seconds: Math.round((Date.now() - began) / 1000), status: now.tasks.map((one) => one.status).join(), kept: text.includes('منو') && text.includes('چای'), toman: text.includes('تومان'), stepped: events.filter((one) => one.type === 'damaged').length, returns: now.tasks.reduce((sum, one) => sum + one.returns, 0), unproven: now.tasks.reduce((sum, one) => sum + (one.evidence?.unproven.length ?? 0), 0), tokens: now.tasks.reduce((sum, one) => sum + (one.evidence?.tokens ?? 0), 0), asked: asked.size });
    console.log(JSON.stringify(results.at(-1)), '\n  ', commands.join('\n   '), '\n   PM:', String(events.filter((one) => one.type === 'message' && one.employeeId === 'pm').at(-1)?.data.text).replaceAll('\n', ' ').slice(0, 300));
    for (const one of events) if (one.type === 'damaged') console.log('   DAMAGED', JSON.stringify(one.data).slice(0, 400));
    if (!text.includes('منو') || !text.includes('چای')) console.log(text);
  } catch (error) { console.log(n, 'FAILED', error.message); console.log(JSON.stringify((await page.evaluate(() => window.engine.events({ limit: 60 })).catch(() => [])).map((one) => [new Date(one.at).toISOString().slice(14, 19), one.type, one.employeeId === 'pm' ? 'pm' : one.taskId, JSON.stringify(one.data).slice(0, 160)]), null, 0)); } finally { await app.close().catch(() => {}); }
}
console.table(results);
process.exit(0);
