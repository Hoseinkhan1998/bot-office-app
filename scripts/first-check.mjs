// The first start of Codex in a project with many files, with a Codex of our own that needs 40 s for it: it is waited for, the chat says so,
// it can be stopped, and nobody waits a second time. No real tool is started. Usage: npm run build, then node scripts/first-check.mjs [folder for pictures]
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { start } from './shell.mjs';

const base = resolve('out/first-check'), out = process.argv[2];
rmSync(base, { recursive: true, force: true });
mkdirSync(base, { recursive: true });
const tool = join(base, 'pretend.exe');
execFileSync('C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe', ['/nologo', `/out:${tool}`, resolve('scripts/tools/Pretend.cs')]);
let bad = 0;
const check = (what, ok, seen = '') => { console.log(ok ? 'ok  ' : 'BAD ', what, ok ? '' : JSON.stringify(seen)?.slice(0, 600)); if (!ok) bad++; };

async function run(lang) {
  const home = join(base, lang, 'home'), play = join(base, lang, 'play'), project = join(base, lang, 'shop'), fa = lang === 'fa', stops = !fa;
  for (const one of [play, project, join(home, 'AppData/Roaming')]) mkdirSync(one, { recursive: true });
  const exe = join(home, '.vscode/extensions/openai.chatgpt-26.1.2-win32-x64/bin/windows-x86_64/codex.exe');
  mkdirSync(dirname(exe), { recursive: true }); copyFileSync(tool, exe);
  writeFileSync(join(play, 'codex.in'), ''); writeFileSync(join(play, 'codex.first'), '40000');
  const env = { USERPROFILE: home, HOME: home, LOCALAPPDATA: join(home, 'AppData/Local'), APPDATA: join(home, 'AppData/Roaming'), ProgramFiles: join(home, 'Program Files'), PATH: 'C:\\Windows\\System32;C:\\Windows', PRETEND_FOLDER: play, BOT_OFFICE_MADE_UP: '1' };
  const { app, page, problems } = await start({ data: `out/first-check/${lang}/data`, simulated: false, env, project, size: [1280, 800], theme: fa ? 'light' : 'dark' });
  const name = (words) => `${lang}: ${words}`;
  const until = async (test, ms) => { const end = Date.now() + ms; for (;;) { const now = await page.evaluate(() => window.desk.state()); if (test(now)) return now; if (Date.now() > end) throw new Error(`took too long: ${test}`); await page.waitForTimeout(150); } };
  try {
    const [chat, who] = await page.evaluate(async (lang) => {
      const { desk } = window;
      await desk.setSettings({ welcomed: true, language: lang });
      const at = (await desk.addProject()).id;
      const look = { color: '#19b3a3', antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false };
      const { id } = await desk.saveEmployee({ name: lang === 'fa' ? 'سارا' : 'Sara', title: lang === 'fa' ? 'برنامه‌نویس' : 'Developer', job: '', provider: 'codex', model: '', effort: null, level: 'ask', approver: 'ceo', extra: '', role: 'developer', desk: null, look });
      return [(await desk.newConversation(at, lang === 'fa' ? 'صفحهٔ سفارش' : 'Order page')).id, id];
    }, lang);
    await page.reload();
    await page.waitForFunction(() => window.officeDebug);
    await page.locator('.enter').click();
    await page.waitForSelector('.composer');
    const from = Date.now();
    await page.evaluate(([chat, who, words]) => window.desk.send(chat, who, words), [chat, who, fa ? 'عنوان صفحه را عوض کن' : 'change the title of the page']);
    await page.waitForSelector('.prepares', { timeout: 30_000 });
    const line = await page.locator('.prepares').innerText(), time = await page.locator('.live time').innerText();
    check(name('the chat says what it waits for, with the time'), (fa ? /Codex این پروژه را/ : /Codex prepares this project/).test(line) && /[\d۰-۹]:[\d۰-۹]{2}/.test(time), [line, time]);
    check(name('and only once'), (await page.locator('.prepares').count()) === 1);
    await page.waitForTimeout(6000);
    const [box, view] = await page.evaluate(() => { const one = document.querySelector('.prepares'), chat = document.querySelector('.chat'); return [one, chat].map((it) => { const { left, right } = it.getBoundingClientRect(); return [left, right]; }); });
    check(name('it fits in the chat'), box[0] >= view[0] && box[1] <= view[1], [box, view]);
    if (out) { mkdirSync(out, { recursive: true }); await page.screenshot({ path: join(out, `1-preparing-${lang}.png`) }); }
    if (stops) {
      const pressed = Date.now();
      await page.locator('.live [aria-label^="Stop"]').click();
      await until((now) => !now.works.length, 5000);
      check(name('Stop works at once'), Date.now() - pressed < 2500, Date.now() - pressed);
      await page.waitForFunction(() => !document.querySelector('.prepares'));
      check(name('the line is gone with it'), true);
    } else {
      await until((now) => !now.works.length, 60_000);
      const took = Date.now() - from;
      check(name('after 40 s it is still waited for, and the work is done'), took > 39_000, took);
      check(name('the line went away by itself'), (await page.locator('.prepares').count()) === 0);
      const said = await page.evaluate((id) => window.desk.events({ conversationId: id }), chat);
      check(name('no fault, and the answer is there'), said.some((one) => one.type === 'message' && /at work now/.test(one.data.text)) && !said.some((one) => one.type === 'problem'), said.map((one) => one.type));
      await page.evaluate(([chat, who]) => window.desk.send(chat, who, 'and again'), [chat, who]);
      await page.waitForTimeout(300);
      await until((now) => !now.works.length, 20_000);
      check(name('the second time nobody waits'), !readFileSync(join(play, 'codex.log'), 'utf8').trim().split('\n').slice(1).some((one) => one !== 'first 0'), readFileSync(join(play, 'codex.log'), 'utf8'));
    }
    check(name('no error in the window'), !problems.length, problems);
  } catch (error) { check(name('ran to the end'), false, error.message); await page.screenshot({ path: join(base, `${lang}.png`) }).catch(() => {}); }
  await app.close();
}
// two small windows with homes of their own; most of the time both only wait
await Promise.all(['fa', 'en'].map(run));
console.log(bad ? `${bad} BAD` : 'all ok');
process.exit(bad ? 1 : 0);
