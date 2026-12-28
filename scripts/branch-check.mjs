// The branch by the message box in the real window with the simulated team, in both languages: shown only with Git, changed outside,
// switched with the keyboard, each lock, a refusal. Only throwaway repositories. Usage: node scripts/branch-check.mjs [folder for pictures [full]]
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { start, untilState } from './shell.mjs';

const [out, wide] = process.argv.slice(2);
let failed = 0;
async function run(language) {
  const fa = language === 'fa';
  const say = (persian, english) => (fa ? persian : english);
  const check = (name, good, more = '') => { console.log(good ? 'ok  ' : 'FAIL', language, name, good ? '' : more); if (!good) failed++; };
  const { app, page, work, problems } = await start({ data: `out/branch-check-${language}`, size: [1280, 800], theme: fa ? 'dark' : 'light' });
  const git = (...args) => execFileSync('git', ['-c', 'user.name=u', '-c', 'user.email=u@localhost', '-c', 'core.autocrlf=false', ...args], { cwd: work, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const soon = async (name, test, arg, timeout = 15000) => check(name, await page.waitForFunction(test, arg, { timeout }).then(() => true, () => false));
  const shot = async (name) => { if (out) { mkdirSync(out, { recursive: true }); await page.waitForTimeout(400); await page.screenshot({ path: join(out, `${name}-${language}-${wide ? 'full' : 'narrow'}.png`) }); } };
  const shows = (name) => soon(`it shows ${name}`, (one) => document.querySelector('.branch button')?.title.includes(one), name);
  const open = async () => { if (!(await page.locator('.branches').count())) await page.locator('.branch button').first().click(); await page.waitForSelector('.branches'); };
  const row = (name) => page.locator(`.branches li button[title="${name}"]`);
  const send = (to, words) => page.evaluate(async ([to, words]) => { const now = await window.engine.state(); await window.engine.send(now.conversations[0].id, to === 'pm' ? 'pm' : now.employees.find((one) => one.id !== 'pm').id, words); }, [to, words]);
  const quiet = () => untilState(page, (s) => !s.works.length && !s.queue.length && !s.approvals.length, 60000);
  try {
    mkdirSync(work, { recursive: true });
    writeFileSync(join(work, 'title.txt'), 'main\n');
    await page.evaluate(async (persian) => {
      const { engine } = window;
      await engine.setSettings({ welcomed: true, language: persian ? 'fa' : 'en' });
      const project = await engine.addProject();
      const look = { color: '#19b3a3', antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false };
      const sara = await engine.saveEmployee({ name: 'Sara', title: 'Sara', job: '', provider: 'fake', model: 'fake', effort: null, level: 'ask', approver: 'ceo', extra: '', role: 'developer', desk: null, projects: null, look });
      await engine.setRoutes([{ from: 'pm', to: sara.id }]);
      await engine.newConversation(project.id, 'tea');
    }, fa);
    await page.reload();
    await page.waitForFunction(() => window.officeDebug);
    if (!(await page.locator('.composer').count())) await page.locator('.enter').click();
    await page.waitForSelector('.composer');
    if (wide) await page.locator('.chat [data-do=full]').click();
    await page.waitForTimeout(3000);
    check('without Git there is nothing', (await page.locator('.branch').count()) === 0);

    const long = 'feature/a-very-long-name-that-says-everything-about-the-work/and-its-end';
    git('init', '-q', '-b', 'main');
    git('add', '-A');
    git('commit', '-qm', 'one');
    git('switch', '-qc', 'summer');
    writeFileSync(join(work, 'title.txt'), 'summer\n');
    git('commit', '-qam', 'two');
    git('switch', '-q', 'main');
    for (const name of ['فروش-تابستان', long, '-dash']) git('update-ref', `refs/heads/${name}`, 'main');
    git('update-ref', 'refs/remotes/origin/far', 'summer');
    git('remote', 'add', 'origin', 'https://example.invalid/x.git');
    await shows('main');
    git('switch', '-q', '--detach');
    await shows(git('rev-parse', '--short=7', 'HEAD'));
    git('switch', '-q', 'summer');
    await shows('summer');
    git('switch', '-q', 'main');
    await shows('main');

    // ---- with the keyboard alone
    await page.locator('.composer textarea').focus();
    for (let i = 0; i < 12 && !(await page.evaluate(() => document.activeElement?.closest('.branch'))); i++) await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await soon('the list is open, the present one marked', () => document.querySelector('.branches [aria-current=true]')?.title === 'main' && document.querySelector('.branches .far button')?.title === 'far');
    await shot('list');
    check('names go from left to right', await page.evaluate(() => [...document.querySelectorAll('.branch-name')].every((one) => getComputedStyle(one).direction === 'ltr')));
    check('a long one is cut in the middle', (await row(long).innerText()).includes('…') && (await row(long).innerText()).trim().endsWith('its-end'), await row(long).innerText());
    check('nothing is wider than its place', await page.evaluate(() => { const box = document.querySelector('.pop'); return box.scrollWidth <= box.clientWidth + 1; }));
    for (let i = 0; i < 8 && (await page.evaluate(() => document.activeElement?.title)) !== 'summer'; i++) await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await soon('it is switched, and the box is ready', () => document.querySelector('.branch button')?.title.includes('summer') && !document.querySelector('.branches') && document.activeElement?.matches('.composer textarea'));
    check('with its files', readFileSync(join(work, 'title.txt'), 'utf8').startsWith('summer'));
    await open();
    await page.keyboard.press('Escape');
    check('Escape closes it', (await page.locator('.branches').count()) === 0 && (await page.locator('.composer').count()) === 1);

    // ---- the locks
    const locked = (why) => soon(`locked: ${why}`, (word) => document.querySelector('.branches .locked')?.textContent.includes(word) && [...document.querySelectorAll('.branches li button')].every((one) => one.getAttribute('aria-disabled') === 'true'), why);
    await page.locator('.composer textarea').fill(say('نیمه‌کاره', 'half written'));
    await open();
    await locked(say('کادر پیام خالی', 'box is empty'));
    await shot('locked');
    await row('main').dispatchEvent('click');
    await page.waitForTimeout(500);
    check('and a click does nothing', git('branch', '--show-current') === 'summer');
    await page.keyboard.press('Escape');
    await page.locator('.composer textarea').fill('');
    await send('sara', say('آهسته', 'slow, please'));
    await open();
    await locked(say('کار می‌کند', 'someone works'));
    await page.evaluate(() => window.engine.stopAll());
    await quiet();
    await soon('the chat says whom the CEO stopped', (word) => [...document.querySelectorAll('.flow .note')].some((one) => one.textContent.includes(word)), say('اینجا کار Sara را متوقف کردید.', 'You stopped Sara here.'));
    await soon('free again', () => document.querySelector('.branches') && !document.querySelector('.branches .locked'));
    await send('sara', say('عنوان را عوض کن', 'change the title'));
    await untilState(page, (s) => s.approvals.length > 0);
    await locked(say('منتظر جواب', 'waits for an answer'));
    await page.evaluate(async () => { for (const one of (await window.engine.state()).approvals) await window.engine.answerApproval(one.id, 'task'); });
    for (let i = 0; i < 20 && (await page.evaluate(async () => (await window.engine.state()).works.length)); i++) { await page.evaluate(async () => { for (const one of (await window.engine.state()).approvals) await window.engine.answerApproval(one.id, 'task'); }); await page.waitForTimeout(300); }
    await quiet();

    // ---- what she changed is not committed, and the other branch has another one
    await open();
    await row('main').click();
    await soon('refused, with the file', () => document.querySelector('.branches .trouble .files-named')?.textContent.includes('title.txt'));
    check('and the words of Git are one click away', (await page.locator('.branches .trouble details').count()) === 1);
    await shot('refused');
    check('nothing was lost', git('branch', '--show-current') === 'summer' && readFileSync(join(work, 'title.txt'), 'utf8').startsWith('Tea shop'));
    git('checkout', '-q', '--', 'title.txt');

    // ---- one of the server, and many
    await row('far').click();
    await soon('one of the server becomes a local one', () => document.querySelector('.branch button')?.title.includes('far'));
    check('that follows it', git('config', 'branch.far.merge') === 'refs/heads/far');
    for (let i = 0; i < 60; i++) git('update-ref', `refs/heads/more/n${i}`, 'main');
    await open();
    await soon('many get a field to search in', () => document.activeElement?.matches('.branches input'));
    await page.keyboard.type('n59');
    await soon('which finds', () => document.querySelectorAll('.branches li').length === 1);
    await page.keyboard.press('Escape');
    git('switch', '-q', long);
    await shows('its-end');

    // ---- full width
    if (!wide) await page.locator('.chat [data-do=full]').click();
    await page.waitForTimeout(700);
    await open();
    await page.keyboard.press('Escape');
    check('nothing widens the chat', await page.evaluate(() => { const box = document.querySelector('.composer'); return box.scrollWidth <= box.clientWidth + 1; }));
    rmSync(join(work, '.git'), { recursive: true, force: true });
    await soon('gone with the repository', () => !document.querySelector('.branch'), null, 20000);
    check('no errors', problems.length === 0, problems.join('\n'));
  } catch (error) { check('the run', false, error.stack); await page.screenshot({ path: `out/branch-check-${language}.png` }).catch(() => {}); } finally { await app.close(); }
}
await Promise.all(['fa', 'en'].map(run));
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
