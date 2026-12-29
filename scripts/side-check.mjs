// The columns: sides, borders by mouse and keyboard, the page of the browser under every change, small windows, a restart;
// two projects at once through the window; and how long it takes to switch between two long conversations.
// Usage: node scripts/side-check.mjs [fa|en|projects|speed]   (all but the speed without a word; measure that alone)
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { start, untilState } from './shell.mjs';

const only = process.argv[2];
let bad = 0;
const check = (what, fine, seen = '') => { if (!fine) bad++; console.log(fine ? 'ok  ' : 'BAD ', what, fine ? '' : JSON.stringify(seen)); };
const site = createServer((_request, response) => response.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>Page</title><h1>Page</h1>'));
await new Promise((done) => site.listen(0, '127.0.0.1', done));

const tools = ({ app, page }) => ({
  size: async (w, h) => { await app.evaluate(({ BrowserWindow }, [x, y]) => BrowserWindow.getAllWindows()[0].setContentSize(x, y), [w, h]); await page.waitForTimeout(500); },
  press: (what) => page.locator(`.chat > header [data-do=${what}]`).click(),
  /** Left edge and width of each column that is there. */
  where: () => page.evaluate(() => Object.fromEntries([['list', '.side-list'], ['talk', '.chat:not([data-away=true])'], ['office', '.stage:not([data-away=true])'], ['browser', '.browser']].flatMap(([name, at]) => { const one = document.querySelector(at)?.getBoundingClientRect(); return one ? [[name, [Math.round(one.x), Math.round(one.width)]]] : []; }))),
  native: () => app.evaluate(({ BrowserWindow }) => { const [own] = BrowserWindow.getAllWindows(); return own.contentView.children.filter((one) => one.webContents && one.webContents !== own.webContents && one.getVisible()).map((one) => one.getBounds()); }),
  room: () => page.evaluate(() => { const { x, y, width, height } = document.querySelector('.screen').getBoundingClientRect(); return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) }; }),
  drag: async (which, by, steps = 12) => { const box = await page.locator(`.edge[data-which=${which}]`).boundingBox(); const [x, y] = [box.x - 2, 300]; await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + by, y, { steps }); await page.mouse.up(); await page.waitForTimeout(150); },
});
const fits = async (what, { native, room }) => { const [all, place] = [await native(), await room()]; check(`the page lies right: ${what}`, all.length === 1 && Object.keys(place).every((key) => Math.abs(place[key] - all[0][key]) <= 1), { all, place }); };
const order = (one) => Object.entries(one).toSorted((a, b) => a[1][0] - b[1][0]).map(([name]) => name).join(' ');
const reload = async (page) => { await page.evaluate(() => { window.old = true; sessionStorage.clear(); location.reload(); }).catch(() => {}); await page.waitForFunction(() => window.officeDebug && !window.old, null, { timeout: 30000 }); await page.waitForTimeout(500); };
const HIRE = async () => {
  const { desk: engine } = window;
  for (const [name, desk, level] of [['Ada', 'green', 'ask'], ['Ben', 'blue', 'read'], ['Cam', 'pink', 'read']]) {
    const { id: to } = await engine.saveEmployee({ name, title: `Role ${name}`, job: '', provider: 'fake', model: '', effort: null, level, approver: 'ceo', extra: '', look: { color: '#19b3a3', antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false }, desk, role: 'developer' });
    const { routes } = await engine.state();
    await engine.setRoutes([...routes, { from: 'pm', to }]);
  }
};
const project = async ({ app, page, folder }, name) => { const path = join(folder, name); mkdirSync(path, { recursive: true }); writeFileSync(join(path, 'a.txt'), 'a'); await app.evaluate(({ dialog }, picked) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] }); }, path); return page.evaluate(() => window.desk.addProject().then((one) => one.id)); };

async function layout(language) {
  const data = `out/side-check-${language}`;
  const FULL = language === 'fa' ? 'talk list browser' : 'list talk browser';
  let run = await start({ data, size: [1700, 900] });
  const { app } = run;
  let { page } = run, t = tools(run);
  await page.evaluate((said) => window.desk.setSettings({ welcomed: true, language: said }), language);
  const id = await project(run, 'shop');
  await page.evaluate(async (at) => { for (let i = 0; i < 9; i++) { const { id: chat } = await window.desk.newConversation(at, `chat ${i}`); for (let n = 0; n < (i === 8 ? 14 : 1); n++) await window.desk.sendToPm(chat, i === 8 ? 'table' : 'hello'); await new Promise((done) => setTimeout(done, 20)); } }, id);
  await untilState(page, (s) => !s.works.length);
  await reload(page);
  const say = (what) => `${language}: ${what}`;

  await page.click('.menu .web');
  await page.fill('.address', `http://localhost:${site.address().port}/`); await page.press('.address', 'Enter');
  await page.waitForTimeout(900);
  check(say('office and browser'), order(await t.where()) === 'office browser', await t.where());
  await fits(say('chat closed'), t);
  await page.locator('.enter').click();
  await page.waitForTimeout(300);
  check(say('talk, office, browser from left to right'), order(await t.where()) === 'talk office browser', await t.where());
  await fits(say('beside the talk'), t);

  // ---- borders
  const before = await t.where();
  await t.drag('talk', 60);
  check(say('the talk is dragged wider'), Math.abs((await t.where()).talk[1] - before.talk[1] - 60) <= 1 && (await t.where()).browser[1] === before.browser[1], [before, await t.where()]);
  await t.drag('browser', -80);
  const wide = await t.where();
  check(say('the browser is dragged wider'), Math.abs(wide.browser[1] - before.browser[1] - 80) <= 1, [before, wide]);
  await fits(say('after dragging'), t);
  // the page keeps up while the hand moves
  {
    const box = await page.locator('.edge[data-which=browser]').boundingBox();
    await page.mouse.move(box.x - 2, 400); await page.mouse.down();
    let worst = 0;
    for (let i = 1; i <= 20; i++) { await page.mouse.move(box.x - 2 + i * 8, 400); await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))); const [[one], place] = [await t.native(), await t.room()]; worst = Math.max(worst, Math.abs(one.x - place.x)); }
    await page.mouse.up();
    check(say('the page follows the hand within two frames'), worst <= 1, worst);
    await t.drag('browser', -160);
  }
  await page.locator('.edge[data-which=talk]').focus();
  const [talk] = [(await t.where()).talk[1]];
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('Shift+ArrowLeft');
  check(say('the arrow keys move a border'), (await t.where()).talk[1] === talk + 16 - 64, [talk, await t.where()]);
  await page.locator('.edge[data-which=browser]').focus();
  const [wideness] = [(await t.where()).browser[1]];
  await page.keyboard.press('ArrowLeft');
  check(say('the left arrow moves the browser\'s border to the left'), (await t.where()).browser[1] === wideness + 16, [wideness, await t.where()]);
  const edge = await page.locator('.edge[data-which=browser]').boundingBox();
  await page.mouse.dblclick(edge.x - 2, 300);
  check(say('a double click brings the usual width back'), Math.abs((await t.where()).browser[1] - 612) <= 1, await t.where());

  // ---- the large chat
  await t.press('full');
  await page.waitForTimeout(300);
  check(say('the list stands on the side of its button, the browser at the right'), order(await t.where()) === FULL, await t.where());
  await fits(say('beside the large chat'), t);
  const frames = await page.evaluate(async () => { const one = window.officeDebug.frames(); await new Promise((done) => setTimeout(done, 500)); return window.officeDebug.frames() - one; });
  check(say('the office is not drawn unseen'), frames === 0, frames);
  // the talk stays where it is, whatever the browser does
  await page.locator('.composer textarea').fill('half a sentence');
  await page.evaluate(() => { document.querySelector('.timeline').scrollTop = 700; });
  await page.waitForTimeout(200);
  const spot = () => page.evaluate(() => { const box = document.querySelector('.timeline').getBoundingClientRect(); for (const one of document.querySelectorAll('[data-seq]')) { const at = one.firstElementChild?.getBoundingClientRect(); if (at && at.bottom > box.top) return [one.dataset.seq, Math.round(at.top - box.top)]; } });
  const stood = await spot();
  const same = async (what) => { await page.waitForTimeout(250); const now = await spot(); check(say(`scroll and draft stay: ${what}`), now[0] === stood[0] && Math.abs(now[1] - stood[1]) <= 2 && (await page.locator('.composer textarea').inputValue()) === 'half a sentence', [stood, now]); };
  await page.click('.browser .home'); await same('browser closed');
  await t.press('web'); await same('browser opened');
  await t.drag('browser', 90); await same('browser narrower');
  await t.drag('list', language === 'fa' ? -70 : 70); await same('list wider');
  check(say('the list is wider'), Math.abs((await t.where()).list[1] - 334) <= 1, await t.where());
  await page.locator('.chats [aria-current=true]').waitFor();
  // ---- the list
  check(say('six and the rest behind a button'), (await page.locator('.chats li').count()) === 6 && (await page.locator('.chats .rest').first().innerText()).match(/3|۳/) !== null, await page.locator('.chats li').count());
  await page.locator('.chats .open').nth(3).click();
  await page.waitForTimeout(150);
  check(say('a click opens the chat and the cursor is in the box'), await page.evaluate(() => document.activeElement?.matches('.composer textarea') && document.activeElement.value === ''));
  await page.locator('.chats .open').first().click(); await same('another chat and back');
  // ---- the browser fills the window
  const filled = page.locator('.browser [data-do=whole]');
  for (const from of ['full', 'beside', 'closed']) {
    if (from === 'beside') await t.press('full');
    if (from === 'closed') await t.press('close');
    await page.waitForTimeout(300);
    const [columnsBefore, lines] = [await t.where(), from === 'closed' ? null : await spot()];
    await filled.click(); await page.waitForTimeout(300);
    check(say(`the browser fills the window: ${from}`), order(await t.where()) === 'browser' && (await t.where()).browser[1] === 1700, await t.where());
    await fits(say(`filling the window, ${from}`), t);
    if (from === 'full') {
      // Escape in the page is the page's, and in its frame it does nothing either
      await app.evaluate(({ BrowserWindow }) => { const own = BrowserWindow.getAllWindows()[0]; const { webContents } = own.contentView.children.find((one) => one.webContents && one.webContents !== own.webContents && one.getVisible()); webContents.focus(); webContents.executeJavaScript("addEventListener('keydown', (event) => { document.title = event.key; }); 0"); });
      await page.waitForTimeout(150);
      await app.evaluate(({ BrowserWindow }) => { const own = BrowserWindow.getAllWindows()[0]; const { webContents } = own.contentView.children.find((one) => one.webContents && one.webContents !== own.webContents && one.getVisible()); for (const type of ['keyDown', 'keyUp']) webContents.sendInputEvent({ type, keyCode: 'Escape' }); });
      await page.waitForTimeout(400);
      check(say('Escape reaches the page'), (await page.evaluate(() => window.browser.state())).tabs.some((one) => one.title === 'Escape'), (await page.evaluate(() => window.browser.state())).tabs);
      await filled.focus(); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
      check(say('and leaves the window filled'), order(await t.where()) === 'browser');
      // something new in the open chat is not read while nobody sees it, and a question comes to the front
      const chat = await page.evaluate(async () => { const { conversations } = await window.desk.state(); return conversations.find((one) => one.title === 'chat 7').id; });
      await page.evaluate((to) => window.desk.sendToPm(to, 'ask'), chat);
      await untilState(page, (s) => s.questions.length > 0);
      await page.waitForTimeout(400);
      check(say('what waits is to be seen while the browser fills the window'), await page.locator('.browser .doorway .card').isVisible());
      await fits(say('with a card below it'), t);
      const [asked] = (await page.evaluate(() => window.desk.state())).questions;
      await page.evaluate((one) => window.desk.answerQuestion(one, 'a'), asked.id);
      await untilState(page, (s) => !s.questions.length && !s.works.length);
      await page.waitForTimeout(300);
    }
    await filled.click(); await page.waitForTimeout(300);
    check(say(`the same columns come back: ${from}`), JSON.stringify(await t.where()) === JSON.stringify(columnsBefore), [columnsBefore, await t.where()]);
    if (lines) check(say(`at the same line: ${from}`), JSON.stringify(await spot()) === JSON.stringify(lines) && (await page.locator('.composer textarea').inputValue()) === 'half a sentence', [lines, await spot()]);
  }
  await filled.click(); await page.locator('.browser [data-do=chat]').click(); await page.waitForTimeout(300);
  check(say('one click to the chat, with the cursor in the box'), order(await t.where()) === 'talk office browser' && await page.evaluate(() => document.activeElement?.matches('.composer textarea')), await t.where());
  await t.press('full'); await page.waitForTimeout(300);
  // ---- more of the list
  await page.locator('.chats .rest').first().click();
  await page.locator('.chats .open').nth(8).click();
  await page.locator('.chats .rest').first().click();
  check(say('the open chat stays in the short list'), (await page.locator('.chats li').count()) === 7 && await page.locator('.chats [aria-current=true]').isVisible());
  await page.locator('.chats .fold').click();
  check(say('a folded project shows only the open chat'), (await page.locator('.chats li').count()) === 1);
  await page.locator('.chats .open').click({ button: 'right' });
  await page.locator('.little [data-do=rename]').click();
  await page.keyboard.type('Renamed'); await page.keyboard.press('Enter');
  await untilState(page, (s) => s.conversations.some((one) => one.title === 'Renamed'));
  check(say('rename from the menu on right click'), true);
  await page.locator('.chats li').hover();
  await page.locator('.chats li > .quiet').click();
  check(say('the menu opens from its button'), await page.locator('.little').isVisible());
  await page.keyboard.press('Escape');
  check(say('Escape closes only the menu'), (await page.locator('.little').count()) === 0 && (await page.locator('.side-list').count()) === 1);
  await page.locator('.chats section > header').hover();
  await page.locator('.chats section > header > .quiet').first().click();
  await page.locator('.little button.remove').click();
  check(say('taking a project out asks first'), (await page.locator('.little button').count()) === 2 && (await page.evaluate(() => window.desk.state())).projects.length === 1);
  await page.keyboard.press('Escape');
  await t.press('list');
  check(say('the list folds away'), order(await t.where()) === 'talk browser', await t.where());
  await fits(say('without the list'), t);

  // ---- a restart keeps all of it
  const kept = await t.where();
  await run.app.close();
  run = await start({ data, fresh: false, size: [1700, 900] }); ({ page } = run); t = tools(run);
  await page.waitForTimeout(800);
  check(say('the browser is open again after a restart'), (await page.locator('.browser').count()) === 1);
  await page.locator('.enter').click(); await t.press('full');
  await page.waitForTimeout(500);
  check(say('widths and the folded list are as they were'), JSON.stringify(await t.where()) === JSON.stringify(kept), [kept, await t.where()]);
  check(say('the folded project too'), await t.press('list').then(async () => (await page.locator('.fold').getAttribute('aria-expanded')) === 'false'));
  await page.locator('.fold').click();

  // ---- a restart while the browser fills the window
  for (const from of ['full', 'beside', 'closed']) {
    if (from === 'beside') await t.press('full');
    if (from === 'closed') await t.press('close');
    await page.waitForTimeout(300);
    const behind = await t.where();
    await page.locator('.browser [data-do=whole]').click(); await page.waitForTimeout(300);
    await run.app.close();
    run = await start({ data, fresh: false, size: [1700, 900] }); ({ page } = run); t = tools(run);
    await page.waitForTimeout(800);
    check(say(`filled again after a restart: ${from}`), order(await t.where()) === 'browser' && await page.locator('.browser [data-do=chat]').isVisible(), await t.where());
    await fits(say(`filled after a restart, ${from}`), t);
    await page.locator('.browser [data-do=whole]').click(); await page.waitForTimeout(300);
    check(say(`the columns from before the restart: ${from}`), JSON.stringify(await t.where()) === JSON.stringify(behind), [behind, await t.where()]);
  }
  await page.locator('.enter').click(); await t.press('full'); await page.waitForTimeout(300);

  // ---- small windows
  await t.size(1000, 640);
  check(say('first the list gives way'), order(await t.where()) === FULL || order(await t.where()) === 'talk browser', await t.where());
  await t.size(940, 600);
  check(say('no room for the list'), order(await t.where()) === 'talk browser', await t.where());
  await t.press('list');
  const lies = await page.evaluate(() => { const list = document.querySelector('.chat .chats').getBoundingClientRect(), talk = document.querySelector('.chat').getBoundingClientRect(); return document.documentElement.dir === 'rtl' ? list.right === talk.right && list.left >= talk.left : list.left === talk.left && list.right <= talk.right; });
  check(say('it lies over the talk instead'), lies);
  await fits(say('under the list'), t);
  await page.keyboard.press('Escape');
  check(say('Escape closes it'), (await page.locator('.chats').count()) === 0 && (await page.locator('.chat').count()) === 1);
  await t.press('list'); await page.locator('.chat .chats .open').nth(1).click();
  check(say('a pick closes it'), (await page.locator('.chats').count()) === 0);
  await t.size(880, 520);
  await t.press('full');
  await page.waitForTimeout(300);
  check(say('then the browser covers the office'), order(await t.where()) === 'talk browser' && await page.locator('.browser .home').isVisible(), await t.where());
  await fits(say('880 x 520'), t);
  const cut = await page.evaluate(() => [...document.querySelectorAll('.chat > header button, .browser .bar button, .browser .tabs button, .composer button')].filter((one) => { const at = one.getBoundingClientRect(); return at.width && (at.left < -0.5 || at.right > innerWidth + 0.5 || at.bottom > innerHeight + 0.5); }).map((one) => one.title || one.textContent));
  check(say('nothing is cut at 880 x 520'), !cut.length && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), cut);
  // a menu that reaches over the page
  await t.press('list');
  await page.locator('.chats .open').first().click({ button: 'right', position: { x: language === 'fa' ? 5 : 300, y: 10 } });
  await page.mouse.move(5, 5);
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await fits(say('back after a menu'), t);
  // the last step only comes in a window narrower than the smallest one
  await run.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setMinimumSize(400, 400));
  await t.size(720, 520);
  check(say('last it covers the talk'), order(await t.where()) === 'browser', await t.where());
  await page.click('.browser .home');
  await page.waitForTimeout(300);
  check(say('with a way back'), order(await t.where()).startsWith('talk'), await t.where());
  check(say('no errors in the window'), !run.problems.length, run.problems);
  await run.app.close();
}

/** The same PM and the same three people in two projects at the same time, seen through the window. */
async function projects() {
  const run = await start({ data: 'out/side-check-two', size: [1700, 900] });
  const { page } = run, t = tools(run);
  await page.evaluate(() => window.desk.setSettings({ welcomed: true, language: 'en', maxAgents: 6 }));
  await page.evaluate(HIRE);
  const [shop, garden] = [await project(run, 'shop'), await project(run, 'garden')];
  await reload(page);
  await page.locator('.enter').click(); await t.press('full');
  const say = async (words) => { await page.locator('.composer textarea').fill(words); await page.keyboard.press('Enter'); };
  const plus = async (name) => { await page.locator('.chats section', { hasText: name }).locator('header').hover(); await page.locator('.chats section', { hasText: name }).locator('header > .quiet').last().click(); };
  await plus('garden');
  check('a new chat says its project', (await page.locator('.empty').innerText()).includes('garden'));
  await say('three notes about seeds');
  await untilState(page, (s) => s.conversations.length === 1 && s.conversations[0].projectId === s.projects[1].id);
  await plus('shop');
  await say('three notes about tea');
  await untilState(page, (s) => s.approvals.length === 6);
  const chats = Object.fromEntries((await page.evaluate(() => window.desk.state())).conversations.map((one) => [one.projectId === shop ? 'shop' : 'garden', one.id]));
  check('six pieces of work at once by three people', (await page.evaluate(() => window.desk.state())).works.filter((one) => one.employeeId !== 'pm').length === 6);
  await page.waitForTimeout(300);
  check('both chats say that they wait', (await page.locator('.chats li [data-state=waits]').count()) === 2);
  const strip = page.locator('.elsewhere-waits');
  check('the other project is named', (await strip.innerText()).includes('garden'), await strip.innerText());
  await page.locator('.composer textarea').fill('a word for the shop');
  check('only its own requests stand in the chat', (await page.locator('.card.ask').count()) === 3 && !(await page.locator('.timeline').innerText()).includes('\\garden'));
  await strip.click();
  await page.waitForTimeout(250);
  check('one click leads there', (await page.locator('.chat h2').innerText()).includes('seeds') && (await page.locator('.card.ask').count()) === 3 && !(await page.locator('.timeline').innerText()).includes('\\shop'));
  // back and forth while they work
  for (let i = 0; i < 6; i++) { await page.locator('.chats li .open').nth(i % 2).click(); await page.waitForTimeout(60); }
  await page.locator('.chats li', { hasText: 'tea' }).locator('.open').click();
  check('its draft is still there', (await page.locator('.composer textarea').inputValue()) === 'a word for the shop');
  await page.locator('.card.ask .main').first().waitFor();
  // one is stopped, the other goes on
  await page.locator('.lives > .text').click();
  await untilState(page, (s) => s.approvals.length === 3 && s.works.every((one) => one.conversationId !== s.conversations.find((chat) => chat.title.includes('tea')).id));
  check('stopping one does not touch the other', true);
  await page.locator('.chats li', { hasText: 'seeds' }).locator('.open').click();
  for (let i = 0; i < 3; i++) { await page.locator('.card.ask .main').first().click(); await page.waitForTimeout(250); }
  await untilState(page, (s) => !s.works.length);
  const tasks = await page.evaluate(() => window.desk.tasks());
  check('the other one finishes', tasks.filter((one) => one.conversationId === chats.garden).every((one) => one.status === 'accepted') && tasks.filter((one) => one.conversationId === chats.shop).every((one) => one.status === 'stopped'), tasks.map((one) => one.status));
  // and the stopped project begins again beside the finished one
  await page.locator('.chats li', { hasText: 'tea' }).locator('.open').click();
  // what was stopped is told with the next word
  await say('hello');
  await page.waitForTimeout(300);
  await untilState(page, (s) => !s.works.length);
  await say('three notes about cups');
  await untilState(page, (s) => s.approvals.length === 3);
  for (let i = 0; i < 3; i++) { await page.locator('.card.ask .main').first().click(); await page.waitForTimeout(250); }
  await untilState(page, (s) => !s.works.length);
  for (const [name, own, foreign] of [['shop', /tea|cups/, /seeds/], ['garden', /seeds/, /tea|cups/]]) {
    const all = JSON.stringify(await page.evaluate((id) => window.desk.events({ conversationId: id, limit: 5000 }), chats[name]));
    check(`${name}: everything is in its own chat`, own.test(all) && !foreign.test(all) && !all.includes(name === 'shop' ? 'garden' : 'shop'));
  }
  void garden;
  check('no errors in the window', !run.problems.length, run.problems);
  await run.app.close();
}

/** From the click to the picture with the words, between two conversations of 300 messages. */
async function speed() {
  const run = await start({ data: 'out/side-check-speed', size: [1700, 900] });
  const { page } = run, t = tools(run);
  await page.evaluate(() => window.desk.setSettings({ welcomed: true, language: 'en', maxAgents: 6 }));
  const id = await project(run, 'shop');
  await page.evaluate(async (at) => {
    for (const name of ['one', 'two']) { const { id: chat } = await window.desk.newConversation(at, name); for (let i = 0; i < 150; i++) { await window.desk.sendToPm(chat, i % 3 ? 'table' : 'links'); for (;;) { await new Promise((done) => setTimeout(done, 15)); if (!(await window.desk.state()).works.length) break; } } }
  }, id);
  await reload(page);
  await page.locator('.enter').click(); await t.press('full');
  await page.waitForTimeout(3000);
  const counts = await page.evaluate(async () => { const all = []; for (const one of (await window.desk.state()).conversations) all.push((await window.desk.events({ conversationId: one.id, types: ['message'], limit: 5000 })).length); return all; });
  const measure = () => page.evaluate(async () => {
    const times = [], longest = [];
    let long = 0;
    new PerformanceObserver((list) => { for (const one of list.getEntries()) long = Math.max(long, one.duration); }).observe({ entryTypes: ['longtask'] });
    for (let i = 0; i < 20; i++) {
      const next = document.querySelector('.chats li .open:not([aria-current=true])');
      long = 0;
      const from = performance.now();
      next.click();
      // the frame after the last words of the other chat stand at the bottom
      for (;;) { await new Promise((done) => requestAnimationFrame(done)); const box = document.querySelector('.timeline'); if (document.querySelectorAll('[data-seq]').length > 10 && box.scrollHeight - box.scrollTop - box.clientHeight < 2) break; }
      await new Promise((done) => { const { port1, port2 } = new MessageChannel(); port1.onmessage = done; port2.postMessage(0); });
      times.push(performance.now() - from);
      await new Promise((done) => setTimeout(done, 1500));
      longest.push(long);
    }
    const sorted = times.toSorted((a, b) => a - b);
    return { median: Math.round(sorted[10]), worst: Math.round(sorted.at(-1)), longestTask: Math.round(Math.max(...longest)), drawn: document.querySelectorAll('[data-seq]').length };
  });
  const found = await measure();
  console.log('messages', counts.join(' and '), '· switch', JSON.stringify(found));
  check('the words stand within 100 ms', found.worst < 100, found);
  check('all of it is there in the end', found.drawn >= 300, found.drawn);
  await run.app.close();
}

const parts = only === 'speed' ? [speed()] : only === 'projects' ? [projects()] : only ? [layout(only)] : [layout('fa'), layout('en'), projects()];
for (const one of await Promise.allSettled(parts)) if (one.status === 'rejected') { check('ran to the end', false, String(one.reason).slice(0, 900)); }
site.close();
console.log(bad ? `${bad} faults` : 'all well');
process.exit(bad ? 1 : 0);
