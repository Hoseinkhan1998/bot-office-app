// Two projects in one window: everything of the garden carries a marked word, and with the shop in front none of it may
// stand anywhere in the page. The same walk through the garden finds the word everywhere, so the walk does look there.
// Usage: npm run build, then node scripts/apart-check.mjs
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { start, untilState } from './shell.mjs';

const MARK = 'zebrafish', OWN = 'lantern';
let failed = 0;
const check = (name, good, more = '') => { console.log(good ? 'ok  ' : 'FAIL', name, good ? '' : JSON.stringify(more).slice(0, 700)); if (!good) failed++; };
const site = createServer((request, response) => response.writeHead(200, { 'content-type': 'text/html' }).end(`<title>${decodeURI(request.url).slice(1)} page</title><h1>x</h1>`));
await new Promise((ready) => site.listen(0, '127.0.0.1', ready));
const address = `http://127.0.0.1:${site.address().port}/`;

const data = 'out/apart-check', size = [1700, 900];
let { app, page, problems, folder } = await start({ data, size });
const garden = join(folder, 'garden');
mkdirSync(garden, { recursive: true });
let ids;
try {
  // ---- each project gets everything a project can have, under its own word
  ids = await page.evaluate(async () => { await window.engine.setSettings({ welcomed: true, language: 'en' }); return { shop: (await window.engine.addProject()).project.id }; });
  await app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }); }, garden);
  ids.garden = await page.evaluate(async (from) => { const { asks } = await window.engine.addProject(); return (await window.engine.settleProject(asks.folder, { from, alone: true, free: false })).id; }, ids.shop);
  await page.evaluate(async ([homes, words]) => {
    const { engine } = window;
    for (const [i, home] of homes.entries()) {
      const word = words[i], base = { job: `${word} job`, provider: 'fake', model: 'fake', effort: null, level: 'trusted', approver: 'ceo', extra: `${word} extra`, look: { color: '#19b3a3', antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false } };
      const one = await engine.saveEmployee(home, { ...base, name: `${word}Sara`, title: `${word} developer`, role: 'developer' });
      const two = await engine.saveEmployee(home, { ...base, name: `${word}Omid`, title: `${word} reviewer`, role: 'reviewer' });
      await engine.setRoutes(home, [{ from: 'pm', to: one.id }, { from: one.id, to: two.id, kind: 'pass', when: 'success' }]);
      await engine.saveNote({ projectId: home, text: `${word} fact` });
      await engine.saveNote({ projectId: home, about: 'ceo', text: `${word} wish` });
      const chat = await engine.newConversation(home, i ? 'garden talk' : 'shop talk');
      await engine.sendToPm(chat.id, `${word} write a note`);
    }
  }, [[ids.shop, ids.garden], [OWN, MARK]]);
  await untilState(page, (now) => now.tasks.length >= 2 && now.tasks.every((one) => ['accepted', 'failed'].includes(one.status)) && !now.works.length, 60_000);
  await app.close();

  // what the scripted team has no words for: titles and reports of tasks, and a website answered for good
  const db = new DatabaseSync(join(folder, 'simulated.sqlite'));
  for (const [home, word] of [[ids.shop, OWN], [ids.garden, MARK]]) {
    db.prepare(`UPDATE tasks SET data = json_set(data, '$.title', ?, '$.report.summary', ?) WHERE json_extract(data, '$.projectId') = ?`).run(`${word} task`, `${word} summary`, home);
    db.prepare('INSERT INTO kept VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET data = excluded.data').run(`sites ${home}`, JSON.stringify([{ site: `${word}.test`, rule: 'look', at: 1 }]));
  }
  db.close();
  ({ app, page, problems } = await start({ data, size, fresh: false }));
  page.setDefaultTimeout(8000);

  // ---- the walk
  const menu = (at) => page.locator('.menu button').nth(at).click();
  const settle = (ms = 500) => page.waitForTimeout(ms);
  /** Everything that stands in the page: words, names, titles, addresses and what is in the fields. */
  const all = () => page.evaluate(() => `${document.body.outerHTML}\n${[...document.querySelectorAll('input, textarea, select')].map((one) => one.value).join('\n')}`);
  const walk = async (home, word) => {
    const seen = {};
    const look = async (name) => { await settle(); seen[name] = await all(); };
    await menu(1);
    await page.waitForSelector('.node');
    await page.locator('.drawnfor select').selectOption(home);
    await look('workflow');
    await menu(1);
    await look('labels');
    await page.locator('.labels button', { hasText: `${word} developer` }).first().dispatchEvent('click');
    await page.waitForSelector('.person');
    await look('card of a person');
    await page.locator('.person button', { hasText: 'Edit' }).first().click();
    await page.waitForSelector('dialog');
    await page.evaluate(() => { for (const one of document.querySelectorAll('dialog details')) one.open = true; });
    await look('team form');
    await page.keyboard.press('Escape');
    if (!await page.locator('.chat').count()) await page.locator('.enter').click();
    await look('chat');
    await page.locator('.to.small').click();
    await page.waitForSelector('[role=listbox]');
    await look('people in the box');
    await page.keyboard.press('Escape');
    await page.locator('.chat [data-do=notes]').click();
    await page.waitForSelector('dialog .notes li');
    await look('notes');
    await page.keyboard.press('Escape');
    await menu(3);
    await page.waitForSelector('dialog');
    await look('reports');
    await page.keyboard.press('Escape');
    await menu(5);
    await page.waitForSelector('dialog .site');
    await look('sites');
    await page.keyboard.press('Escape');
    await menu(2);
    await page.waitForSelector('[role=tab]');
    await page.evaluate((url) => window.browser.go(url), `${address}${word}`);
    for (let i = 0; i < 50 && !(await page.evaluate(() => window.browser.state())).tabs.some((one) => one.title.includes('page') && !one.loading); i++) await settle(100);
    await look('tabs');
    await menu(2);
    await settle();
    return seen;
  };
  // the garden first, so that everything of it was on screen once and could be left behind
  const there = await walk(ids.garden, MARK), here = await walk(ids.shop, OWN);
  for (const [name, text] of Object.entries(there)) if (name !== 'chat') check(`the garden shows its own: ${name}`, text.includes(MARK));
  for (const [name, text] of Object.entries(there)) check(`the garden shows nothing of the shop: ${name}`, !text.includes(OWN), around(text, OWN));
  for (const [name, text] of Object.entries(here)) if (name !== 'chat') check(`the shop shows its own: ${name}`, text.includes(OWN));
  for (const [name, text] of Object.entries(here)) check(`the shop shows nothing of the garden: ${name}`, !text.includes(MARK), around(text, MARK));
  function around(text, word) { return [...text.matchAll(new RegExp(word, 'g'))].slice(0, 3).map((one) => text.slice(Math.max(0, one.index - 120), one.index + 60)); }
  check('no error in the window', !problems.length, problems);
} catch (error) { check('ran to the end', false, error.message); await page.screenshot({ path: 'out/apart-check-failed.png' }).catch(() => {}); }
await app.close().catch(() => {});
site.close();
process.exit(failed ? 1 : 0);
