// An employee looks at pages in an app that was started without the switches of Playwright. Usage: node scripts/plain-eyes.mjs
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { plain } from './plain.mjs';
import { start } from './shell.mjs';

const data = resolve('out/plain-eyes'), project = join(data, 'shop');
rmSync(data, { recursive: true, force: true });
mkdirSync(project, { recursive: true });
writeFileSync(join(project, 'index.html'), '<!doctype html><title>Shop</title><body style="margin:0;height:2500px"><h1>Shop</h1><button id=buy onclick="this.textContent=\'bought\'">Buy</button>');
{
  const { app, page } = await start({ data, fresh: false, project });
  await page.evaluate(async () => {
    const { engine } = window;
    await engine.setSettings({ welcomed: true, language: 'en' });
    await engine.addProject();
    const { id } = await engine.saveEmployee({ name: 'Sara', title: 'Developer', job: '', provider: 'fake', model: 'dev', effort: null, level: 'trusted', approver: 'ceo', extra: '', role: 'developer' });
    await engine.setRoutes([{ from: 'pm', to: id }]);
  });
  await app.close();
}
let bad = 0;
const check = (what, fine, seen) => { if (!fine) bad++; console.log(fine ? 'ok  ' : 'BAD ', what, fine ? '' : JSON.stringify(seen)); };
const { page, show, close } = await plain({ data });
const run = async (steps) => {
  const before = (await page.evaluate(() => window.engine.state())).tasks.length;
  await page.evaluate(async (text) => { const { projects } = await window.engine.state(); await window.engine.sendToPm((await window.engine.newConversation(projects[0].id, 'eyes')).id, text); }, `eyes ${JSON.stringify(steps)} end`);
  const began = Date.now();
  for (; Date.now() - began < 120_000; await new Promise((done) => setTimeout(done, 100))) {
    const task = (await page.evaluate(() => window.engine.state())).tasks[before];
    if (task?.report) return { said: JSON.parse(task.report.summary), ms: Date.now() - began };
  }
  throw new Error('The task did not end.');
};
const steps = [['page_open', { path: 'index.html' }], ['page_act', { action: 'click', selector: '#buy' }], ['page_look', {}], ['page_look', { whole: true }], ['page_look', { whole: true }], ['page_open', { path: 'index.html', width: 375 }], ['page_look', {}]];
const fine = ({ said }) => said.length === steps.length && said.every((one) => one.startsWith('ok')) && [0, 2, 3, 4, 5, 6].every((i) => said[i].startsWith('ok picture')) && said[1].includes('bought');
for (const [name, how] of [['with the office in front', null], ['minimised', 6], ['and back again', 9]]) {
  if (how) { show(how); await new Promise((done) => setTimeout(done, 1500)); }
  const seen = await run(steps);
  check(`pages are seen ${name}`, fine(seen), seen.said.map((one) => one.slice(0, 120)));
  console.log(`     ${seen.ms} ms for ${steps.length} steps`);
}
await close();
console.log(bad ? `${bad} faults` : 'pages are seen in an app started the ordinary way');
process.exit(bad ? 1 : 0);
