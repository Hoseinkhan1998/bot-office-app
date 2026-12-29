// The chats at hand, in the real window with the simulated team: the button and Ctrl+B, families, pins, marks, the archive and back,
// deleting in every case, saving as a file, the keyboard. After a deletion the data folder is searched for the words of that chat.
// Usage: node scripts/chats-check.mjs [fa|en|both] [folder for pictures]
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { start, untilState } from './shell.mjs';

const [which = 'both', out, names] = process.argv.slice(2);
const WORD = 'PINEAPPLE';
let bad = 0;

/** The files under a folder that hold a word, in either way Windows and the browser write it. */
function holding(folder, word) {
  const forms = [Buffer.from(word, 'utf8'), Buffer.from(word, 'utf16le')], found = [];
  for (const one of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (!one.isFile() || one.name === 'LOCK') continue;
    const path = join(one.parentPath, one.name);
    let bytes; try { bytes = readFileSync(path); } catch { found.push(`not readable: ${path}`); continue; }
    if (forms.some((form) => bytes.includes(form)) || path.includes(word)) found.push(path);
  }
  return found;
}

async function run(lang) {
  const fa = lang === 'fa';
  const check = (name, good, more = '') => { console.log(good ? 'ok  ' : 'BAD ', lang, name, good ? '' : JSON.stringify(more)); if (!good) bad++; };
  const setup = { data: `out/chats-check-${lang}`, size: [1280, 800], theme: fa ? 'light' : 'dark' };
  let { app, page, problems, folder, work } = await start(setup);
  page.setDefaultTimeout(10_000);
  const soon = async (name, test, arg) => check(name, await page.waitForFunction(test, arg, { timeout: 12_000 }).then(() => true, () => false), await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 200)));
  const shot = async (name, size) => {
    if (!out) return;
    mkdirSync(out, { recursive: true });
    if (size) { await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), size); await page.waitForTimeout(700); }
    await page.waitForTimeout(350);
    await page.screenshot({ path: join(out, `${name}-${lang}.png`) });
  };
  const state = () => page.evaluate(() => window.desk.state());
  const chatOf = async (title) => (await state()).conversations.find((one) => one.title === title);
  const quiet = () => untilState(page, (now) => !now.works.length && !now.queue.length, 60_000);
  const row = (id) => page.locator(`.chats [data-chat="${id}"]`);
  const menu = async (id, what) => { await row(id).click({ button: 'right' }); await page.locator(`.little [data-do=${what}]`).click(); };
  const titles = () => page.locator('.chats section .open > span').allTextContents();
  const open = () => page.evaluate(() => document.querySelector('.chat .titled span')?.textContent ?? null);
  const list = () => page.locator('.chats').count();
  const make = (title, words, project) => page.evaluate(async ([title, words, project]) => {
    const { desk } = window; const at = project ?? (await desk.state()).projects[0].id;
    const { id } = await desk.newConversation(at, title); if (words) await desk.sendToPm(id, words); return id;
  }, [title, words, project]);
  const ready = async () => { await page.waitForFunction(() => window.officeDebug); if (!(await page.locator('.composer').count())) await page.locator('.enter').click(); await page.waitForSelector('.composer'); await page.waitForTimeout(1500); };
  try {
    // copies for two at once need a repository
    execFileSync('git', ['init', '-q'], { cwd: work });
    const [shop, garden] = await page.evaluate(async (language) => {
      const { desk } = window;
      await desk.setSettings({ welcomed: true, language });
      const project = await desk.addProject();
      const look = { color: '#19b3a3', antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false };
      const people = [];
      for (const name of ['Sara', 'Omid']) people.push(await desk.saveEmployee({ name, title: name, job: '', provider: 'fake', model: 'fake', effort: null, level: 'trusted', approver: 'ceo', extra: '', role: 'developer', desk: null, look }));
      await desk.setRoutes(people.map((one) => ({ from: 'pm', to: one.id })));
      return [project.id, null];
    }, lang).then(async ([one]) => {
      const other = join(folder, 'garden'); mkdirSync(other, { recursive: true });
      await app.evaluate(({ dialog }, path) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }); }, resolve(other));
      return [one, await page.evaluate(async () => { const { asks, id } = await window.engine.addProject(); return id ?? (await window.engine.settleProject(asks.folder, { from: null, alone: true, free: false })).id; })];
    });
    const tea = await make('tea', 'hello', shop);
    const order = await make('order page', 'write a note', shop);
    const plain = await make('README', 'hello', shop);
    const beet = await make('beet', 'hello', garden);
    await quiet();
    await page.reload();
    await ready();

    // ---- the button, the sign and Ctrl+B
    if (await list()) { await page.keyboard.press('Control+b'); await page.waitForTimeout(300); }
    await page.locator('.chat [data-do=list]').waitFor();
    check('the button has a word', (await page.locator('.chat [data-do=list]').innerText()).includes(fa ? 'گفت‌وگوها' : 'Chats'));
    const box = await page.locator('.chat [data-do=list]').boundingBox();
    check('and is large enough', box.height >= 28 && box.width >= 60, box);
    await soon('it says that something new came', () => document.querySelector('.chat [data-do=list] .news [data-state=new]') !== null);
    await shot('1-head-beside');
    await page.locator('.chat [data-do=list]').click();
    await soon('a click opens the list', () => document.querySelector('.chats') !== null && document.querySelector('.chat [data-do=list]').getAttribute('aria-expanded') === 'true');
    await shot('2-list-beside');
    await page.keyboard.press('Control+b');
    await soon('Ctrl+B closes it', () => document.querySelector('.chats') === null);
    await page.locator('.composer textarea').focus();
    await page.keyboard.press('Control+b');
    await soon('and opens it, also from the box', () => document.querySelector('.chats') !== null);
    await page.keyboard.press('Control+b');
    await page.keyboard.press('Escape');
    if (await page.locator('.composer').count()) await page.locator('.chat [data-do=close], .chat header [aria-label="Close"], .chat header [aria-label="بستن"]').last().click();
    await page.waitForTimeout(400);
    await page.keyboard.press('Control+b');
    await soon('from the office too', () => document.querySelector('.chats') !== null && document.querySelector('.chat') !== null);
    await page.locator('.chat [data-do=full]').click();
    await page.waitForTimeout(500);
    if (!(await list())) await page.keyboard.press('Control+b');
    await page.waitForSelector('.chats');
    await shot('3-list-large');
    // the list opens under its button, on the same side, and its border goes with the hand
    const sides = () => page.evaluate(() => { const [button, list, chat] = ['.chat [data-do=list]', '.chats', '.chat'].map((one) => document.querySelector(one).getBoundingClientRect()); return { under: list.left <= button.left && list.right >= button.right && list.top >= button.bottom, width: Math.round(list.width), chat: [chat.left, chat.right], list: [list.left, list.right] }; });
    const column = await sides();
    check('the list stands under its button', column.under && (fa ? column.list[0] >= column.chat[1] - 1 : column.list[1] <= column.chat[0] + 1), column);
    const border = await page.locator('.edge[data-which=list]').boundingBox();
    const [x, by] = [border.x + (fa ? 2 : -2), fa ? -50 : 50];
    await page.mouse.move(x, 300); await page.mouse.down(); await page.mouse.move(x + by, 300, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(200);
    check('its border follows the hand', Math.abs((await sides()).width - column.width - 50) <= 1, [column, await sides()]);
    await page.locator('.edge[data-which=list]').focus();
    await page.keyboard.press(fa ? 'ArrowRight' : 'ArrowLeft');
    check('and the arrow keys', Math.abs((await sides()).width - column.width - 34) <= 1, await sides());
    await page.keyboard.press('Home');
    check('and goes back to its usual width', (await sides()).width === column.width, await sides());
    // no room for a column: it lies over the talk, still under the button
    const resize = async (w, h) => { await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), [w, h]); await page.waitForTimeout(700); };
    await page.locator('.chat [data-do=web]').click();
    await resize(960, 720);
    if (!(await list())) await page.locator('.chat [data-do=list]').click();
    await page.waitForSelector('.chats');
    const lying = await sides();
    check('the list that lies over is under it too', (await page.locator('.chats').getAttribute('data-over')) === 'true' && lying.under, lying);
    await shot('3b-list-over');
    await page.keyboard.press('Escape');
    await resize(1280, 800);
    await page.locator('.chat [data-do=web]').click();
    await page.waitForSelector('.chats');

    // ---- families
    await menu(order, 'fork');
    await untilState(page, (now) => now.conversations.some((one) => one.title === 'order page (2)'));
    const second = (await chatOf('order page (2)')).id;
    await menu(second, 'fork');
    await untilState(page, (now) => now.conversations.some((one) => one.title === 'order page (3)'));
    const third = (await chatOf('order page (3)')).id;
    await soon('forks lie under their chat', (ids) => JSON.stringify([...document.querySelectorAll('.chats li')].filter((one) => ids.includes(one.querySelector('.open').dataset.chat)).map((one) => one.dataset.depth)) === '["0","1","2"]', [order, second, third]);
    await shot('4-family');
    await row(tea).click();
    await row(order).focus();
    await page.keyboard.press(fa ? 'ArrowRight' : 'ArrowLeft');
    await soon('the keyboard folds them', (id) => document.querySelector(`.chats [data-chat="${id}"]`) === null, second);
    await page.keyboard.press(fa ? 'ArrowLeft' : 'ArrowRight');
    await soon('and shows them again', (id) => document.querySelector(`.chats [data-chat="${id}"]`) !== null, second);
    await menu(second, 'out');
    await soon('one is taken out', (id) => document.querySelector(`.chats [data-chat="${id}"]`)?.closest('li').dataset.depth === '0', second);
    check('its own fork came along', (await state()).conversations.find((one) => one.id === third).under === second);
    await menu(second, 'out');
    await soon('and put back', (id) => document.querySelector(`.chats [data-chat="${id}"]`)?.closest('li').dataset.depth === '1', second);

    // ---- pins and marks
    await menu(plain, 'pin');
    await soon('a pinned chat is the first', (id) => document.querySelector('.chats section .open')?.dataset.chat === id || [...document.querySelectorAll('.chats section')].some((one) => one.querySelector('.open')?.dataset.chat === id), plain);
    await row(plain).click(); await row(tea).click(); await page.waitForTimeout(400);
    await menu(plain, 'unread');
    await soon('a chat is marked unread', (id) => document.querySelector(`.chats [data-chat="${id}"] [data-state=new]`) !== null, plain);
    await row(plain).click();
    await soon('and opening it takes the mark away', (id) => document.querySelector(`.chats [data-chat="${id}"] [data-state=new]`) === null, plain);
    await row(tea).click();
    await row(order).click({ button: 'right' });
    await shot('5-menu-chat');
    const parts = await page.locator('.little button').evaluateAll((all) => all.map((one) => [one.dataset.do, one.getBoundingClientRect().height]));
    check('the menu stands in its order', parts.map(([what]) => what).join() === 'pin,unread,rename,fork,save,archive,delete', parts);
    check('and is easy to hit', parts.every(([, height]) => height >= 28), parts);
    await page.keyboard.press('Escape');
    await page.locator('.chats section > header').first().click({ button: 'right' });
    await shot('6-menu-project');
    await page.keyboard.press('Escape');

    await page.locator('.chat [data-do=full]').click(); await page.waitForTimeout(400);
    check('beside the office the head has no notes', (await page.locator('.chat > header [data-do=notes]').count()) === 0);
    await page.locator('.chat .titled').click();
    await shot('6b-menu-name');
    await page.locator('.little [data-do=notes]').click();
    await soon('they are in the menu of the name', () => document.querySelector('dialog .notes') !== null);
    await page.keyboard.press('Escape');
    await page.locator('.chat [data-do=full]').click(); await page.waitForSelector('.chats');

    // ---- the archive, and back at once
    await menu(order, 'archive');
    await soon('the archive offers the way back', () => document.querySelector('.archived button') !== null);
    check('its forks went along', (await state()).conversations.filter((one) => [order, second, third].includes(one.id)).every((one) => one.archived));
    await page.locator('.archived button').click();
    await untilState(page, (now) => now.conversations.filter((one) => one.title.startsWith('order')).every((one) => !one.archived));
    check('one click brings all of them back', true);

    // ---- save as a file, only where the CEO chose
    const file = resolve(folder, '..', `chats-check-saved-${lang}.md`);
    rmSync(file, { force: true });
    await app.evaluate(({ dialog }) => { dialog.showSaveDialog = async (_w, options) => { globalThis.asked = options.defaultPath; return { canceled: true, filePath: '' }; }; });
    await menu(order, 'save');
    await page.waitForTimeout(500);
    check('a name is offered, and a no writes nothing', (await app.evaluate(() => globalThis.asked)) === 'order page.md' && !existsSync(file));
    await app.evaluate(({ dialog }, path) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: path }); }, file);
    await menu(order, 'save');
    for (let i = 0; i < 30 && !existsSync(file); i++) await page.waitForTimeout(100);
    const saved = existsSync(file) ? readFileSync(file, 'utf8') : '';
    check('the file has the talk and the result of the task', /^# order page/.test(saved) && saved.includes('write a note') && saved.includes('note.md') && /Simulated|نمایشی/.test(saved), saved.slice(0, 500));
    rmSync(file, { force: true });
    await app.evaluate(({ shell }) => { shell.openPath = async (path) => { globalThis.shown = path; return ''; }; });
    await page.locator('.chats section > header').first().click({ button: 'right' });
    await page.locator('.little [data-do=folder]').click();
    await page.waitForTimeout(300);
    check('the folder of the project is shown', [resolve(folder, 'shop'), resolve(folder, 'garden')].includes(await app.evaluate(() => globalThis.shown)));

    // ---- deleting: a no, then a chat with everything in it
    const secret = await make(`${WORD} title`, `hello ${WORD}`, shop);
    await quiet();
    await page.evaluate(async ([id, word]) => { const { desk } = window; const to = (await desk.state()).employees.find((one) => one.id !== 'pm').id; await desk.send(id, to, `hello ${word}`, [{ name: `${word}.txt`, mime: 'text/plain', data: `${word} inside` }]); }, [secret, WORD]);
    await quiet();
    await page.reload(); await ready();
    if (!(await list())) await page.keyboard.press('Control+b');
    await row(secret).click();
    await page.locator('.composer textarea').fill(`a draft of ${WORD}`);
    await page.waitForTimeout(600);
    await row(secret).focus();
    await page.keyboard.press('Delete');
    await soon('the key asks first, with Cancel in front', () => document.activeElement?.dataset.do === 'cancel' && document.querySelector('.deleting .named') !== null);
    await shot('7-delete');
    await page.keyboard.press('Enter');
    await soon('Enter alone deletes nothing', () => document.querySelector('dialog[open]') === null);
    check('it is still there', (await chatOf(`${WORD} title`)) !== undefined);
    await row(tea).click(); await row(secret).click();
    check('and its draft too', (await page.locator('.composer textarea').inputValue()).includes(WORD));
    check('the search finds the words while they are there', holding(folder, WORD).length > 0);
    await row(secret).focus();
    await page.keyboard.press('Delete');
    await page.waitForFunction(() => document.querySelector('dialog [data-do=delete]:enabled'));
    await page.locator('dialog [data-do=delete]').dblclick();
    await soon('two quick clicks delete it once', (id) => document.querySelector(`.chats [data-chat="${id}"]`) === null && document.querySelector('dialog[open]') === null, secret);
    await page.waitForTimeout(500);
    const next = await open();
    check('another chat of the same project is open', next !== null && (await chatOf(next))?.projectId === shop, next);
    check('without the draft', (await page.locator('.composer textarea').inputValue()) === '');
    check('no word of it is in the page', !(await page.evaluate(() => document.documentElement.outerHTML)).includes(WORD));
    check('nor in the reports', !JSON.stringify(await page.evaluate(() => window.desk.tasks())).includes(WORD));
    const left = holding(folder, WORD);
    check('and nowhere in the data folder', left.length === 0, left);

    // ---- a source goes, its forks stay
    const shown = () => page.evaluate(() => [...document.querySelectorAll('.flow article, .flow .step')].map((one) => one.textContent).join('\n'));
    await row(third).click(); await page.waitForTimeout(700);
    const before = await shown();
    await menu(order, 'delete');
    await page.waitForSelector('.deleting input[type=checkbox]');
    check('forks are left alone unless ticked', !(await page.locator('.deleting input').isChecked()));
    await shot('8-delete-with-forks');
    await page.locator('dialog [data-do=delete]').click();
    await soon('the source is gone and the fork moves up', ([id, up]) => document.querySelector(`.chats [data-chat="${id}"]`) === null && document.querySelector(`.chats [data-chat="${up}"]`)?.closest('li').dataset.depth === '0', [order, second]);
    await row(tea).click(); await row(third).click(); await page.waitForTimeout(700);
    const after = await shown();
    check('the fork shows what it showed', before.length > 20 && after === before, { before, after });
    await row(second).click();
    await soon('its line says that the source was deleted', (word) => (document.querySelector('.forked')?.textContent ?? '').includes(word), fa ? 'حذف شده' : 'was deleted');
    await page.evaluate((id) => window.desk.sendToPm(id, 'hello again'), second);
    await quiet();
    await soon('and one can go on there', () => document.querySelectorAll('.flow article.me').length >= 2);
    await menu(second, 'delete');
    await page.locator('.deleting input').check();
    await page.locator('dialog [data-do=delete]').click();
    await soon('with the tick they go together', (ids) => ids.every((id) => document.querySelector(`.chats [data-chat="${id}"]`) === null), [second, third]);

    // ---- somebody at work, and work that is not joined
    const slow = await make('long work', 'slow note', shop);
    await untilState(page, (now) => now.works.length > 0 && now.tasks.some((one) => one.conversationId === now.conversations.find((chat) => chat.title === 'long work').id && one.status === 'running'));
    await page.waitForSelector(`.chats [data-chat="${slow}"]`);
    await menu(slow, 'delete');
    await soon('it says that somebody works there', (word) => (document.querySelector('.deleting')?.textContent ?? '').includes(word), fa ? 'متوقف' : 'stopped first');
    await page.locator('dialog [data-do=delete]').click();
    await soon('the work ends and the chat goes', (id) => document.querySelector(`.chats [data-chat="${id}"]`) === null, slow);
    const still = await state();
    check('nobody works any more', still.works.length === 0 && still.queue.length === 0, still.works);
    await page.evaluate(async (home) => { const { engine } = window; const team = (await engine.state()).teams[home].employees.filter((one) => one.id !== 'pm'); await engine.setRoutes(home, team.map((one) => ({ from: 'pm', to: one.id, together: true }))); }, shop);
    const apart = await make('two at once', 'write notes beside each other', shop);
    await untilState(page, (now) => now.tasks.some((one) => one.conversationId === now.conversations.find((chat) => chat.title === 'two at once').id && one.apart?.state === 'separate'));
    await page.waitForSelector(`.chats [data-chat="${apart}"]`);
    await menu(apart, 'delete');
    await soon('work that is not joined holds it', () => document.querySelector('.deleting .trouble') !== null && document.querySelector('dialog [data-do=delete]').disabled);
    await shot('9-not-joined');
    const refused = await page.evaluate((id) => window.desk.deleteConversations([id], false).then(() => 'done', (error) => error.message), apart);
    check('the engine refuses too', refused !== 'done' && (await chatOf('two at once')) !== undefined, refused);
    check('when it is joined the dialog lets go by itself', await page.waitForFunction(() => document.querySelector('dialog [data-do=delete]:enabled'), null, { timeout: 40_000 }).then(() => true, () => false));
    await page.locator('dialog [data-do=cancel]').click();
    await quiet();

    // ---- all archived ones, and only those
    for (const id of [apart, beet]) await page.evaluate((id) => window.desk.changeConversation(id, { archived: true }), id);
    await page.reload(); await ready();
    if (!(await list())) await page.keyboard.press('Control+b');
    await page.locator('.chats [data-do=delete-all]').click();
    await shot('10-delete-archived');
    await page.waitForFunction(() => document.querySelector('dialog [data-do=delete]:enabled'));
    await page.locator('dialog [data-do=delete]').click();
    await untilState(page, (now) => !now.conversations.some((one) => one.archived));
    check('all archived ones are gone, the others are not', (await state()).conversations.map((one) => one.id).sort().join() === [tea, plain].sort().join(), await titles());

    // ---- the last of a project
    await row(tea).click();
    for (const id of [plain, tea]) { await menu(id, 'delete'); await page.waitForFunction(() => document.querySelector('dialog [data-do=delete]:enabled')); await page.locator('dialog [data-do=delete]').click(); await page.waitForFunction((id) => document.querySelector(`.chats [data-chat="${id}"]`) === null, id); }
    await page.waitForTimeout(500);
    check('after the last one an empty chat stands there', (await open()) === null && (await page.locator('.composer').count()) === 1 && (await page.locator('.flow article').count()) === 0);

    // ---- a chat gets its name by itself, once
    const box34 = page.locator('.composer textarea');
    const ask = async (words) => { await box34.click(); await box34.fill(words); await page.keyboard.press('Enter'); };
    const subjects = fa ? ['صفحهٔ سفارش فروشگاه', 'قیمت چای‌های سبز', 'پیامک برای مشتری‌ها'] : ['order page for the shop', 'prices of the green teas', 'text messages to customers'];
    const wish = (one) => (fa ? `سلام خوبی ببین می‌خواهم دربارهٔ ${one} صحبت کنیم` : `Hi, how are you? I would like to talk about the ${one}`);
    const nameOf = (one) => one[0].toUpperCase() + one.slice(1);
    const fresh34 = async () => { await box34.focus(); await page.keyboard.press('Control+n'); await page.waitForTimeout(250); };
    if (!(await list())) await page.keyboard.press('Control+b');
    await ask(fa ? 'سلام' : 'hello');
    await quiet();
    check('a mere greeting gives no name', (await open()) === (fa ? 'سلام' : 'hello'), await open());
    await fresh34(); await ask(wish(subjects[2])); await quiet();
    await fresh34();
    await page.evaluate(() => {
      const seen = window.seen34 = { head: [], rows: [], text: '' };
      const look = () => {
        const head = document.querySelector('.chat .titled span')?.textContent; if (head && seen.head.at(-1) !== head) seen.head.push(head);
        const rows = [...document.querySelectorAll('.chats section .open')].map((one) => `${one.dataset.chat}@${Math.round(one.getBoundingClientRect().top)}`).join(' '); if (seen.rows.at(-1) !== rows) seen.rows.push(rows);
        seen.text += document.querySelector('.flow')?.textContent.includes('chat-name') || document.querySelector('.flow')?.textContent.includes('<chat') ? 'x' : '';
      };
      seen.stop = setInterval(look, 15);
    });
    await ask(wish(subjects[0]));
    await page.waitForFunction(() => window.seen34.head.length > 0 && document.querySelectorAll('.chats section .open').length === 3);
    const began = await page.evaluate(() => { window.seen34.rows.length = 0; return window.seen34.head.at(-1); });
    check('first it is called after the message, without the greeting', began.startsWith(fa ? 'می‌خواهم' : 'I would like') && began.endsWith('…') === (wish(subjects[0]).replace(/^.*?(می‌خواهم|I would)/, '$1').length > 48), began);
    if (names) await page.screenshot({ path: `${names}/1-before-${lang}.png` });
    await box34.fill('half a sentence');
    await quiet(); await page.waitForTimeout(300);
    const seen = await page.evaluate(() => { clearInterval(window.seen34.stop); const { head, rows, text } = window.seen34; return { head, rows, text, focus: document.activeElement?.matches('.composer textarea'), draft: document.querySelector('.composer textarea').value }; });
    check('then it changes once by itself, in the head', seen.head.filter((one) => one !== (fa ? 'گفت‌وگوی تازه' : 'New chat')).join('|') === [began, nameOf(subjects[0])].join('|'), seen.head);
    check('and in the list', (await titles()).includes(nameOf(subjects[0])), await titles());
    check('no row jumps', seen.rows.length === 1, seen.rows);
    check('the box keeps the focus and the draft', seen.focus && seen.draft === 'half a sentence', seen);
    check('nothing of the mark was ever seen', seen.text === '');
    await box34.fill('');
    await fresh34(); await ask(wish(subjects[1]));
    // the CEO opens the box of the name before it comes, and types nothing
    await page.locator('.chat .titled').click(); await page.locator('.little [data-do=rename]').click();
    await page.waitForSelector('.rename');
    await quiet(); await page.waitForTimeout(200);
    await page.locator('.rename').press('Enter');
    await page.waitForTimeout(200);
    check('a box of the name that was not touched keeps nothing', (await open()) === nameOf(subjects[1]), await open());
    await page.mouse.move(640, 500);
    if (names) await page.screenshot({ path: `${names}/2-named-${lang}.png` });
    check('no page problems', problems.length === 0, problems);
    await page.evaluate(async () => { const { desk } = window; await desk.deleteConversations((await desk.state()).conversations.map((one) => one.id), false); });
    await app.close();

    // ---- closed: the browser has written what it writes
    const end = holding(folder, WORD);
    check('also after closing no word is in the data folder', end.length === 0, end);
    ({ app, page, problems } = await start({ ...setup, fresh: false }));
    await page.waitForFunction(() => window.officeDebug);
    check('and the office opens again, empty', (await state()).conversations.length === 0 && problems.length === 0, problems);
  } catch (error) { check('the run', false, error.stack); await page.screenshot({ path: `out/chats-check-${lang}.png` }).catch(() => {}); } finally { await app.close().catch(() => {}); }
}
for (const lang of which === 'both' ? ['fa', 'en'] : [which]) await run(lang);
console.log(bad ? `${bad} BAD` : 'all ok');
process.exit(bad ? 1 : 0);
