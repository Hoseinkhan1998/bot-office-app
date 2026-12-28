// Forks with the user's own accounts and the smallest model: the PM hears two words, a fork after the first one must know only that, the
// source and a fork of everything know both, and what is told to one side stays there. Then the same once in a direct talk, and the news of
// another branch. About ten short turns. With `compacted` instead: the source is summed up after the first word, and the fork from before that
// must still be right. Usage: node scripts/real-fork.mjs <claude|antigravity|codex> <new folder> <new data folder> <folder for pictures> [compacted]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { start } from './shell.mjs';
import { playground } from './playground.mjs';

const [tool, folder, office, out, only] = process.argv.slice(2);
if (!out) throw new Error('Usage: node scripts/real-fork.mjs <tool> <new folder> <data folder> <output folder>');
const root = playground(folder), data = playground(office), project = join(root, 'tea-shop');
if (existsSync(root) || existsSync(data)) throw new Error('Both folders must be new.');
for (const one of [out, project]) mkdirSync(one, { recursive: true });
writeFileSync(join(project, 'title.txt'), 'Tea\n');
const git = (...args) => execFileSync('git', ['-c', 'user.name=u', '-c', 'user.email=u@localhost', ...args], { cwd: project, encoding: 'utf8' }).trim();
git('init', '-q', '-b', 'main');
git('add', '-A');
git('commit', '-qm', 'first');
git('branch', 'summer');
const began = Date.now();
const note = (...what) => console.log(`${((Date.now() - began) / 1000).toFixed(1)}s`, tool, ...what);
let bad = 0;
const check = (name, good) => { note(good ? 'ok  ' : 'FAIL', name); if (!good) bad++; };
let { app, page, problems } = await start({ data, fresh: false, simulated: false, project, size: [1366, 768] });
try {
  await page.evaluate(() => { localStorage.setItem('address-hidden', '1'); });
  const account = await page.evaluate((one) => window.engine.probe(one), tool);
  note(account.version, JSON.stringify(account.quota?.map((one) => [one.name ?? one.window ?? '', one.used ?? one.left ?? null])), account.problem ?? '');
  const model = await page.evaluate(async (one) => {
    const small = { claude: /haiku/i, codex: /luna|mini/i, antigravity: /flash|helium/i }[one];
    return (await window.engine.models(one)).find((it) => small.test(`${it.id} ${it.name}`));
  }, tool);
  note('model', model.id);
  const { projectId, sara } = await page.evaluate(async ([provider, it]) => {
    const { engine } = window;
    await engine.setSettings({ welcomed: true, language: 'en' });
    const effort = it.efforts?.includes('low') ? 'low' : null;
    const { activity: _a, taskId: _t, removed: _r, ...pm } = (await engine.state()).employees.find((one) => one.id === 'pm');
    await engine.saveEmployee({ ...pm, provider, model: it.id, effort });
    const look = { color: '#19b3a3', antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false };
    const sara = await engine.saveEmployee({ name: 'Sara', title: 'Developer', job: '', provider, model: it.id, effort, level: 'ask', approver: 'ceo', extra: '', role: 'developer', desk: null, projects: null, look });
    return { projectId: (await engine.addProject()).id, sara: sara.id };
  }, [tool, model]);
  await page.reload();
  await page.waitForFunction(() => window.officeDebug);
  await page.locator('.enter').click();
  /** Says something and gives the words that came back. */
  const say = async (chat, to, text) => {
    const last = await page.evaluate(async (id) => Math.max(0, ...(await window.engine.events({ conversationId: id, limit: 3000 })).map((one) => one.seq)), chat);
    await page.evaluate(([id, who, words]) => window.engine.send(id, who, words), [chat, to, text]);
    const end = Date.now() + 150_000;
    for (let calm = 0; calm < 3;) {
      const now = await page.evaluate(() => window.engine.state());
      for (const one of now.approvals.filter((it) => it.status === 'pending')) { note('  asked', one.what.slice(0, 120), '-> refused'); await page.evaluate((id) => window.engine.answerApproval(id, 'refuse'), one.id); }
      calm = now.works.length || now.queue.length ? 0 : calm + 1;
      if (Date.now() > end) throw new Error('took too long');
      await page.waitForTimeout(250);
    }
    const all = (await page.evaluate((id) => window.engine.events({ conversationId: id, limit: 3000 }), chat)).filter((one) => one.seq > last);
    const answer = all.filter((one) => one.type === 'message' && one.data.from !== 'ceo').map((one) => one.data.text).join('\n');
    note(`  [${chat.slice(0, 4)}] ${text}\n      -> ${answer.trim().replaceAll('\n', ' / ').slice(0, 500)}`);
    for (const one of all.filter((it) => it.type === 'turn-ended')) note('  session', JSON.stringify(one.data.session ?? null)?.slice(0, 200));
    for (const one of all.filter((it) => it.type === 'problem')) note('  PROBLEM', JSON.stringify(one.data).slice(0, 300));
    return answer;
  };
  const ASK = 'Which code words did I tell you in this talk? Answer only with the words themselves. Use no tools.';
  const answers = async (chat) => (await page.evaluate((id) => window.engine.events({ conversationId: id, limit: 3000 }), chat)).filter((one) => one.type === 'message' && one.data.from !== 'ceo');
  const round = async (name, to) => {
    note(`== ${name}`);
    const source = await page.evaluate(async ([id, title]) => (await window.engine.newConversation(id, title)).id, [projectId, name]);
    await say(source, to, 'The code word is TULIP. Answer only with "ok" and use no tools.');
    const first = (await answers(source)).at(-1).seq;
    await say(source, to, 'A second code word is ANCHOR. Answer only with "ok" and use no tools.');
    const middle = (await page.evaluate(([id, seq]) => window.engine.fork(id, seq), [source, first])).id;
    const whole = (await page.evaluate((id) => window.engine.fork(id), source)).id;
    const inMiddle = await say(middle, to, ASK);
    check(`${name}: the fork in the middle knows the first word and not the second`, /TULIP/.test(inMiddle) && !/ANCHOR/.test(inMiddle));
    const inWhole = await say(whole, to, `A third code word is COPPER. ${ASK}`);
    check(`${name}: the fork at the end knows both and its own`, /TULIP/.test(inWhole) && /ANCHOR/.test(inWhole) && /COPPER/.test(inWhole));
    const inSource = await say(source, to, ASK);
    check(`${name}: the source knows its two and nothing of the forks`, /TULIP/.test(inSource) && /ANCHOR/.test(inSource) && !/COPPER/.test(inSource));
    return source;
  };
  if (only === 'compacted') {
    const source = await page.evaluate(async (id) => (await window.engine.newConversation(id, 'compacted')).id, projectId);
    await say(source, 'pm', 'The code word is TULIP. Answer only with "ok" and use no tools.');
    const first = (await answers(source)).at(-1).seq;
    await say(source, 'pm', 'A second code word is ANCHOR. Answer only with "ok" and use no tools.');
    if (tool === 'claude') {
      // the office cannot ask Claude Code for it, but the tool does it by itself in long talks; here its own command does
      const native = (await page.evaluate((id) => window.engine.events({ conversationId: id, limit: 3000 }), source)).findLast((one) => one.type === 'turn-ended').data.session.native;
      // the window lets go of the session first
      await app.close();
      const said = execFileSync('claude', ['-p', '--resume', native, '--setting-sources', '""', '--strict-mcp-config', '--model', 'haiku', '--output-format', 'json', '/compact'], { cwd: project, encoding: 'utf8', shell: true, timeout: 180_000, stdio: ['ignore', 'pipe', 'pipe'] });
      note('compacted by the tool:', said.replace(/\s+/g, ' ').slice(0, 260));
      ({ app, page, problems } = await start({ data, fresh: false, simulated: false, project, size: [1366, 768] }));
    } else { await page.evaluate((id) => window.engine.compact(id, 'pm'), source); note('compacted by the office'); }
    await say(source, 'pm', 'A third code word is COPPER. Answer only with "ok" and use no tools.');
    for (const [name, seq, know, not] of [['before it', first, /TULIP/, /ANCHOR|COPPER/], ['at the end', undefined, /TULIP[^]*ANCHOR[^]*COPPER/, /PEPPER/]]) {
      const fork = (await page.evaluate(([id, at]) => (at ? window.engine.fork(id, at) : window.engine.fork(id)), [source, seq])).id;
      const answer = await say(fork, 'pm', ASK);
      check(`compacted: a fork ${name} is right`, know.test(answer) && !not.test(answer));
      const all = await page.evaluate((id) => window.engine.events({ conversationId: id, limit: 3000 }), fork);
      for (const one of all.filter((it) => ['agent-opened', 'fork-lost', 'problem'].includes(it.type))) note('  ', one.type, JSON.stringify({ ...one.data, tools: undefined }).slice(0, 260));
    }
    throw null;
  }
  await round('PM', 'pm');
  const direct = await round('direct', sara);
  await page.evaluate((id) => window.engine.switchBranch(id, 'refs/heads/summer'), projectId);
  check('the branch is another one', git('branch', '--show-current') === 'summer');
  const news = await say(direct, sara, 'On which Git branch is this folder now, as far as you were told? Answer only with its name and use no tools.');
  check('and she was told', /summer/i.test(news));
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(out, `real-${tool}.jpg`), type: 'jpeg', quality: 88 });
  check('no problems in the window', problems.length === 0);
  if (problems.length) note(problems);
} catch (error) { if (error) check(`the run: ${error.message}`, false); } finally { await app.close().catch(() => {}); }
note(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
