// Real runs on the smallest models: each connected tool reads two calm public pages, and nothing is sent anywhere.
// Usage: node scripts/real-web.mjs <new project folder below the playground> <folder for pictures> [codex|antigravity|claude ...]
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { playground } from './playground.mjs';
import { start } from './shell.mjs';

const [folder, pictures, ...only] = process.argv.slice(2);
const project = playground(folder), out = resolve(pictures);
if (existsSync(project)) throw new Error('The folder must be new.');
mkdirSync(project, { recursive: true });
mkdirSync(out, { recursive: true });
writeFileSync(join(project, 'README.md'), '# Notes\n');
const began = Date.now();
const say = (...what) => console.log(`${((Date.now() - began) / 1000).toFixed(0)}s`, ...what);
const { app, page, problems } = await start({ data: 'out/real-web', simulated: false, project, size: [1366, 768] });
const state = () => page.evaluate(() => window.engine.state());
try {
  const { id: projectId } = await page.evaluate(async () => { await window.engine.setSettings({ welcomed: true, language: 'en' }); return window.engine.addProject(); });
  for (const tool of only.length ? only : ['codex', 'antigravity', 'claude']) {
    const { probe, models } = await page.evaluate(async (one) => { const found = await window.engine.probe(one); return { probe: found, models: found.signedIn ? await window.engine.models(one).catch(() => []) : [] }; }, tool);
    say(tool, JSON.stringify({ signedIn: probe.signedIn, quota: probe.quota, models: models.map((one) => one.id) }));
    if (!probe.signedIn) { say(tool, 'SKIPPED: not signed in'); continue; }
    if (probe.quota.some((one) => /week/i.test(one.name) && one.usedPercent > 80)) { say(tool, 'SKIPPED: less than a fifth of the week is left'); continue; }
    const wish = { codex: /luna/, antigravity: /hydrogen|flash|lite/, claude: /haiku/ }[tool];
    const model = models.find((one) => wish.test(one.id))?.id;
    if (!model) { say(tool, 'SKIPPED: no small model'); continue; }
    const { chat, person } = await page.evaluate(async ([provider, which, where, effort]) => {
      const one = await window.engine.saveEmployee({ name: `Reader ${provider}`, title: 'Researcher', job: 'Reads websites.', provider, model: which, effort, level: 'read', approver: 'ceo', extra: '', role: 'researcher' });
      return { person: one.id, chat: (await window.engine.newConversation(where, provider)).id };
    }, [tool, model, projectId, models.find((one) => one.id === model)?.efforts?.includes('low') ? 'low' : null]);
    const sent = Date.now();
    await page.evaluate(([where, to]) => window.engine.send(where, to, 'Use the office tools for websites, not your own search. Open https://example.com/ and tell me its heading. Then open https://en.wikipedia.org/wiki/Teapot, read the article, and tell me in one sentence where the teapot was invented. Only look, send nothing.', []), [chat, person]);
    const answered = new Set();
    let shown = false;
    await page.waitForTimeout(1500);
    for (const end = Date.now() + 5 * 60_000; ; await page.waitForTimeout(200)) {
      const now = await state();
      for (const one of now.approvals) if (one.status === 'pending' && !answered.has(one.id)) {
        answered.add(one.id);
        const fine = one.web?.type === 'site' && ['example.com', 'wikipedia.org'].includes(one.web.site);
        say(tool, 'ASKS', JSON.stringify({ kind: one.kind, what: one.what, web: one.web, why: one.why, human: one.human }), fine ? '-> only look' : '-> no');
        await page.evaluate(([id, how]) => window.engine.answerApproval(id, how), [one.id, fine ? 'look' : 'refuse']);
      }
      if (!shown && (await page.evaluate(() => window.browser.state())).tabs.some((one) => one.held && one.url.includes('wikipedia'))) { shown = true; await page.screenshot({ path: join(out, `real-${tool}.jpg`), type: 'jpeg', quality: 84 }); }
      if (!now.works.some((one) => one.conversationId === chat) && !now.queue.length) break;
      if (Date.now() > end) { await page.evaluate(([who, where]) => window.engine.stopEmployee(who, where), [person, chat]); say(tool, 'STOPPED: too long'); break; }
    }
    const events = await page.evaluate((id) => window.engine.events({ conversationId: id, limit: 500 }), chat);
    const { evidence } = (await state()).tasks.findLast((one) => one.conversationId === chat) ?? {};
    say(tool, 'ANSWER', events.filter((one) => one.type === 'message' && one.employeeId === person).at(-1)?.data.text);
    say(tool, 'TOOLS', JSON.stringify(events.filter((one) => one.type === 'tool').map((one) => `${one.data.kind}: ${String(one.data.title).slice(0, 80)}`)));
    say(tool, 'SITES', JSON.stringify(evidence?.sites?.map((one) => [one.site, one.url, one.sent.length])), 'problems', JSON.stringify(events.filter((one) => one.type === 'problem').map((one) => one.data)));
    say(tool, 'RESULT', JSON.stringify({ model, seconds: Math.round((Date.now() - sent) / 1000), tokens: evidence?.tokens }));
    for (const one of evidence?.sites ?? []) if (one.picture) { const file = await page.evaluate((id) => window.engine.attachment(id), one.picture); writeFileSync(join(out, `real-${tool}-${one.site}.jpg`), Buffer.from(file.data, 'base64')); }
    const left = (await page.evaluate(() => window.browser.state())).tabs.filter((one) => one.held || /wikipedia|example/.test(one.url));
    say(tool, 'left over', JSON.stringify(left));
  }
  say('problems in the window', JSON.stringify(problems));
} catch (error) { say('FAILED', String(error).slice(0, 500)); } finally { await app.close().catch(() => {}); }
process.exit(0);
