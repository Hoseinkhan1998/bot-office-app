// The name of a chat from the user's own accounts: one short message to a Codex employee and one to a Claude one, smallest models, in a throwaway project.
// Usage: node scripts/real-names.mjs <new project folder> <new data folder>
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { start } from './shell.mjs';
import { playground } from './playground.mjs';

const [folder, office] = process.argv.slice(2);
if (!office) throw new Error('Usage: node scripts/real-names.mjs <new project folder> <new data folder>');
const root = playground(folder), data = playground(office);
if (existsSync(root) || existsSync(data)) throw new Error('Both folders must be new.');
mkdirSync(root, { recursive: true }); writeFileSync(`${root}/title.txt`, 'tea\n');
const { app, page } = await start({ data, fresh: false, simulated: false, project: root, size: [1280, 800] });
let bad = 0;
const check = (name, good, more = '') => { if (!good) bad++; console.log(`${good ? 'ok  ' : 'BAD '} ${name}`, more); };
try {
  const ids = await page.evaluate(async () => {
    const { desk } = window;
    await desk.setSettings({ welcomed: true, language: 'fa' });
    window.heard = [];
    window.engine.subscribe((event) => window.heard.push(event));
    const left = {};
    for (const one of ['codex', 'claude']) left[one] = (await desk.probe(one)).quota;
    const haiku = (await desk.models('claude')).find((one) => /haiku/i.test(`${one.id} ${one.name}`));
    const look = { color: '#19b3a3', antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false };
    const base = { title: 'Helper', job: '', level: 'read', approver: 'ceo', extra: '', role: 'developer', desk: null, look };
    const project = (await desk.addProject()).id;
    const people = [await desk.saveEmployee({ ...base, name: 'Sara', provider: 'codex', model: 'gpt-6-luna', effort: 'low' }), await desk.saveEmployee({ ...base, name: 'Omid', provider: 'claude', model: haiku.id, effort: haiku.efforts[0] ?? null })];
    return { project, people: people.map((one) => one.id), left };
  });
  console.log('quota', JSON.stringify(ids.left));
  if (Object.values(ids.left).flat().some((one) => /week|seven/i.test(one.name) && one.usedPercent > 80)) throw new Error('Less than 20% of a week is left.');
  const words = 'سلام خوبی ببین یه کاری میخوام برام بکنی، برای مغازهٔ چای یه شعار کوتاه بگو. فقط همون شعار رو بنویس و هیچ فایلی رو نخون.';
  for (const [at, who] of ids.people.entries()) {
    const tool = ['codex', 'claude'][at];
    const chat = await page.evaluate(async ([project, who, words]) => { const { id } = await window.desk.newConversation(project, words.slice(0, 60)); await window.desk.send(id, who, words); return id; }, [ids.project, who, words]);
    const end = Date.now() + 90_000;
    let now;
    do { await page.waitForTimeout(400); now = await page.evaluate(() => window.desk.state()); } while (Date.now() < end && (now.works.length || now.queue.length));
    const { title } = now.conversations.find((one) => one.id === chat);
    const events = await page.evaluate((id) => window.desk.events({ conversationId: id }), chat);
    const heard = (await page.evaluate(() => window.heard)).filter((one) => one.conversationId === chat);
    check(`${tool} gave a name`, title !== words.slice(0, 60).trim() && title.length <= 60, title);
    check(`${tool} answered`, events.some((one) => one.type === 'message' && one.data.from === who), events.filter((one) => one.type === 'message').map((one) => one.data.text).at(-1));
    check(`${tool}: the mark is in nothing that was shown or kept`, !/chat-name/.test(JSON.stringify([events, heard])), `${heard.length} heard`);
    console.log(tool, 'usage', JSON.stringify(heard.filter((one) => one.type === 'usage').map((one) => one.data)));
  }
} catch (error) { check('the run', false, error.stack); } finally { await app.close(); }
process.exit(bad ? 1 : 0);
