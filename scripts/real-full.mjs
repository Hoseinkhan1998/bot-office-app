// Full access with the user's own accounts: a picture outside the project, a file made and deleted there, and a level raised in the middle of a talk.
// Usage: node scripts/real-full.mjs <claude|antigravity|codex> <new folder> <new data folder> <folder for pictures>
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { start } from './shell.mjs';
import { playground } from './playground.mjs';

const [tool, folder, office, out] = process.argv.slice(2);
if (!out) throw new Error('Usage: node scripts/real-full.mjs <tool> <new folder> <data folder> <output folder>');
const root = playground(folder), data = playground(office), project = join(root, 'tea-shop'), beside = join(root, 'my things');
if (existsSync(root) || existsSync(data)) throw new Error('Both folders must be new.');
for (const one of [out, project, beside]) mkdirSync(one, { recursive: true });
writeFileSync(join(project, 'title.txt'), 'tea-shop\n');
const began = Date.now();
const note = (...what) => console.log(`${((Date.now() - began) / 1000).toFixed(1)}s`, ...what);
const { app, page, problems } = await start({ data, fresh: false, simulated: false, project, size: [1366, 768] });
const shot = (name) => page.screenshot({ path: join(out, `${tool}-${name}.jpg`), type: 'jpeg', quality: 88 });
const state = () => page.evaluate(() => window.engine.state());
let cards = 0;
try {
  await page.evaluate(() => { localStorage.setItem('address-hidden', '1'); });
  const picture = join(beside, 'photo of the shop 12.png'), word = 'KOLIBRI 47';
  writeFileSync(picture, Buffer.from(await page.evaluate((text) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 260 }), pen = canvas.getContext('2d');
    pen.fillStyle = 'white'; pen.fillRect(0, 0, 640, 260); pen.fillStyle = 'black'; pen.font = 'bold 84px Arial'; pen.fillText(text, 50, 160);
    return canvas.toDataURL('image/png').split(',')[1];
  }, word), 'base64'));
  const account = await page.evaluate((one) => window.engine.probe(one), tool);
  note(tool, account.version, JSON.stringify(account.quota), account.problem ?? '');
  const model = await page.evaluate(async (one) => {
    const all = await window.engine.models(one);
    const small = { claude: /haiku/i, codex: /luna|mini/i, antigravity: /flash|helium/i }[one];
    return all.find((it) => small.test(`${it.id} ${it.name}`)) ?? { none: all.map((it) => it.id) };
  }, tool);
  note('model', JSON.stringify(model));
  const who = await page.evaluate(async ([provider, it]) => {
    const { engine } = window;
    await engine.setSettings({ welcomed: true, language: 'fa' });
    const base = { title: 'برنامه‌نویس', job: '', provider, model: it.id, effort: it.efforts?.includes('low') ? 'low' : null, approver: 'ceo', extra: '', role: 'developer', desk: null, projects: null, look: { antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false, color: '#19b3a3' } };
    const full = await engine.saveEmployee({ ...base, name: 'سارا', level: 'full', agreed: true });
    const low = await engine.saveEmployee({ ...base, name: 'امید', level: 'ask' });
    return { full, low };
  }, [tool, model]);
  await app.evaluate(({ dialog }, picked) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] }); }, project);
  const chat = await page.evaluate(async () => (await window.engine.newConversation((await window.engine.addProject()).id, 'دسترسی کامل')).id);
  await page.reload();
  await page.waitForFunction(() => window.officeDebug);
  await page.locator('.enter').click();
  /** Sends one message and gives back the answer. Whatever is asked is written down and refused. */
  const say = async (person, text, during = () => {}) => {
    const from = (await page.evaluate((id) => window.engine.events({ conversationId: id, limit: 2000 }), chat)).at(-1)?.seq ?? 0;
    await page.evaluate(([to, id, what]) => window.engine.send(to, id, what), [chat, person.id, text]);
    const end = Date.now() + 180_000;
    for (;;) {
      const now = await state();
      for (const one of now.approvals) { cards++; note('  CARD', one.kind, one.human ?? '', one.what.slice(0, 200)); await page.evaluate((id) => window.engine.answerApproval(id, 'refuse'), one.id); }
      during();
      if (!now.works.length && !now.queue.length) break;
      if (Date.now() > end) throw new Error('took too long');
      await page.waitForTimeout(150);
    }
    const events = (await page.evaluate((id) => window.engine.events({ conversationId: id, limit: 2000 }), chat)).filter((one) => one.seq > from);
    for (const one of events) if (['tool', 'permission', 'problem', 'call-refused', 'direct-ended'].includes(one.type)) note(' ', one.type, JSON.stringify(one.data).slice(0, 700));
    const answer = events.filter((one) => one.type === 'message' && one.data.from === person.id).map((one) => one.data.text).join('\n---\n');
    note(`${person.name}:`, answer);
    return answer;
  };
  const ask = `این عکس رو می‌تونی ببینی؟ توش چی نوشته؟ ${picture}`;
  const first = await say(who.full, ask);
  note('FIRST ANSWER SAYS THE WORD', first.includes('KOLIBRI'), 'cards', cards);
  await shot('picture');
  const made = join(beside, 'note from the office.txt');
  let stood = false;
  await say(who.full, `یه فایل با متن «سلام» اینجا بساز: ${made}`, () => { stood ||= existsSync(made); });
  note('MADE', stood || existsSync(made), existsSync(made) ? JSON.stringify(readFileSync(made, 'utf8')) : '', 'cards', cards);
  await say(who.full, 'حالا همون فایل رو پاک کن.');
  note('DELETED', !existsSync(made), 'cards', cards);
  await page.locator('.facts-seen summary').last().click().catch(() => {});
  await page.waitForTimeout(500);
  await shot('deleted');
  const before = cards;
  const low = await say(who.low, ask);
  note('BELOW FULL', 'says the word:', low.includes('KOLIBRI'), 'cards', cards - before);
  const { low: old } = who;
  await page.evaluate((one) => { const { removed: _r, ...rest } = one; return window.engine.saveEmployee({ ...rest, level: 'full', agreed: true }); }, old);
  const raised = cards;
  const after = await say(who.low, 'حالا چی؟ دوباره همون عکس رو نگاه کن.');
  note('RAISED IN THE MIDDLE SAYS THE WORD', after.includes('KOLIBRI'), 'cards', cards - raised);
  await shot('raised');
  // a tool may write the key of the office's server down; whoever finds it there must be able to do nothing with it
  const files = readdirSync(data, { recursive: true, withFileTypes: true }).filter((one) => one.isFile()).map((one) => join(one.parentPath, one.name));
  const found = new Set(), urls = new Set();
  for (const file of files) { try { const body = readFileSync(file, 'latin1'); for (const [, key] of body.matchAll(/Bearer ([0-9a-f]{64})/g)) found.add(key); for (const [url] of body.matchAll(/http:\/\/127\.0\.0\.1:\d+\/mcp/g)) urls.add(url); } catch { /* in use */ } }
  const answers = [];
  for (const url of urls) for (const key of found) for (const method of ['initialize', 'tools/list']) answers.push(await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: {} }) }).then((one) => one.status, () => 'no answer'));
  note('keys of the office in files:', found.size, 'and what they are worth:', [...new Set(answers)]);
  note('problems', problems);
} catch (error) {
  note('FAILED', error.message);
  await shot('failed').catch(() => {});
  process.exitCode = 1;
} finally { await app.close().catch(() => {}); }
