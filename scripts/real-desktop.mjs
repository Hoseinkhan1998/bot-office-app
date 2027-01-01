// One short talk with a real small model about one small window of our own; it hears of no other window of this computer.
// Usage: node scripts/real-desktop.mjs <claude|antigravity|codex> <new folder> <new data folder>
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { build, probe } from './desktop-check.mjs';
import { playground } from './playground.mjs';
import { start } from './shell.mjs';

const [tool, folder, office] = process.argv.slice(2);
if (!office) throw new Error('Usage: node scripts/real-desktop.mjs <tool> <new folder> <new data folder>');
const root = playground(folder), data = playground(office);
if (existsSync(root) || existsSync(data)) throw new Error('Both folders must be new.');
mkdirSync(root, { recursive: true });
build();
const began = Date.now(), note = (...what) => console.log(`${((Date.now() - began) / 1000).toFixed(1)}s`, ...what);
const { app, page, problems } = await start({ data, fresh: false, simulated: false, project: join(root, 'shop'), size: [1366, 768], env: { BOT_OFFICE_ONLY_PROGRAM: 'OfficeProbe.exe' } });
let small;
try {
  const account = await page.evaluate((one) => window.desk.probe(one), tool);
  note(tool, account.version, JSON.stringify(account.quota), account.problem ?? '');
  const model = (await page.evaluate((one) => window.desk.models(one), tool)).find((it) => ({ claude: /haiku/i, codex: /luna|mini/i, antigravity: /flash|helium/i })[tool].test(`${it.id} ${it.name}`));
  if (!model) throw new Error('This tool has no small model now.');
  note('model', model.id);
  const [chat, sara] = await page.evaluate(async ([provider, it]) => {
    const { desk: engine } = window;
    await engine.setSettings({ welcomed: true, language: 'fa' });
    const project = await engine.addProject();
    const one = await engine.saveEmployee({ name: 'سارا', title: 'دستیار', job: '', provider, model: it.id, effort: it.efforts?.includes('low') ? 'low' : null, level: 'full', agreed: true, windows: true, approver: 'ceo', extra: '', role: 'developer' });
    return [(await engine.newConversation(project.id, 'پنجره')).id, one.id];
  }, [tool, model]);
  small = await probe(200);
  await page.evaluate(([to, id]) => window.desk.send(to, id, 'پنجرهٔ Office probe رو نگاه کن، توی خانهٔ Name بنویس «سارا علی» و دکمهٔ Save رو بزن. بعد بگو چی نوشت.'), [chat, sara]);
  for (const end = Date.now() + 170_000; ; await page.waitForTimeout(200)) {
    const now = await page.evaluate(() => window.desk.state());
    for (const one of now.approvals) { note('CARD', one.kind, one.what.slice(0, 200)); await page.evaluate((id) => window.desk.answerApproval(id, 'refuse'), one.id); }
    if (!now.works.length && !now.queue.length) break;
    if (Date.now() > end) throw new Error('It took too long.');
  }
  for (const one of await page.evaluate((id) => window.desk.events({ conversationId: id, limit: 2000 }), chat)) if (['tool', 'problem', 'call-refused', 'direct-ended', 'message'].includes(one.type)) note(one.type, JSON.stringify(one.data).slice(0, 700));
  note('problems', JSON.stringify(problems));
} catch (error) { note('FAILED', error.message); process.exitCode = 1; } finally { small?.end(); await app.close().catch(() => {}); }
