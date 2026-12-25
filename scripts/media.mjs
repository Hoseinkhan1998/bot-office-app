// The pictures and the film of the README, made again by a machine. Usage: npm run build, then node scripts/media.mjs [part...]
//   office, gif, life   the demo office, stepped by hand, so that it always plays at its true speed
//   sample, office-fa   pictures of the sample day (its badge stays in them)
//   film, report        one job of a real team on cheap models with the accounts of this computer, and its report
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { screencast } from './media-frames.mjs';
import { dayIsOver, until } from './sample-check.mjs';
import { start } from './shell.mjs';

const OUT = resolve('docs/media');
const WORK = resolve('out/media');
/** Neutral, and a place where a real team may work. */
const PROJECT = 'D:/Projects/BotOffice-playground/demo/tea-shop';
mkdirSync(OUT, { recursive: true });
mkdirSync(WORK, { recursive: true });
const parts = process.argv.slice(2);
const wanted = (part) => !parts.length || parts.includes(part);
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] });
const size = (name) => console.log(`${name}: ${(statSync(join(OUT, name)).size / 1e6).toFixed(2)} MB`);
const shot = async (page, name) => { await page.mouse.move(1, 1); await page.waitForTimeout(250); await page.screenshot({ path: join(OUT, name), type: 'jpeg', quality: 90 }); size(name); };

// ------------------------------------------------------------- the demo office

async function demo() {
  const setup = { data: 'out/media/demo', env: { BOT_OFFICE_DEMO: '1' }, simulated: true };
  const { app, page } = await start(setup);
  await page.evaluate(async () => { await window.engine.setSettings({ welcomed: true, language: 'en' }); window.old = true; location.reload(); }).catch(() => {});
  const office = async (work) => {
    await page.waitForFunction(() => window.officeDebug && !window.old, null, { timeout: 30_000 });
    await page.waitForTimeout(2500);
    await page.evaluate(() => { const { source, runtime } = window.officeDebug.office; runtime.paused = true; source.setEnabled(false); });
    // the panel of the demo gives way to the badge everybody knows
    await page.evaluate(() => { const badge = Object.assign(document.createElement('div'), { className: 'simulated', textContent: 'Simulated' }); document.querySelector('.badge').style.display = 'none'; document.querySelector('.stage').append(badge); });
    await work();
    await page.evaluate(() => { window.old = true; location.reload(); }).catch(() => {});
  };
  const drawn = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  // every moment is drawn, or feet are left behind
  const step = (seconds) => page.evaluate(async (s) => { for (let t = 0; t < s - 1e-6; t += 0.05) { window.officeDebug.office.runtime.advance(0.05); await new Promise((done) => requestAnimationFrame(done)); } }, seconds);
  const send = (...list) => page.evaluate((all) => { for (const [kind, from, to] of all) window.officeDebug.office.flights.send({ kind, from, to }); }, list);
  const act = (list) => page.evaluate((all) => { for (const [id, activity] of all) window.officeDebug.office.source.setActivity(id, activity); }, list);
  const BUSY = [['blue', 'coding'], ['green', 'data'], ['red', 'reviewing'], ['pm', 'writing'], ['orange', 'researching'], ['pink', 'designing'], ['purple', 'writing']];
  try {
    if (wanted('office')) await office(async () => {
      await act(BUSY);
      await step(14);
      await send(['task', 'pm', 'blue']);
      await step(0.9);
      await shot(page, 'office.jpg');
    });
    if (wanted('gif')) await office(async () => {
      const FPS = 15;
      const frames = join(WORK, 'gif');
      rmSync(frames, { recursive: true, force: true });
      mkdirSync(frames, { recursive: true });
      await act(BUSY.filter(([id]) => id !== 'purple'));
      await step(14);
      const at = { 8: ['message', 'ceo', 'pm'], 38: ['task', 'pm', 'blue'], 52: ['task', 'pm', 'pink'], 84: ['report', 'orange', 'pm'], 112: ['return', 'red', 'blue'] };
      for (let i = 0; i < 10 * FPS; i++) {
        if (at[i]) await send(at[i]);
        await page.evaluate((s) => { for (let k = 0; k < 2; k++) window.officeDebug.office.runtime.advance(s / 2); }, 1 / FPS);
        await drawn();
        await page.screenshot({ path: join(frames, `${String(i).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 92 });
      }
      gif(frames, FPS);
    });
    if (wanted('life')) await office(async () => {
      await act(BUSY.map(([id]) => [id, id === 'pm' ? 'writing' : 'idle']));
      const ask = (id, scene) => page.evaluate(([one, what]) => window.officeDebug.office.world.request(one, what), [id, scene]);
      await ask('orange', 'coffee'); await ask('purple', 'sofa'); await ask('blue', 'together');
      // the best moment of three minutes: a phone, a cup and people in the soft seats, and few on their way
      let best = 0;
      for (let i = 0; i < 180; i++) {
        if (i % 16 === 0) { await ask('green', 'phone'); await ask('red', 'phone'); await ask('pink', 'coffee'); await ask('blue', 'together'); }
        await step(1);
        const worth = await page.evaluate(() => {
          const all = [...window.officeDebug.office.world.actors.values()];
          const count = (test) => all.filter(test).length;
          const seated = Math.min(3, count((one) => one.where === 'seat' && one.sit === 1));
          return (count((one) => one.holding === 'phone') ? 3 : 0) + (count((one) => one.mug === 'hand') ? 3 : 0) + seated * 2 - count((one) => one.speed > 0.1);
        });
        if (worth > best) { best = worth; await shot(page, 'life.jpg'); }
      }
      console.log(`life.jpg is worth ${best} of 12`);
    });
  } finally { await app.close(); }
}

/** Colours are chosen for the whole clip, and what stands still is not stored again. */
function gif(frames, fps, width = 960) {
  ffmpeg('-framerate', String(fps), '-i', join(frames, '%04d.jpg'), '-filter_complex',
    `scale=${width}:-1:flags=lanczos,hqdn3d=2:2:6:6,split[a][b];[a]palettegen=max_colors=256:stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle`, '-loop', '0', join(OUT, 'work.gif'));
  size('work.gif');
}

// ------------------------------------------------------------- the sample day

async function day(language, work) {
  const { app, page } = await start({ data: `out/media/sample-${language}`, args: [`--sample=${language}`] });
  const folder = await page.evaluate(async () => (await window.engine.state()).projects[0].folder);
  try {
    if (language === 'en') { rmSync(join(WORK, 'shop'), { recursive: true, force: true }); cpSync(folder, join(WORK, 'shop'), { recursive: true }); }
    await until(page, (now) => now.approvals.some((one) => one.status === 'pending'));
    await page.locator('.card.ask button.main').first().click();
    await until(page, dayIsOver);
    await page.waitForTimeout(2500);
    await work(app, page);
  } finally {
    await app.close();
    // started without an office behind it, so nobody else tidies up
    const own = dirname(folder);
    if (basename(own).startsWith('bot-office-sample-')) rmSync(own, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  }
}

async function sample() {
  await day('en', async (app, page) => {
    writeFileSync(join(WORK, 'people.json'), JSON.stringify((await page.evaluate(() => window.engine.state())).employees));
    await shot(page, 'chat.jpg');
    // a condition and an approval, drawn as a user would find them
    await page.evaluate(async () => {
      const { routes, employees } = await window.engine.state();
      const id = (role) => employees.find((one) => one.role === role).id;
      await window.engine.setRoutes(routes.map(({ id: _id, ...line }) => (line.from === id('developer') && line.to === id('reviewer') ? { ...line, approval: true } : line)));
      window.old = true; location.reload();
    }).catch(() => {});
    await page.waitForFunction(() => window.officeDebug && !window.old, null, { timeout: 30_000 });
    await page.waitForTimeout(2500);
    await page.locator('.menu button').nth(1).click();
    await page.waitForSelector('.node');
    await page.waitForTimeout(2500);
    await shot(page, 'workflow.jpg');
    await page.locator('.menu button').nth(1).click();
    await page.waitForTimeout(1500);

    if (await page.locator('.doorway .enter').count()) await page.click('.doorway .enter');
    await page.locator('.menu button').nth(2).click();
    await page.waitForSelector('.browser .screen');
    await page.waitForTimeout(800);
    await page.screenshot({ path: join(WORK, 'browser-0.jpg'), type: 'jpeg' });
    const project = (await page.evaluate(() => window.engine.state())).projects[0].id;
    await page.evaluate((id) => window.browser.run(id, null, ''), project);
    await page.waitForTimeout(2500);
    const inside = (code) => app.evaluate(({ webContents }, text) => webContents.getAllWebContents().find((one) => /127\.0\.0\.1|localhost/.test(one.getURL())).executeJavaScript(text), code);
    const box = await inside('(()=>{const r=document.querySelectorAll("li")[1].getBoundingClientRect();return [Math.round(r.x+9),Math.round(r.y+r.height/2)]})()');
    await page.click('.pick');
    await page.waitForTimeout(400);
    const mouse = (type, more = {}) => app.evaluate(({ webContents }, event) => webContents.getAllWebContents().find((one) => /127\.0\.0\.1|localhost/.test(one.getURL())).sendInputEvent(event), { type, x: box[0], y: box[1], ...more });
    await mouse('mouseMove');
    await page.waitForTimeout(300);
    await mouse('mouseDown', { button: 'left', clickCount: 1 });
    await mouse('mouseUp', { button: 'left', clickCount: 1 });
    await page.waitForSelector('.page-card');
    await page.locator('.composer textarea').pressSequentially('Make the name on this card a little larger, please.');
    await page.waitForTimeout(800);
    // the page is a window of its own inside ours, so the picture is put together from both
    const view = await page.locator('.browser .screen').boundingBox();
    await page.screenshot({ path: join(WORK, 'around.png') });
    const pagePicture = await app.evaluate(async ({ webContents }) => (await webContents.getAllWebContents().find((one) => /127\.0\.0\.1|localhost/.test(one.getURL())).capturePage()).toPNG().toString('base64'));
    writeFileSync(join(WORK, 'inside.png'), Buffer.from(pagePicture, 'base64'));
    ffmpeg('-i', join(WORK, 'around.png'), '-i', join(WORK, 'inside.png'), '-filter_complex', `[0][1]overlay=${Math.round(view.x)}:${Math.round(view.y)}`, '-q:v', '2', join(OUT, 'browser.jpg'));
    size('browser.jpg');
  });
}

// ------------------------------------------------------------- the film

async function film() {
  if (!existsSync(join(WORK, 'shop'))) throw new Error('Make the part "sample" first: it leaves the shop the film begins with.');
  rmSync(PROJECT, { recursive: true, force: true });
  cpSync(join(WORK, 'shop'), PROJECT, { recursive: true });
  const { app, page } = await start({ data: 'out/media/real', simulated: false, project: PROJECT });
  const began = Date.now();
  const note = (...what) => console.log(`${((Date.now() - began) / 1000).toFixed(1)}s`, ...what);
  const state = () => page.evaluate(() => window.engine.state());
  try {
    await page.waitForFunction(() => document.querySelectorAll('.account .chip').length === 3, null, { timeout: 60_000 });
    note((await page.locator('.account').allInnerTexts()).join(' / ').replace(/\s+/g, ' ').slice(0, 700));
    const people = JSON.parse(readFileSync(join(WORK, 'people.json'), 'utf8'));
    await page.evaluate(async (all) => {
      const { engine } = window;
      // without this a personal file of the tool may decide the language
      const ENGLISH = 'Write everything in English: answers, titles, briefs, reports.';
      const pm = (await engine.state()).employees.find((one) => one.id === 'pm');
      const { activity: _a, taskId: _t, removed: _r, ...rest } = pm;
      await engine.saveEmployee({ ...rest, provider: 'codex', model: 'gpt-6-luna', effort: 'low', extra: ENGLISH });
      const hire = async (role, more) => { const { name, title, job, look, desk } = all.find((one) => one.role === role); return (await engine.saveEmployee({ name, title, role, job, look, desk, effort: 'low', approver: 'ceo', extra: ENGLISH, level: 'trusted', provider: 'codex', model: 'gpt-6-luna', ...more })).id; };
      const developer = await hire('developer');
      for (const role of ['researcher', 'designer', 'writer']) await hire(role, { level: 'read' });
      const reviewer = await hire('reviewer', { provider: 'antigravity', model: 'gemini-4-hydrogen', extra: ENGLISH + ' A rule of this shop that the developer may not know: a tea without a price always comes last in every order, in both directions. Try exactly that. If it is not so, the verdict is fail.' });
      await engine.setRoutes([{ from: 'pm', to: developer }, { from: 'pm', to: reviewer }, { from: developer, to: reviewer, kind: 'pass', when: 'success' }, { from: reviewer, to: developer, kind: 'pass', when: 'failure', retry: 3 }]);
      await engine.setSettings({ welcomed: true, language: 'en' });
      const project = await engine.addProject();
      await engine.newConversation(project.id, 'Sort by price');
      window.old = true; location.reload();
    }, people).catch(() => {});
    await page.waitForFunction(() => window.officeDebug && !window.old, null, { timeout: 30_000 });
    await page.waitForTimeout(12_000);
    await page.click('.doorway .enter');
    await page.waitForTimeout(1500);
    const cast = await screencast(page, join(WORK, 'film'), 92);
    // what is worth its true speed: [from, to] in the time of the pictures
    const slow = [];
    const mark = (before, after) => slow.push([Date.now() - before, Date.now() + after]);
    mark(0, 11_000);
    await page.waitForTimeout(1000);
    await page.locator('.composer textarea').pressSequentially('Our customers cannot find the cheaper teas. Let them sort the list by price, please.', { delay: 55 });
    await page.waitForTimeout(700);
    await page.keyboard.press('Enter');
    mark(800, 3000);
    let moves = 0, answers = 0, quiet = 0;
    while (quiet < 5 && Date.now() - began < 720_000) {
      await page.waitForTimeout(400);
      const seen = await page.evaluate(async () => (await window.engine.events({ types: ['handover'] })).map((one) => [one.data.from, one.data.to, one.data.what]));
      if (seen.length > moves) { note('hand-over', JSON.stringify(seen.slice(moves))); moves = seen.length; mark(600, 3600); }
      const now = await state();
      const waiting = now.approvals.filter((one) => one.status === 'pending');
      if (waiting.length) { note('asks', waiting[0].what); mark(300, 3200); await page.waitForTimeout(2000); await page.locator('.card.ask .main').first().click(); answers++; }
      quiet = now.tasks.length && now.employees.every((one) => ['idle', 'done', 'error'].includes(one.activity)) && now.tasks.every((one) => !['waiting', 'running', 'reported', 'returned'].includes(one.status)) ? quiet + 1 : 0;
    }
    const end = await state();
    note('approvals', answers, end.tasks.map((task) => `${task.id} ${task.status} returned ${task.returns} ${task.report?.verdict ?? ''} commands ${task.evidence?.commands.length}`).join('; '));
    writeFileSync(join(WORK, 'tasks.json'), JSON.stringify(end.tasks, null, 1));
    // the end: the answer is read, then the report with its changed lines
    slow.push([Date.now() - 2500, Date.now() + 60_000]);
    await page.waitForTimeout(3500);
    await page.locator('.chat button').getByText('Report', { exact: true }).first().click();
    await page.waitForSelector('dialog .report');
    await page.waitForTimeout(2200);
    const open = page.locator('dialog .diff summary');
    for (let i = 0; i < await open.count(); i++) if ((await open.nth(i).innerText()).includes('shop.js')) await open.nth(i).click();
    await page.waitForTimeout(500);
    await page.locator('.report').evaluate((box) => { const to = Math.min(box.scrollHeight - box.clientHeight, box.querySelector('.diff').offsetTop - box.offsetTop - 160); box.scrollTo({ top: to, behavior: 'smooth' }); });
    await page.waitForTimeout(3800);
    const frames = await cast.stop();
    writeFileSync(join(WORK, 'film.json'), JSON.stringify({ frames, slow }));
  } catch (error) { note('FAILED', error.message.slice(0, 500)); await page.screenshot({ path: join(WORK, 'failed.png') }); process.exitCode = 1; } finally { await app.close().catch(() => {}); }
}

/** The report of the film's job: changed lines, the pages they looked at and the commands that ran. */
async function report() {
  const { app, page } = await start({ data: 'out/media/real', fresh: false, simulated: false, project: PROJECT });
  try {
    await page.waitForTimeout(6000);
    await page.locator('.menu button').nth(3).click();
    await page.locator('dialog .reports .line').last().click();
    const lines = page.locator('dialog .diff');
    await page.waitForTimeout(800);
    await lines.first().locator('summary').click();
    await page.waitForTimeout(600);
    await page.locator('.report').evaluate((box) => { box.scrollTop = box.querySelector('.diff').offsetTop - box.offsetTop - 110; });
    await page.waitForTimeout(600);
    await shot(page, 'report.jpg');
  } finally { await app.close(); }
}

/** Cuts the film: true speed where something happens, fast between, and it says so in the picture. */
function cut() {
  const { frames, slow } = JSON.parse(readFileSync(join(WORK, 'film.json'), 'utf8'));
  const first = frames[0].at, last = frames.at(-1).at;
  const isSlow = (at) => slow.some(([from, to]) => at >= from && at <= to);
  const spans = [];
  for (let at = first; at <= last; at += 50) { const calm = isSlow(at); if (spans.at(-1)?.calm === calm) spans.at(-1).to = at; else spans.push({ calm, from: at, to: at }); }
  const sum = (calm) => spans.filter((one) => one.calm === calm).reduce((all, one) => all + one.to - one.from, 0) / 1000;
  const speed = Math.max(4, Math.ceil(sum(false) / Math.max(8, 62 - sum(true))));
  console.log(`true speed ${sum(true).toFixed(0)} s, fast ${sum(false).toFixed(0)} s at ${speed}x`);
  const FPS = 30;
  const list = [];
  const captions = [];
  let time = 0, k = 0;
  for (const span of spans) {
    const length = (span.to - span.from) / (span.calm ? 1 : speed);
    const until = time + length;
    if (!span.calm && length > 250) captions.push([time / 1000, until / 1000]);
    for (; time < until; time += 1000 / FPS) {
      const at = span.from + (time - (until - length)) * (span.calm ? 1 : speed);
      while (k + 1 < frames.length && frames[k + 1].at <= at) k++;
      list.push(`file '${frames[k].file.replaceAll('\\', '/')}'\nduration ${(1 / FPS).toFixed(6)}`);
    }
  }
  writeFileSync(join(WORK, 'film.txt'), list.join('\n'));
  const shown = captions.map(([from, to]) => `between(t,${from.toFixed(2)},${to.toFixed(2)})`).join('+') || '0';
  const caption = `drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='${speed}x':fontsize=34:fontcolor=white:box=1:boxcolor=black@0.55:boxborderw=14:x=40:y=h-80:enable='${shown}'`;
  ffmpeg('-f', 'concat', '-safe', '0', '-i', join(WORK, 'film.txt'), '-vf', `fps=${FPS},${caption},format=yuv420p`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-movflags', '+faststart', '-an', join(OUT, 'film.mp4'));
  size('film.mp4');
  console.log(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', join(OUT, 'film.mp4')], { encoding: 'utf8' }).trim(), 's');
}

if (['office', 'gif', 'life'].some(wanted)) await demo();
if (wanted('sample')) await sample();
if (wanted('office-fa')) await day('fa', async (_app, page) => { await shot(page, 'office-fa.jpg'); });
if (wanted('film')) await film();
if (wanted('film') || wanted('cut')) cut();
if (wanted('report')) await report();
