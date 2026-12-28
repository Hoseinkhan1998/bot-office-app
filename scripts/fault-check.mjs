// Faults made on purpose while drawing: each costs only its own part, says so, and can be tried again.
// The window is given things the app never sends. Usage: node scripts/fault-check.mjs
import { start, untilState } from './shell.mjs';

let failed = 0;
async function run(language) {
  const fa = language === 'fa';
  const say = (persian, english) => (fa ? persian : english);
  const check = (name, good, more = '') => { console.log(good ? 'ok  ' : 'FAIL', language, name, good ? '' : more); if (!good) failed++; };
  const { app, page } = await start({ data: `out/fault-${language}`, size: [1600, 900], theme: fa ? 'dark' : 'light' });
  const tell = (channel, event) => app.evaluate(({ BrowserWindow }, [to, what]) => BrowserWindow.getAllWindows()[0].webContents.send(to, what), [channel, event]);
  const seen = async (name, test, arg) => check(name, await page.waitForFunction(test, arg, { timeout: 10000 }).then(() => true, () => false));
  const shot = (name) => page.screenshot({ path: `out/fault-${language}-${name}.png` });
  const office = () => page.evaluate(() => Boolean(document.querySelector('.stage canvas') && document.querySelector('.menu')));
  const retry = say('دوباره', 'Try again');
  try {
    const [chat, person] = await page.evaluate(async (lang) => {
      const { desk: engine } = window;
      await engine.setSettings({ welcomed: true, language: lang });
      const project = await engine.addProject();
      await engine.newConversation(project.id, 'other');
      // made in the same millisecond, either of the two could be the newest one that the window opens
      await new Promise((done) => setTimeout(done, 20));
      const { id } = await engine.newConversation(project.id, 'fault');
      const look = { color: '#19b3a3', antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false };
      const sara = await engine.saveEmployee({ name: 'Sara', title: 'Developer', job: '', provider: 'fake', model: 'fake', effort: null, level: 'trusted', approver: 'ceo', extra: '', role: 'developer', desk: null, look });
      return [id, sara.id];
    }, language);
    await page.reload();
    await page.waitForFunction(() => window.officeDebug);
    if (!(await page.locator('.composer').count())) await page.locator('.enter').click();
    await page.waitForTimeout(4000);

    // something for the reports
    await page.evaluate(([c, to]) => window.desk.send(c, to, 'change'), [chat, person]);
    await untilState(page, (s) => s.tasks.length > 0 && !s.works.length);

    // ---- the block of a course
    await page.evaluate(([c, to, words]) => window.desk.send(c, to, words), [chat, person, say('با قدم، آهسته', 'in steps, slow')]);
    await page.waitForSelector('.lively .act');
    await page.waitForTimeout(1500);
    const head = await page.evaluate(async (c) => { const { parts: _p, ...one } = (await window.desk.courses(c)).at(-1); return one; }, chat);
    const patch = (acts, version) => tell('engine:event', { seq: null, at: 1, type: 'course', conversationId: chat, employeeId: person, taskId: null, simulated: true, data: { patches: [{ head: { ...head, version }, from: 0, parts: [{ n: 9000, what: 'act', kind: 'read', acts }] }] } });
    await patch(null, 1e6);
    await seen('a fault in a course says so in its place', (word) => document.querySelector('.lively .missing-part')?.textContent.includes(word), say('روند این کار نمایش داده نشد', 'could not be shown'));
    check('the line, the message box and the office stay', (await page.locator('.lively .live').count()) === 1 && (await page.locator('.composer').count()) === 1 && (await office()));
    check('the work goes on', (await page.evaluate(async () => (await window.desk.state()).works.length)) === 1);
    await shot('course');
    await patch([{ name: 'a.js', state: 'ok' }], 1e6 + 1);
    await page.waitForTimeout(400);
    await page.locator('.missing-part button', { hasText: retry }).click();
    await seen('"try again" brings the course back', () => document.querySelector('.lively .course') && !document.querySelector('.missing-part'));

    // ---- the chat
    await tell('engine:event', { seq: 1e9, at: 1, type: 'taken-back', conversationId: chat, employeeId: null, taskId: null, simulated: true, data: { title: 'without its files' } });
    await seen('a fault in the chat says so', (word) => document.querySelector('.chat .missing')?.textContent.includes(word), say('گفت‌وگو نمایش داده نشد', 'The chat could not be shown'));
    check('the office stays, and the chat keeps its place', (await office()) && (await page.evaluate(() => document.querySelector('.chat').clientWidth)) > 300);
    check('the work goes on behind it', (await page.evaluate(async () => (await window.desk.state()).works.length)) === 1);
    await shot('chat');
    await page.locator('.chat .missing button').click();
    await seen('what is still wrong is said again, and nothing else breaks', () => document.querySelector('.chat .missing') && document.querySelector('.menu'));

    // ---- a window, with the chat still away
    await app.evaluate(({ ipcMain }) => { ipcMain.removeHandler('engine:diff'); globalThis.wrong = true; ipcMain.handle('engine:diff', () => (globalThis.wrong ? [null] : [])); });
    await page.locator('.menu button', { hasText: say('گزارش', 'Reports') }).click();
    await page.waitForSelector('dialog[open]');
    if (!(await page.locator('dialog .missing').count())) await page.locator('dialog[open] .side .line').last().click({ timeout: 3000 }).catch(() => {});
    await seen('a fault in a window says so in a window', (word) => document.querySelector('dialog[open] .missing')?.textContent.includes(word), say('این پنجره نمایش داده نشد', 'This window could not be shown'));
    await shot('window');
    await app.evaluate(() => { globalThis.wrong = false; });
    await page.locator('dialog[open] .missing button').click();
    await seen('"try again" brings the window back', () => document.querySelector('dialog[open]') && !document.querySelector('dialog .missing'));
    await page.keyboard.press('Escape');
    await seen('it closes, and the office can be used', () => !document.querySelector('dialog[open]') && document.querySelector('.menu'));
    await page.locator('.chat [data-do=close]').click();
    await seen('the chat closes', () => !document.querySelector('.chat'));

    // ---- the browser
    await page.locator('.menu .web').click();
    await page.waitForSelector('.browser .address');
    const right = await page.evaluate(() => window.browser.state());
    await tell('browser:event', { type: 'state', state: { ...right, tabs: right.tabs.map((one) => ({ ...one, title: { no: 'text' } })) } });
    await seen('a fault in the browser says so', (word) => document.querySelector('.browser .missing')?.textContent.includes(word), say('مرورگر نمایش داده نشد', 'The browser could not be shown'));
    check('the office stays beside it', await office());
    await shot('browser');
    await tell('browser:event', { type: 'state', state: right });
    await page.locator('.browser .missing button').click();
    await seen('"try again" brings the browser back', () => document.querySelector('.browser .address') && !document.querySelector('.browser .missing'));

    await page.locator('.menu .web').click();

    // ---- what lies over the office
    await app.evaluate(({ ipcMain }) => {
      const real = ipcMain._invokeHandlers.get('engine:state');
      globalThis.poison = '';
      ipcMain.removeHandler('engine:state');
      ipcMain.handle('engine:state', async (...all) => {
        const state = await real(...all);
        if (globalThis.poison === 'waits') return { ...state, approvals: [{ id: 'A1', approver: 'ceo', employeeId: state.teams[state.projects[0].id].employees[1].id, taskId: null, conversationId: null, kind: 'command', what: { no: 'text' }, folder: {}, status: 'pending' }] };
        if (globalThis.poison) return { ...state, teams: Object.fromEntries(Object.entries(state.teams).map(([id, team]) => [id, { ...team, employees: team.employees.map((one) => (one.id === 'pm' ? one : { ...one, title: { no: 'text' } })) }])) };
        return state;
      });
    });
    const poison = async (what) => { await app.evaluate((_, one) => { globalThis.poison = one; }, what); await tell('engine:event', { seq: null, at: 1, type: 'works', conversationId: null, employeeId: null, taskId: null, simulated: true, data: {} }); };
    await poison('waits');
    await seen('a fault in what waits says so', (word) => document.querySelector('.doorway .card')?.textContent.includes(word), say('منتظر شماست', 'What waits for you'));
    check('the menu and the office stay', await office());
    await shot('waits');
    await poison('');
    await page.waitForTimeout(400);
    await page.locator('.doorway .card button', { hasText: retry }).click();
    await seen('"try again" brings the way into the chat back', () => document.querySelector('.doorway .enter'));
    await page.locator('.labels button', { hasText: say('Developer', 'Developer') }).first().dispatchEvent('click');
    await page.waitForSelector('.person');
    await poison('people');
    await seen('a fault in the card says so', (word) => document.querySelector('.person')?.textContent.includes(word), say('این کارت', 'This card'));
    check('the menu and the office stay', await office());
    await shot('card');
    await page.locator('.person button').last().click();
    await page.locator('.menu button').nth(1).click();
    await page.waitForTimeout(600);
    await shot('flow');
    console.log('     ', language, 'with the drawing open:', await page.evaluate(() => [...document.querySelectorAll('.missing, .missing-note')].map((one) => one.textContent).join(' | ')) || 'no fault there');
    await poison('');
    await page.waitForTimeout(400);
    for (const one of await page.locator('.flowview .missing button, .missing-note button').all()) await one.click();
    await seen('the drawing is there again', () => document.querySelector('.flowview') && !document.querySelector('.missing, .missing-note'));

    check('nobody was stopped by any of it', (await page.evaluate(async () => (await window.desk.state()).works.length)) === 1);
    await page.evaluate(() => window.desk.stopAll());
    await untilState(page, (s) => !s.works.length);
  } catch (error) { check('ran to the end', false, error.message.slice(0, 600)); await shot('failed').catch(() => {}); }
  await app.close().catch(() => {});
}
await Promise.all([run('fa'), run('en')]);
console.log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
