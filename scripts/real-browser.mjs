// One real run on small models without Claude: the team builds a small page, the user runs it, points at what is wrong,
// writes one sentence, and the team repairs exactly that. Only in a throwaway folder.
// Usage: node scripts/real-browser.mjs <new project folder> <folder for pictures>
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { start } from './shell.mjs';

const project = resolve(process.argv[2]);
const out = resolve(process.argv[3]);
if (!project.includes('BotOffice-playground')) throw new Error('Only in the playground.');
if (existsSync(project)) throw new Error('The folder must be new.');
mkdirSync(project, { recursive: true });
mkdirSync(out, { recursive: true });
const git = (...args) => execFileSync('git', ['-C', project, ...args]).toString();
git('init', '-q');
git('-c', 'user.name=x', '-c', 'user.email=x@x', 'commit', '-qm', 'empty', '--allow-empty');
const began = Date.now();
const say = (...what) => console.log(`${((Date.now() - began) / 1000).toFixed(0)}s`, ...what);
const { app, page, problems } = await start({ data: 'out/real-browser', simulated: false, project, size: [1366, 768], args: ['--disable-features=CalculateNativeWinOcclusion'] });
const pid = await app.evaluate(() => process.pid);
const shot = (name) => execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/window-shot.ps1', String(pid), join(out, `${name}.png`)]);
const state = () => page.evaluate(() => window.engine.state());
const web = () => page.evaluate(() => window.browser.state());
const until = async (what, test, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (await test()) return; await page.waitForTimeout(500); } throw new Error(`Never happened: ${what}`); };
/** Everybody is done and the PM has answered; approvals of the CEO are only told, never given. */
const settled = async () => {
  await page.waitForTimeout(4000);
  let told = '';
  await until('the team is done', async () => {
    const now = await state();
    const open = now.approvals.find((one) => one.status === 'pending' && one.approver === 'ceo');
    if (open && open.id !== told) { told = open.id; say('asks the CEO:', JSON.stringify(open).slice(0, 400)); await page.evaluate((id) => window.engine.answerApproval(id, 'refuse'), open.id); }
    const question = now.questions.find((one) => !one.answer);
    if (question) { say('question:', question.text); await page.evaluate((id) => window.engine.answerQuestion(id, 'Decide yourself.'), question.id); }
    return now.employees.every((one) => one.activity !== 'thinking' && !one.taskId) && now.tasks.length > 0 && now.tasks.every((one) => ['accepted', 'failed'].includes(one.status));
  }, 12 * 60_000);
  const events = await page.evaluate(() => window.engine.events({ types: ['message'], limit: 200 }));
  say('PM:', events.filter((one) => one.employeeId === 'pm' && !one.taskId).at(-1)?.data.text);
};
try {
  const limits = await page.evaluate(async () => { const found = []; for (const one of ['codex', 'antigravity']) { const { signedIn, quota } = await window.engine.probe(one); found.push([one, signedIn, quota]); } return found; });
  say('limits', JSON.stringify(limits));
  if (limits.some(([, signedIn, quota]) => !signedIn || quota.some((one) => /week/i.test(one.name) && one.usedPercent > 80))) throw new Error('Not enough left on the accounts.');
  await page.evaluate(async () => {
    const { engine } = window;
    await engine.setSettings({ welcomed: true, language: 'fa' });
    const { activity: _a, taskId: _t, removed: _r, ...pm } = (await engine.state()).employees.find((one) => one.id === 'pm');
    await engine.saveEmployee({ ...pm, provider: 'codex', model: 'gpt-6-luna', effort: 'low' });
    const sara = await engine.saveEmployee({ name: 'سارا', title: 'برنامه‌نویس', job: 'Writes web pages and code.', provider: 'antigravity', model: 'gemini-4-hydrogen', effort: 'low', level: 'trusted', approver: 'ceo', extra: '', role: 'developer' });
    await engine.setRoutes([{ from: 'pm', to: sara.id }]);
    await engine.addProject();
    window.old = true; location.reload();
  }).catch(() => {});
  await page.waitForFunction(() => window.officeDebug && !window.old, null, { timeout: 30000 });
  await page.click('.enter');
  const send = async (text) => { await page.fill('.composer textarea', text); await page.keyboard.press('Enter'); };
  await send('یک صفحهٔ وب کوچک برای نانوایی «گندم» بساز: عنوان، سه نان با قیمت، و سه دکمهٔ جدا: «سفارش»، «تماس» و «نقشه». روی دکمهٔ تماس عمداً بنویس «تمااس» تا بعداً اصلاحش را امتحان کنم. فقط index.html و style.css، و یک package.json با اسکریپت dev که با یک فایل server.js بدون هیچ بسته‌ای صفحه را روی پورت ۴۱۷۳ نشان بدهد و نشانی را چاپ کند. لازم نیست خودتان سرور را اجرا نگه دارید.');
  await settled();
  git('add', '-A'); git('-c', 'user.name=x', '-c', 'user.email=x@x', 'commit', '-qm', 'built');
  say('files:', git('ls-files').split('\n').join(' '));
  await page.click('.menu .web');
  await page.locator('.bar:not(.tell) > button').last().click();
  await page.waitForSelector('.runner .command');
  say('command:', await page.textContent('.runner .command'));
  shot('14-real-run');
  await page.click('.runner .main');
  await until('the page opens by itself', async () => { const now = await web(); return now.runs[0]?.address && now.tabs.find((one) => one.id === now.active)?.title; }, 60_000);
  await page.locator('.bar:not(.tell) > button').last().click();
  await page.waitForTimeout(800);
  const inside = (code) => app.evaluate(({ BrowserWindow }, script) => { const window = BrowserWindow.getAllWindows()[0]; return window.contentView.children.find((one) => one.webContents && one.webContents !== window.webContents && one.getVisible()).webContents.executeJavaScript(script); }, code);
  const spot = await inside('(()=>{const e=[...document.querySelectorAll("button,a")].find(e=>/تما+س/.test(e.textContent));e.scrollIntoView({block:"center"});const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,e.textContent.trim()]})()');
  say('the wrong element says', spot[2]);
  await page.click('.pick');
  await page.waitForTimeout(400);
  const press = (types) => app.evaluate(({ BrowserWindow }, [kinds, x, y]) => { const window = BrowserWindow.getAllWindows()[0]; const view = window.contentView.children.find((one) => one.webContents && one.webContents !== window.webContents && one.getVisible()); for (const type of kinds) view.webContents.sendInputEvent({ type, x, y, button: 'left', clickCount: 1 }); }, [types, Math.round(spot[0]), Math.round(spot[1])]);
  await press(['mouseMove']);
  await page.waitForTimeout(600);
  shot('15-real-pointing');
  await press(['mouseDown', 'mouseUp']);
  await page.waitForSelector('.page-card');
  say('card:', await page.textContent('.page-card pre'));
  await page.fill('.composer textarea', 'این دکمه غلط املایی دارد؛ باید «تماس» باشد.');
  shot('16-real-card');
  if (await page.locator('.composer .warn').count()) { say('warning:', await page.textContent('.composer .warn')); await page.locator('.page-card button.text').click(); }
  await page.focus('.composer textarea');
  await page.keyboard.press('Enter');
  await settled();
  const now = await state();
  say('brief of the repair:', now.tasks.at(-1).brief);
  say('changed:\n' + git('diff', '--stat') + git('diff', '-U0'));
  await page.click('.bar > .quiet >> nth=2');
  await page.waitForTimeout(1500);
  shot('17-real-repaired');
  say('now it says', await inside('[...document.querySelectorAll("button,a")].map(e=>e.textContent.trim()).join(" | ")'));
  say('still running between tasks:', (await web()).runs[0].status);
  await page.evaluate(() => window.browser.stopRun());
  say('stopped:', (await web()).runs[0].status, 'port free:', await fetch('http://localhost:4173').then(() => false, () => true));
  say('tokens', JSON.stringify(now.tasks.map((one) => one.evidence?.tokens)), 'problems', JSON.stringify(problems));
} catch (error) { say('FAILED', error.message); try { shot('failed'); } catch { /* no window */ } } finally { await app.close().catch(() => {}); }
process.exit(0);
