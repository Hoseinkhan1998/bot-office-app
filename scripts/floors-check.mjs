// The floors of the building: three projects with different people, the sign, the ride and the buttons, in both languages.
// Usage: npm run build, then node scripts/floors-check.mjs [folder for the pictures] [fa|en]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { start } from './shell.mjs';

const out = process.argv[2] ?? 'out/floors';
mkdirSync(out, { recursive: true });
let failed = 0;

async function run(language) {
  const fa = language === 'fa', say = (a, b) => (fa ? a : b);
  const { app, page, problems, folder } = await start({ data: `out/floors-${language}`, size: [1366, 768], theme: fa ? 'dark' : 'light' });
  page.setDefaultTimeout(8000);
  const check = (name, good, more = '') => { console.log(good ? 'ok  ' : 'FAIL', language, name, good ? '' : JSON.stringify(more).slice(0, 500)); if (!good) failed++; };
  const shot = (name) => page.screenshot({ path: join(out, `${name}-${language}.jpg`), type: 'jpeg', quality: 88 });
  const names = [say('چای‌فروشی', 'tea-shop'), say('باغ گیاهان دارویی تهران', 'garden of rare plants'), say('سایت', 'website')];
  const titles = [say(['برنامه‌نویس', 'بازبین'], ['Developer', 'Reviewer']), say(['باغبان'], ['Gardener']), say(['طراح', 'نویسنده', 'پژوهشگر'], ['Designer', 'Writer', 'Researcher'])];
  const pick = (name) => app.evaluate(({ dialog }, path) => { process.getBuiltinModule('node:fs').mkdirSync(path, { recursive: true }); dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] }); }, join(folder, name));
  const ids = [];
  const add = async (i) => {
    await pick(names[i]);
    ids[i] = await page.evaluate(async ([who, alone]) => {
      const { engine } = window, found = await engine.addProject();
      const id = found.project?.id ?? (await engine.settleProject(found.asks.folder, { from: alone, alone: true, free: false })).id;
      for (const [at, title] of who.entries()) await engine.saveEmployee(id, { name: `${title} ${at}`, title, job: '', provider: 'fake', model: 'fake', effort: null, level: 'trusted', approver: 'ceo', extra: '', role: ['developer', 'reviewer', 'designer'][at], look: { color: ['#19b3a3', '#2f7fe0', '#e0567c'][at], antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false } });
      await engine.setRoutes(id, (await engine.state()).teams[id].employees.filter((one) => one.id !== 'pm').map((one) => ({ from: 'pm', to: one.id })));
      return id;
    }, [titles[i], ids[0] ?? null]);
  };
  /** Which floor everything that can be seen belongs to: the buttons, the chat, the titles and the people in the scene. */
  const where = () => page.evaluate(async () => {
    const { projects, teams } = await window.engine.state(), { world } = window.officeDebug.office;
    const name = document.querySelector('.chat header small')?.textContent ?? null;
    const actors = [...world.actors.values()].filter((one) => one.role !== 'ceo' && one.role !== 'pm');
    return {
      button: document.querySelector('.floors [aria-current=true]')?.textContent ?? null, chat: name, projects: projects.map((one) => one.name),
      people: actors.map((one) => one.id).sort(), titles: [...document.querySelectorAll('.labels .label')].map((one) => one.textContent.trim()), leaving: actors.some((one) => one.leaving || one.arriving),
      teams: Object.fromEntries(projects.map((one) => [one.name, teams[one.id].employees.filter((who) => who.id !== 'pm').map((who) => who.id).sort()])),
      riding: !document.querySelector('.ride-still').hidden, moved: [...document.querySelectorAll('.stage > *')].filter((one) => one.style.transform && !one.className.startsWith('ride')).length,
    };
  });
  const number = (i) => (i + 1).toLocaleString(fa ? 'fa-IR' : 'en-US');
  const settle = async (ms = 900) => { await page.waitForTimeout(ms); };
  const on = async (what, i, list = names) => {
    const now = await where(), name = list[i], others = titles.flat().filter((one) => !titles[names.indexOf(name)].includes(one));
    check(`${what}: button, chat, people and titles are of one floor`, now.button === number(i) && (now.chat === null || now.chat === name) && JSON.stringify(now.people) === JSON.stringify(now.teams[name])
      && titles[names.indexOf(name)].every((one) => now.titles.includes(one)) && !others.some((one) => now.titles.includes(one)) && !now.leaving && !now.riding && now.moved === 0, now);
  };
  const button = (i) => page.locator('.floors button', { hasText: number(i) }).first();
  try {
    await page.evaluate((l) => window.engine.setSettings({ language: l, welcomed: true }), language);
    await add(0);
    await page.reload();
    await page.waitForFunction(() => window.officeDebug);
    await settle(1500);
    check('with one project there are no buttons', (await page.locator('.floors').count()) === 0);
    await add(1);
    await add(2);
    const chats = await page.evaluate(async (list) => { const made = []; for (const id of list) { await new Promise((done) => setTimeout(done, 20)); made.push((await window.engine.newConversation(id, `talk ${made.length + 1}`)).id); } return made; }, ids);
    await page.reload();
    await page.waitForFunction(() => window.officeDebug);
    await settle(1800);
    check('a start is no ride', !(await where()).riding);
    await on('after the start', 2);
    check('the highest floor is on top', (await page.locator('.floors button').allTextContents()).join() === [2, 1, 0].map(number).join());

    // ---- a film of the ride: started by the button, looked at on the way
    /** Holds the clock of the page, so that every picture is of its exact moment. */
    const film = async (name, to, time) => {
      await page.evaluate((t) => window.officeDebug.setTime(t), time);
      await settle(1200);
      await shot(`${name}-0`);
      await page.evaluate(() => { const real = window.requestAnimationFrame; let held = []; window.__film = { go: (ms) => { const now = window.__film.at += ms; const all = held; held = []; for (const one of all) one(now); }, at: performance.now(), end: () => { window.requestAnimationFrame = real; for (const one of held) real(one); held = []; } }; window.requestAnimationFrame = (one) => (held.push(one), held.length); });
      await button(to).dispatchEvent('click');
      // the first turn only says when the ride began
      const steps = 0.7 / 0.035;
      for (let i = 1; i <= steps + 1; i++) {
        await page.evaluate(() => window.__film.go(35));
        if ([5, 10, 15].includes(i)) { await page.waitForTimeout(120); await shot(`${name}-${i / 5}`); }
      }
      await page.evaluate(() => window.__film.end());
      await settle(300);
      await shot(`${name}-4`);
    };
    if (await page.locator('.chat').isVisible().catch(() => false)) await page.locator('.chat [data-do=close]').click();
    await film('ride-down-day-closed', 0, '2026-06-20T12:00');
    await on('down by the button', 0);
    await film('ride-up-night-closed', 1, '2026-06-20T23:30');
    await on('up by the button', 1);
    await page.locator('.enter').click();
    await film('ride-up-day-open', 2, '2026-06-20T12:00');
    await on('up beside the chat', 2);
    await film('ride-down-night-open', 1, '2026-06-20T23:30');
    await on('down beside the chat', 1);

    // ---- typing goes on during a ride
    await button(2).click();
    const box = page.locator('.chat textarea').first();
    await box.click();
    await page.keyboard.type('hello there');
    check('one can type during the ride', (await box.inputValue()) === 'hello there', await box.inputValue());
    check('and the chat is already of the new floor', (await where()).chat === names[2]);
    await settle();
    await box.fill('');

    // ---- fast changes
    for (const way of [[0, 1, 2, 0, 1], [2, 1, 2, 1, 0], [1, 0, 1, 0, 2]]) {
      for (const i of way) { await button(i).dispatchEvent('click'); await page.waitForTimeout(110); }
      await settle();
      await on(`five clicks in a second, ending on ${way.at(-1) + 1}`, way.at(-1));
    }
    await button(0).dispatchEvent('click'); await page.waitForTimeout(200); await button(2).dispatchEvent('click');
    await settle();
    await on('there and back', 2);

    // ---- by the list, and by the notice of something that waits elsewhere
    if (!await page.locator('.side-list').count()) await page.locator('.chat [data-do=list]').click();
    await page.locator('button', { hasText: 'talk 1' }).first().click();
    await settle();
    await on('by a chat in the list', 0);
    await page.evaluate(async ([asks, works]) => { await window.engine.sendToPm(asks, 'ask'); await window.engine.sendToPm(works, 'slow until the crash beside'); }, [chats[1], chats[2]]);
    // both in one moment
    check('a floor where something waits and one at work show it', await page.waitForFunction(([one, two]) => {
      const news = (text) => [...document.querySelectorAll('.floors button')].find((button) => button.textContent.includes(text))?.dataset.news;
      return news(one) === 'waits' && news(two) === 'works';
    }, [number(1), number(2)], { timeout: 15000 }).then(() => true, () => false));
    if (await page.locator('.chat').isVisible().catch(() => false)) await page.locator('.chat [data-do=close]').dispatchEvent('click');
    await settle(500);
    await shot('buttons');
    await page.locator('.doorway .card .main').first().click();
    await page.waitForTimeout(150);
    await shot('ride-by-card');
    await settle();
    await on('by the card that waits', 1);
    await button(2).click();
    await settle();
    await on('to those at work', 2);
    const busy = await page.evaluate(() => [...window.officeDebug.office.world.actors.values()].filter((one) => one.activity !== 'idle' && one.role !== 'ceo').map((one) => [one.id, one.where]));
    check('whoever works is there and works', busy.length > 0, busy);
    await page.evaluate(() => window.engine.stopAll());
    await settle(600);

    // ---- no ride where nobody could see it
    // wide enough for the list beside the chat
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1920, 1080));
    await settle();
    /** From the list, which on a small window lies over the chat. */
    const talk = async (name) => { if (!await page.locator('.side-list, .chats').first().isVisible().catch(() => false)) await page.locator('.chat [data-do=list]').click(); await page.locator('.chats button', { hasText: name }).first().click(); };
    const quiet = async (what, before, after) => {
      await before();
      await settle(700);
      await page.evaluate(() => { const still = document.querySelector('.ride-still'); window.__rode = false; window.__watch = new MutationObserver(() => { window.__rode ||= !still.hidden; }); window.__watch.observe(still, { attributes: true }); });
      await talk('talk 1');
      await settle(300);
      const rode = await page.evaluate(() => { window.__watch.disconnect(); return window.__rode; });
      const chat = await page.locator('.chat header small').textContent().catch(() => null);
      check(`no ride ${what}`, !rode && chat === names[0], [rode, chat]);
      await after();
      await settle(700);
      await talk('talk 3');
      await settle();
    };
    if (!await page.locator('.chat').isVisible().catch(() => false)) await page.locator('.stage .enter, .doorway button').first().click();
    const full = () => page.locator('.chat [data-do=full]').click(), flow = () => page.locator('.menu button').nth(1).click();
    await quiet('behind the chat over the whole window', full, full);
    await quiet('behind the workflow', flow, flow);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await quiet('with less motion', async () => {}, async () => {});
    await page.emulateMedia({ reducedMotion: null });

    // ---- a floor comes, during a ride
    const list = async () => { if (!await page.locator('.chats').isVisible().catch(() => false)) await page.locator('.chat [data-do=list]').click(); };
    names.push(say('تازه', 'fresh')); titles.push([]);
    await pick(names[3]);
    await list();
    await page.locator('.chats button', { hasText: say('افزودن پوشه', 'Add a folder') }).first().click();
    await page.waitForSelector('.who-works');
    await page.locator('.who-works input[type=radio]').last().check();
    await button(0).dispatchEvent('click');
    await page.waitForTimeout(120);
    await page.locator('[data-do=who]').click();
    await page.waitForFunction(() => document.querySelectorAll('.floors button').length === 4);
    await settle();
    await on('a new floor, added during the ride', 3);

    // ---- floors go, during a ride and from under one's feet
    const remove = async (name) => {
      await list();
      await page.locator('.chats section > header', { hasText: name }).first().click({ button: 'right' });
      await page.locator('[role=menuitem].remove').click();
      const sure = page.locator('[role=menuitem].remove');
      await sure.waitFor();
      return sure;
    };
    const gone = await remove(names[0]);
    await button(1).dispatchEvent('click');
    await page.waitForTimeout(150);
    await gone.click();
    await page.waitForFunction(() => document.querySelectorAll('.floors button').length === 3);
    await settle();
    await on('a floor taken off below, during the ride', 0, names.slice(1));
    await button(2).dispatchEvent('click');
    await settle();
    await (await remove(names[3])).click();
    await page.waitForFunction(() => document.querySelectorAll('.floors button').length === 2);
    await settle();
    const next = (await where()).chat;
    check('the floor one stands on taken off: another one comes', names.slice(1, 3).includes(next), next);
    await on('and is whole', names.slice(1, 3).indexOf(next), names.slice(1, 3));
    await button(0).click();
    await settle();

    // ---- pictures of names
    check('the whole name on the sign under the pointer', await (async () => { const at = await page.evaluate(() => window.officeDebug.screenOf([-0.5, 2.68, -11.6])); await page.mouse.move(...at); await settle(500); return (await page.locator('.tip').textContent()) === names[1]; })());
    await page.mouse.move(5, 400);
    check('no error in the window', !problems.length, problems);

    // ---- nothing else lies on the buttons, on a wide and on the narrowest stage
    for (const [w, h] of [[1920, 1080], [1366, 768], [960, 640]]) for (const open of [false, true]) {
      await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setContentSize(...size), [w, h]);
      const there = await page.locator('.chat').isVisible().catch(() => false);
      if (there !== open) await page.locator(open ? '.enter' : '.chat [data-do=close]').first().dispatchEvent('click');
      await settle(900);
      const hit = await page.evaluate(() => {
        const bar = document.createElement('div');
        bar.className = 'web-signs';
        bar.innerHTML = '<div class="web-sign"><span>A page that waits for an answer</span></div>';
        document.querySelector('.stage').append(bar);
        const box = (one) => one.getBoundingClientRect(), mine = box(document.querySelector('.floors'));
        const over = [...document.querySelectorAll('.stage > .web-signs, .stage > .doorway > *, .stage > .views, .stage > .menu, .stage > .simulated, .label')].filter((one) => { const b = box(one); return getComputedStyle(one).visibility !== 'hidden' && b.width && b.left < mine.right && mine.left < b.right && b.top < mine.bottom && mine.top < b.bottom; }).map((one) => one.className);
        bar.remove();
        return over;
      });
      check(`nothing lies on the buttons, ${w}x${h}, chat ${open ? 'open' : 'closed'}`, !hit.length, hit);
    }
    await shot('narrow');

    // ---- speed and memory
    await page.evaluate(() => window.officeDebug.setTime(null));
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1920, 1080));
    if (await page.locator('.chat').isVisible().catch(() => false)) await page.locator('.chat [data-do=close]').dispatchEvent('click');
    await settle(1500);
    const speed = await page.evaluate(async () => {
      const click = (i) => document.querySelectorAll('.floors button')[i].click();
      const gaps = [], first = []; let pictures = 0, seen = window.officeDebug.frames(), time = 0;
      for (let ride = 0; ride < 12; ride++) {
        click(ride % 2); let last = performance.now(), from = last;
        await new Promise((done) => { const turn = (now) => { const gap = performance.now() - last; last = performance.now(); time += gap; const frame = window.officeDebug.frames(); if (frame !== seen) pictures++; seen = frame; (gaps.length && last - from < 60 ? first : gaps).push(gap); if (last - from < 720) requestAnimationFrame(turn); else done(); }; requestAnimationFrame(turn); });
        await new Promise((done) => setTimeout(done, 60));
      }
      const rate = pictures / (time / 1000);
      gaps.sort((a, b) => a - b); first.sort((a, b) => a - b);
      return { rate: Math.round(rate), middle: gaps[gaps.length >> 1], p99: gaps[Math.floor(gaps.length * 0.99)], longest: gaps.at(-1), firstLongest: first.at(-1) };
    });
    console.log('     ', language, 'pictures of the office a second', speed.rate, '| turns of the screen: middle', speed.middle.toFixed(1), 'ms, 99%', speed.p99.toFixed(1), 'ms, longest', speed.longest.toFixed(1), 'ms, longest at the start', speed.firstLongest.toFixed(1), 'ms');
    check('at least 50 pictures a second', speed.rate >= 50, speed);
    if (!fa) {
      const memory = () => page.evaluate(() => { const { geometries, textures } = window.officeDebug.stats(); return { geometries, textures }; });
      const heap = async () => { const cdp = await page.context().newCDPSession(page); await cdp.send('HeapProfiler.collectGarbage'); const { usedSize } = await cdp.send('Runtime.getHeapUsage'); await cdp.detach(); return Math.round(usedSize / 1e5) / 10; };
      const before = [await memory(), await heap()];
      await page.evaluate(async () => { for (let i = 0; i < 200; i++) { document.querySelectorAll('.floors button')[i % 2].click(); await new Promise((done) => setTimeout(done, 760 / 8)); if (i % 8 === 7) await new Promise((done) => setTimeout(done, 800)); } });
      await settle(1500);
      const after = [await memory(), await heap()];
      console.log('      before and after 200 rides', JSON.stringify(before), JSON.stringify(after), 'MB');
      check('nothing is left after 200 rides', after[0].geometries <= before[0].geometries + 2 && after[0].textures <= before[0].textures + 2 && after[1] - before[1] < 12, [before, after]);
    }
  } catch (error) { check('ran to the end', false, error.message.slice(0, 700)); await page.screenshot({ path: join(out, `failed-${language}.png`) }).catch(() => {}); }
  await app.close();
}
for (const one of process.argv[3] ? [process.argv[3]] : ['fa', 'en']) await run(one);
process.exit(failed ? 1 : 0);
