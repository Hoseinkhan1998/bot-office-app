// An employee uses a website in an app that was started without the switches of Playwright: in a tab nobody looks at, with
// the office minimised, and back again. Usage: node scripts/web-plain.mjs
import { mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { plain } from './plain.mjs';
import { start } from './shell.mjs';
import { NAMES, sites } from './web-pages.mjs';

const data = resolve('out/web-plain'), project = join(data, 'shop'), env = { BOT_OFFICE_TEST_SITES: NAMES.join(',') };
rmSync(data, { recursive: true, force: true });
mkdirSync(project, { recursive: true });
const web = await sites();
{
  const { app, page } = await start({ data, fresh: false, project, env });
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
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const check = (what, fine, seen) => { if (!fine) bad++; console.log(fine ? 'ok  ' : 'BAD ', what, fine ? '' : JSON.stringify(seen)); };
const { page, show, close } = await plain({ data, env });
const steps = [['web_open', { address: web.shop, why: 'x', use: true }], ['web_act', { action: 'click', selector: '#more' }], ['web_act', { action: 'type', selector: '#q', text: 'rye', enter: true }], ['web_look', { picture: true }], ['web_open', { address: `${web.shop}about`, why: 'x' }], ['web_act', { action: 'scroll', text: 'down' }], ['web_read', {}]];
const run = async () => {
  const before = (await page.evaluate(() => window.engine.state())).tasks.length;
  await page.evaluate(async (text) => { const { projects } = await window.engine.state(); await window.engine.sendToPm((await window.engine.newConversation(projects[0].id, 'web')).id, text); }, `eyes ${JSON.stringify(steps)} end`);
  const began = Date.now();
  for (; Date.now() - began < 120_000; await pause(80)) {
    const state = await page.evaluate(() => window.engine.state());
    for (const one of state.approvals) if (one.status === 'pending') await page.evaluate((id) => window.engine.answerApproval(id, 'use'), one.id);
    if (state.tasks[before]?.report) return { said: JSON.parse(state.tasks[before].report.summary), ms: Date.now() - began };
  }
  throw new Error('The task did not end.');
};
const fine = ({ said }) => said.length === steps.length && said.every((one) => one.startsWith('ok')) && [0, 3, 4].every((i) => said[i].startsWith('ok picture')) && said[1].includes('Rye, wheat') && said[2].includes('Two kinds') && /screen [2-9]/.test(said[5]) && said[6].includes('Paragraph 60');
for (const [name, how] of [['with the office in front', null], ['minimised', 6], ['and back again', 9]]) {
  if (how) { show(how); await pause(1500); }
  const seen = await run();
  check(`a website is used ${name}`, fine(seen), seen.said.map((one) => one.slice(0, 200)));
  console.log(`     ${seen.ms} ms for ${steps.length} steps`);
}
await close();
web.close();
console.log(bad ? `${bad} faults` : 'websites work in an app started the ordinary way');
process.exit(bad ? 1 : 0);
