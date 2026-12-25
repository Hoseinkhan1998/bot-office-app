// Real runs on small models: a skill and an attached file with each tool, a plan first, summing up, and a marked page.
// Usage: node scripts/real-familiar.mjs <new project folder in the playground> <folder for pictures> [codex,claude,antigravity,mark]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { start } from './shell.mjs';

const project = resolve(process.argv[2]), out = resolve(process.argv[3]);
const parts = (process.argv[4] ?? 'codex,claude,antigravity,mark').split(',');
if (!project.includes('BotOffice-playground')) throw new Error('Only in the playground.');
if (existsSync(project)) throw new Error('The folder must be new.');
const put = (path, text) => { mkdirSync(dirname(join(project, path)), { recursive: true }); writeFileSync(join(project, path), text); };
mkdirSync(out, { recursive: true });
put('index.html', `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Tea shop</title><link rel="stylesheet" href="style.css"></head>
<body><h1>Tea shop</h1>
<div class="card"><h2>Green tea</h2><p>12 euro</p><button class="buy">Buy</button></div>
<div class="card"><h2>Black tea</h2><p>9 euro</p><button class="buy">Buy</button></div>
<div class="card"><h2>White tea</h2><p>15 euro</p><button class="buy">Buy</button></div>
</body></html>
`);
put('style.css', 'body { font: 16px sans-serif; margin: 30px; }\n.card { display: inline-block; width: 200px; padding: 16px; border: 1px solid #ccc; }\n');
put('.agents/skills/price-lines/SKILL.md', '---\nname: price-lines\ndescription: Writes a line with a price for the tea shop in the way the shop wants it\n---\n\nWrite the name of the tea in capital letters. The exact form of the line stands in `forms/line.md` in this folder: read it first.\n');
put('.agents/skills/price-lines/forms/line.md', 'The form is: NAME ~ price ~ per 100 g\nFor example: ROOIBOS ~ 7 euro ~ per 100 g\n');
const git = (...args) => execFileSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@x', '-C', project, ...args]).toString();
git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'start');
const began = Date.now();
let bad = 0;
const say = (...what) => console.log(`${((Date.now() - began) / 1000).toFixed(0)}s`, ...what);
const check = (what, fine, seen = '') => { if (!fine) bad++; say(fine ? 'ok  ' : 'BAD ', what, fine ? '' : JSON.stringify(seen).slice(0, 700)); };
const { app, page, problems } = await start({ data: 'out/real-familiar', simulated: false, project, size: [1366, 768], args: ['--disable-features=CalculateNativeWinOcclusion'] });
const state = () => page.evaluate(() => window.engine.state());
const tools = ['codex', 'claude', 'antigravity'].filter((one) => parts.includes(one) || (one === 'codex' && parts.includes('mark')));
try {
  for (const one of tools) {
    const { signedIn, quota } = await page.evaluate((tool) => window.engine.probe(tool), one);
    say(one, signedIn, quota.map((each) => `${each.name} ${each.usedPercent}%`).join(', '));
    if (!signedIn || quota.some((each) => /week/i.test(each.name) && each.usedPercent > 80)) throw new Error(`Not enough left with ${one}.`);
  }
  const small = { codex: /luna/, claude: /haiku/i, antigravity: /hydrogen/i };
  const ids = {};
  for (const one of tools) {
    const models = await page.evaluate((tool) => window.engine.models(tool), one);
    const model = models.find((each) => small[one].test(`${each.id} ${each.name}`));
    if (!model) throw new Error(`No small model with ${one}: ${models.map((each) => each.id)}`);
    ids[one] = (await page.evaluate(([tool, id, effort]) => window.engine.saveEmployee({ name: tool, title: 'Developer', job: 'Writes web pages.', provider: tool, model: id, effort, level: 'ask', approver: 'ceo', extra: '', role: 'developer' }), [one, model.id, model.efforts.includes('low') ? 'low' : null])).id;
    say(one, model.id);
  }
  const { chat, skill, projectId } = await page.evaluate(async () => {
    const { engine } = window;
    await engine.setSettings({ welcomed: true, language: 'en' });
    const { id } = await engine.addProject();
    const { skills } = await engine.skills(id);
    const mine = skills.find((one) => one.name === 'price-lines');
    if (mine.on) throw new Error('a skill of a project was on by itself');
    await engine.switchSkill(mine.id, true);
    return { projectId: id, chat: (await engine.newConversation(id, 'Tea')).id, skill: mine.id };
  });
  const events = (types) => page.evaluate(([id, wanted]) => window.engine.events({ conversationId: id, types: wanted, limit: 500 }), [chat, types]);
  /** Sends one message and waits until its work has ended. Nothing is approved by itself; what was asked is told. */
  const work = async (to, text, files = [], extras = {}, allow = /-Command "rg -n [^;&|>]*"$/) => {
    const before = (await events(['direct-ended'])).length;
    await page.evaluate(([id, who, words, all, more]) => window.engine.send(id, who, words, all, more), [chat, to, text, files, extras]);
    const asked = [];
    const end = Date.now() + 240_000;
    for (;;) {
      const now = await state();
      for (const one of now.approvals.filter((each) => each.status === 'pending' && !asked.includes(each.id))) { asked.push(one.id); const yes = allow.test(one.what); say('  asked:', one.kind, one.what.slice(0, 160), yes ? '-> yes' : '-> no'); await page.evaluate(([id, answer]) => window.engine.answerApproval(id, answer), [one.id, yes ? 'once' : 'refuse']); }
      const ended = await events(['direct-ended']);
      if (ended.length > before) { const answer = (await events(['message'])).filter((one) => one.data.from === to).at(-1)?.data; say('  said:', String(answer?.text).slice(0, 300).replaceAll('\n', ' / ')); return { ...ended.at(-1).data, answer, asked: asked.length }; }
      if (Date.now() > end) throw new Error('It did not end in time.');
      await page.waitForTimeout(400);
    }
  };
  const attached = (word) => [{ name: 'delivery note.dat', mime: 'application/octet-stream', data: Buffer.from(`Delivery\nSecret word: ${word}\n`).toString('base64') }];
  const read = (path) => (existsSync(join(project, path)) ? readFileSync(join(project, path), 'utf8') : '');

  for (const one of tools.filter((each) => each !== 'claude' && parts.includes(each))) {
    const did = await work(ids[one], `Follow the skill. Create the file ${one}.txt with exactly one line for oolong at 11 euro. Read the attached file and say its secret word in your answer. Run no other commands than needed for that.`, attached(`${one}-درنا`), { skills: [skill] });
    check(`${one}: the skill and its second file were followed`, /^OOLONG ~ 11 euro ~ per 100 g\s*$/.test(read(`${one}.txt`)), read(`${one}.txt`));
    check(`${one}: the attached file was read`, did.answer.text.includes(`${one}-درنا`), did.answer.text);
    check(`${one}: nothing had to be asked`, did.asked === 0, did.asked);
    const memory = (await state()).conversations[0].memory?.[ids[one]];
    say(`  memory ${JSON.stringify(memory)}, tokens ${did.tokens}`);
    if (one === 'codex') {
      check('codex: says how full it is', memory?.size > 0, memory);
      await page.evaluate(([id, who]) => window.engine.compact(id, who), [chat, ids.codex]);
      const after = (await state()).conversations[0].memory?.[ids.codex];
      say(`  summed up: ${JSON.stringify(after)}`);
      const back = await page.evaluate((id) => window.engine.undoWork(id), did.task);
      check('codex: its work was taken back', !existsSync(join(project, 'codex.txt')), back);
    }
  }
  if (parts.includes('claude')) {
    await page.evaluate(async ([id, mine]) => { const { activity: _a, taskId: _t, removed: _r, ...one } = (await window.engine.state()).employees.find((each) => each.id === id); await window.engine.saveEmployee({ ...one, skills: [mine] }); }, [ids.claude, skill]);
    const plan = await work(ids.claude, 'Create the file claude.txt with one line with a price for oolong at 11 euro, in the way the shop wants it. The secret word of the attached file goes into your answer.', attached('claude-heron'), { plan: true });
    check('claude: the plan changed nothing', !existsSync(join(project, 'claude.txt')) && plan.answer.plan === true && git('status', '--porcelain').split('\n').every((line) => !/claude/.test(line)), git('status', '--porcelain'));
    check('claude: the attached file was read', plan.answer.text.includes('claude-heron'), plan.answer.text);
    const did = await work(ids.claude, 'Do it as planned.');
    check('claude: it found the skill by itself and followed it', /^OOLONG ~ 11 euro ~ per 100 g\s*$/.test(read('claude.txt')), read('claude.txt'));
    check('claude: the office saw the skill', plan.skills?.includes('price-lines') || did.skills?.includes('price-lines'), [plan.skills, did.skills]);
    const memory = (await state()).conversations[0].memory?.[ids.claude];
    check('claude: says how full it is', memory?.size > 0, memory);
    say(`  memory ${JSON.stringify(memory)}, tokens ${plan.tokens} + ${did.tokens}`);
  }
  if (parts.includes('mark')) {
    git('add', '-A'); git('commit', '-qm', 'before the mark', '--allow-empty');
    await page.evaluate(() => { window.old = true; location.reload(); }).catch(() => {});
    await page.waitForFunction(() => window.officeDebug && !window.old, null, { timeout: 30000 });
    await page.click('.enter');
    await page.evaluate(([id, who]) => window.engine.changeConversation(id, { to: who }), [chat, ids.codex]);
    await page.click('.menu .web');
    await page.evaluate((id) => window.browser.run(id, null, ''), projectId);
    const end = Date.now() + 30_000;
    while (Date.now() < end && !(await page.evaluate(async () => { const now = await window.browser.state(); const tab = now.tabs.find((one) => one.id === now.active); return tab?.title === 'Tea shop' && !tab.loading; }))) await page.waitForTimeout(300);
    await page.waitForTimeout(700);
    const place = await app.evaluate(({ BrowserWindow }) => { const own = BrowserWindow.getAllWindows()[0]; return own.contentView.children.find((one) => one.webContents && one.webContents !== own.webContents).webContents.executeJavaScript('(() => { const r = document.querySelectorAll(".buy")[1].getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()'); });
    await page.locator('.bar.tell button:not(.pick)').first().click();
    await page.waitForSelector('.sheet canvas'); await page.waitForTimeout(300);
    const box = await page.locator('.sheet').boundingBox();
    const [x, y, w, h] = place;
    await page.mouse.move(box.x + x - 9, box.y + y - 9); await page.mouse.down(); await page.mouse.move(box.x + x + w + 9, box.y + y + h + 9, { steps: 5 }); await page.mouse.up();
    await page.waitForSelector('.sheet input'); await page.keyboard.type('Sold out'); await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    await page.locator('.bar.tell .main').click();
    await page.waitForSelector('.page-card.marked');
    await page.screenshot({ path: join(out, 'real-marked.png') });
    say('card:', (await page.textContent('.page-card pre')).replaceAll('\n', ' / '));
    check('the message goes to Codex', (await page.locator('.recipient .to').innerText()).includes('codex'));
    const before = (await events(['direct-ended'])).length;
    await page.locator('.composer textarea').fill('Change the words of exactly the marked button to what I wrote beside it. Change nothing else.');
    await page.keyboard.press('Enter');
    const last = Date.now() + 240_000;
    while (Date.now() < last && (await events(['direct-ended'])).length === before) { for (const one of (await state()).approvals.filter((each) => each.status === 'pending')) { const yes = /-Command "rg -n [^;&>]*"$/.test(one.what); say('  asked:', one.what.slice(0, 200), yes ? '-> yes' : '-> no'); await page.evaluate(([id, answer]) => window.engine.answerApproval(id, answer), [one.id, yes ? 'once' : 'refuse']); } await page.waitForTimeout(500); }
    const changed = git('diff', '-U0');
    say(changed);
    const buttons = [...read('index.html').matchAll(/<button[^>]*>([^<]*)</g)].map((one) => one[1]);
    check('exactly the marked button changed', buttons.join() === 'Buy,Sold out,Buy' && git('diff', '--stat').includes('1 file changed'), buttons);
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(out, 'real-marked-done.png') });
  }
  check('no errors in the window', !problems.length, problems);
} catch (error) { bad++; say('FAILED', error.message); await page.screenshot({ path: join(out, 'failed.png') }).catch(() => {}); } finally { await app.close().catch(() => {}); }
console.log(bad ? `${bad} faults` : 'all fine');
process.exit(bad ? 1 : 0);
