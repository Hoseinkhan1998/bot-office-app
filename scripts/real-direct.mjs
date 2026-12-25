// Direct work with the user's own accounts: a Codex and a Claude employee at the same time in two throwaway projects, something said into
// Claude's running work, and a question about the talk after a restart of the app. Three or four short turns of Claude.
// Usage: node scripts/real-direct.mjs <new folder for the projects> <new data folder> <folder for pictures>
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { start } from './shell.mjs';
import { playground } from './playground.mjs';

const [folder, office, out] = process.argv.slice(2);
if (!out) throw new Error('Usage: node scripts/real-direct.mjs <new project folder> <data folder> <output folder>');
const root = playground(folder), data = playground(office);
if (existsSync(root) || existsSync(data)) throw new Error('Both folders must be new.');
mkdirSync(out, { recursive: true });
const made = ['tea-shop', 'garden'].map((name) => { const at = join(root, name); mkdirSync(at, { recursive: true }); writeFileSync(join(at, 'title.txt'), `${name}\n`); return at; });
const began = Date.now();
const note = (...what) => console.log(`${((Date.now() - began) / 1000).toFixed(1)}s`, ...what);
let { app, page, problems } = await start({ data, fresh: false, simulated: false, project: made[0], size: [1366, 768] });
const shot = (name) => page.screenshot({ path: join(out, `${name}.jpg`), type: 'jpeg', quality: 88 });
const state = () => page.evaluate(() => window.engine.state());
const settle = async (test, ms = 150_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const now = await state();
    for (const one of now.approvals) {
      const good = one.kind === 'command' && !one.outside && !one.human && /node/.test(one.what) && !/[;&|<>]\s*(rm|del|curl)/.test(one.what);
      note('asked', one.what.slice(0, 160), good ? '-> once' : '-> refuse');
      await page.evaluate(([id, say]) => window.engine.answerApproval(id, say), [one.id, good ? 'once' : 'refuse']);
    }
    if (test(now)) return now;
    await page.waitForTimeout(300);
  }
  throw new Error('took too long');
};
const talk = async (chat) => (await page.evaluate((id) => window.engine.events({ conversationId: id, types: ['message', 'direct-ended', 'problem', 'turn-ended', 'settings'] }), chat)).map((one) => `${one.type} ${JSON.stringify(one.data).slice(0, 420)}`);
try {
  // the address stays hidden in every picture
  await page.evaluate(() => { localStorage.setItem('address-hidden', '1'); });
  const haiku = await page.evaluate(async () => (await window.engine.models('claude')).find((one) => /haiku/i.test(`${one.id} ${one.name}`)));
  note('claude model', haiku?.id, haiku?.efforts);
  const [sara, omid] = await page.evaluate(async (model) => {
    const { engine } = window;
    await engine.setSettings({ welcomed: true, language: 'fa' });
    const look = { antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false };
    const base = { title: 'برنامه‌نویس', job: 'Writes code and tests.', level: 'trusted', approver: 'ceo', extra: '', role: 'developer', desk: null, projects: null };
    return [await engine.saveEmployee({ ...base, name: 'سارا', provider: 'codex', model: 'gpt-6-luna', effort: 'low', look: { ...look, color: '#19b3a3' } }), await engine.saveEmployee({ ...base, name: 'امید', provider: 'claude', model: model.id, effort: model.efforts?.includes('low') ? 'low' : null, look: { ...look, color: '#2f7fe0' } })];
  }, haiku);
  const chats = [];
  for (const [at, folder] of made.entries()) {
    await app.evaluate(({ dialog }, picked) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] }); }, folder);
    chats.push(await page.evaluate(async (title) => (await window.engine.newConversation((await window.engine.addProject()).id, title)).id, ['عنوان مغازه', 'عنوان باغ'][at]));
  }
  await page.reload();
  await page.waitForFunction(() => window.officeDebug);
  await page.locator('.enter').click();
  await page.evaluate(([one, two, a, b]) => Promise.all([
    window.engine.send(one, a, 'در title.txt عنوان را به «چای سبز» عوض کن و با node فایل را چاپ کن. رمز گفت‌وگوی ما «لاله» است.'),
    window.engine.send(two, b, 'در title.txt عنوان را به «باغ انار» عوض کن و با node فایل را چاپ کن. رمز گفت‌وگوی ما «نرگس» است.'),
  ]), [...chats, sara.id, omid.id]);
  const both = await settle((s) => s.works.filter((one) => !one.waits && one.activity !== 'idle').length === 2, 60_000);
  note('at the same time', JSON.stringify(both.works));
  await page.waitForTimeout(2500);
  await shot('two-at-once');
  // into Claude's running work
  await page.evaluate(([chat, who]) => window.engine.send(chat, who, 'یک خط دوم هم به همان فایل اضافه کن: «باز است».'), [chats[1], omid.id]);
  const [waiting] = (await state()).queue;
  if (waiting) { await page.evaluate((id) => window.engine.sendNow(id), waiting.id); note('said into the running work'); } else note('Claude was already done; the second wish is a turn of its own');
  await settle((s) => !s.works.length && !s.queue.length);
  await page.waitForTimeout(800);
  await shot('done');
  for (const chat of chats) for (const line of await talk(chat)) note(line);
  note('files', made.map((one) => readFileSync(join(one, 'title.txt'), 'utf8')));

  await app.close();
  ({ app, page, problems } = await start({ data, fresh: false, simulated: false, project: made[0], size: [1366, 768] }));
  note('started again');
  for (const [at, who] of [[1, omid.id], [0, sara.id]]) await page.evaluate(([chat, id]) => window.engine.send(chat, id, 'قبلاً از تو چه خواستم و رمز گفت‌وگو چه بود؟ فقط جواب بده.'), [chats[at], who]);
  await settle((s) => !s.works.length);
  for (const chat of chats) note((await talk(chat)).slice(-3).join('\n   '));
  await page.locator('.enter').click();
  await page.waitForTimeout(800);
  await shot('remembers');
  // the account's address must be nowhere in the office's own files
  const addresses = await page.evaluate(async () => (await Promise.all(['codex', 'claude', 'antigravity'].map((one) => window.engine.identity(one).catch(() => ({}))))).map((one) => one.address).filter(Boolean));
  await app.close();
  const own = readdirSync(data, { recursive: true, withFileTypes: true }).filter((one) => one.isFile()).map((one) => join(one.parentPath, one.name));
  const found = own.filter((file) => { try { const body = readFileSync(file); return addresses.some((one) => body.includes(one) || body.includes(Buffer.from(one, 'utf16le'))); } catch { return false; } });
  note(`${addresses.length} addresses, looked for in ${own.length} files, found in`, found);
  note('problems', problems);
} catch (error) {
  note('FAILED', error.message);
  await shot('failed').catch(() => {});
  process.exitCode = 1;
} finally { await app.close().catch(() => {}); }
