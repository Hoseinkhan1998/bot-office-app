// The drawing of how work moves, checked and pictured in both languages with the simulated team:
// every ready-made drawing, drawing and changing a line by hand, undo, and a hand-over on its line.
// Usage: node scripts/flow-shots.mjs [folder]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { start, untilState } from './shell.mjs';

const out = process.argv[2] ?? 'docs/progress/07';
mkdirSync(out, { recursive: true });
let failed = 0;

async function run(language) {
  const fa = language === 'fa';
  const { app, page, problems } = await start({ data: `out/flow-${language}`, size: [1600, 900] });
  const check = (name, good, more = '') => { console.log(good ? 'ok  ' : 'FAIL', language, name, good ? '' : more); if (!good) failed++; };
  const shot = (name) => page.screenshot({ path: join(out, `${name}-${language}.jpg`), type: 'jpeg', quality: 84 });
  const state = () => page.evaluate(() => window.engine.state());
  const view = () => page.evaluate(() => Object.values(window.officeDebug.view()).map((one) => one.toFixed(2)).join());
  const flow = () => page.locator('.menu button').nth(1);
  try {
    await page.evaluate(async (chosen) => {
      await window.engine.setSettings({ language: chosen, welcomed: true });
      const project = await window.engine.addProject();
      await window.engine.newConversation(project.id, '');
    }, language);
    await page.reload();
    await page.waitForFunction(() => window.officeDebug);
    const names = fa ? [['سارا', 'developer', 'برنامه‌نویس'], ['امید', 'reviewer', 'بازبین'], ['لنا', 'researcher', 'پژوهشگر'], ['امیر', 'writer', 'نویسنده']] : [['Sara', 'developer', 'Developer'], ['Omid', 'reviewer', 'Reviewer'], ['Lena', 'researcher', 'Researcher'], ['Amir', 'writer', 'Writer']];
    const colors = ['#19b3a3', '#2f7fe0', '#8fd12b', '#f5871f'];
    const ids = await page.evaluate(async ([people, own]) => {
      const made = [];
      for (const [i, [name, role, title]] of people.entries()) made.push((await window.engine.saveEmployee({ name, title, job: '', provider: 'fake', model: 'fake', effort: null, level: role === 'developer' || role === 'writer' ? 'ask' : role === 'reviewer' ? 'trusted' : 'read', approver: 'ceo', extra: '', role, desk: null, projects: null, look: { color: own[i], antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false } })).id);
      await window.engine.setRoutes(made.map((to) => ({ from: 'pm', to })));
      return made;
    }, [names, colors]);
    await page.reload();
    await page.waitForFunction(() => window.officeDebug);
    await page.waitForTimeout(1500);

    const home = await view();
    await flow().click();
    await page.waitForSelector('.node');
    await page.waitForTimeout(1800);
    check('the camera rises', (await view()) !== home);
    for (const [i, name] of ['everyone', 'review', 'write', 'beside'].entries()) {
      await page.locator('.drawings button').nth(i).click();
      if (await page.locator('.card.ask .main').count()) await page.locator('.card.ask .main').click();
      await page.waitForTimeout(700);
      const lines = (await state()).routes;
      check(`the drawing "${name}" is saved`, lines.length === [4, 5, 5, 4][i], JSON.stringify(lines));
      await shot(`${i + 1}-${name}`);
    }

    // by hand: from the first person to the second
    const box = (nth) => page.locator('.node', { hasText: names[nth][0] }).first();
    const pull = await box(0).locator('.pull').boundingBox();
    const to = await box(1).boundingBox();
    await page.mouse.move(pull.x + 13, pull.y + 13);
    await page.mouse.down();
    await page.mouse.move(to.x + 40, to.y + 30, { steps: 12 });
    await page.waitForTimeout(150);
    await shot('5-drawing-a-line');
    await page.mouse.up();
    await page.waitForTimeout(400);
    const drawn = async () => (await state()).routes.find((one) => one.from === ids[0] && one.to === ids[1]);
    check('a line drawn by hand allows work', (await drawn())?.kind === 'assign', JSON.stringify(await drawn()));
    await page.locator('.kinds button').nth(1).click();
    await page.locator('.meansbox summary').click();
    await page.locator('.meansbox select').first().selectOption('failure');
    await page.locator('.meansbox input[type=checkbox]').check();
    await page.locator('.meansbox select').nth(1).selectOption('2');
    await page.waitForTimeout(400);
    const line = await drawn();
    check('its settings are saved', line?.kind === 'pass' && line.when === 'failure' && line.approval && line.retry === 2, JSON.stringify(line));
    await shot('6-line-settings');
    for (let i = 0; i < 5; i++) { await page.locator('.board').click({ position: { x: 20, y: 20 } }); await page.keyboard.press('Control+z'); await page.waitForTimeout(120); }
    check('undo takes the line away', !(await drawn()), JSON.stringify(await drawn()));
    for (let i = 0; i < 5; i++) { await page.keyboard.press('Control+y'); await page.waitForTimeout(120); }
    check('redo brings it back with its settings', (await drawn())?.retry === 2);
    await page.locator('.tag', { hasText: fa ? 'با اجازه' : 'asks you' }).first().click();
    await page.keyboard.press('Delete');
    await page.waitForTimeout(200);
    check('Delete removes the chosen line', !(await drawn()));

    // moving a card is kept
    const card = await box(2).boundingBox();
    await page.mouse.move(card.x + 70, card.y + 20);
    await page.mouse.down();
    await page.mouse.move(card.x + 110, card.y + 90, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    check('a moved card stays there', (await state()).settings.places.length === 5);

    // a drawing with everything odd in it
    await page.evaluate(async ([a, b, c]) => {
      const { settings: _s, ...rest } = await window.engine.state();
      const { activity: _a, taskId: _t, removed: _r, ...who } = rest.employees.find((one) => one.id === b);
      await window.engine.saveEmployee({ ...who, level: 'read' });
      await window.engine.setSettings({ places: [] });
      await window.engine.setRoutes([{ from: 'pm', to: a }, { from: 'pm', to: c }, { from: a, to: b, kind: 'pass', when: 'success' }, { from: b, to: a, kind: 'pass', when: 'failure' }]);
    }, ids);
    await page.reload();
    await page.waitForFunction(() => window.officeDebug);
    await page.waitForTimeout(800);
    await flow().click();
    await page.waitForSelector('.node');
    await page.waitForTimeout(1500);
    check('three things are odd', (await page.locator('.odd li').count()) === 3, String(await page.locator('.odd li').count()));
    await shot('7-warnings');
    await page.locator('.odd li').nth(1).locator('button').click();
    await page.waitForTimeout(300);
    check('one click limits the circle', (await state()).routes.some((one) => one.when === 'failure' && one.retry === 3));

    // work moves along the lines, back once and on again
    const moves = [];
    await page.exposeFunction('seen', (from, dest) => moves.push(`${from}>${dest}`));
    await page.evaluate(() => { window.engine.subscribe((event) => { if (event.type === 'handover') window.seen(event.data.from, event.data.to); }); });
    await page.evaluate(async (say) => { const { conversations } = await window.engine.state(); await window.engine.sendToPm(conversations[0].id, say); }, 'loop');
    await untilState(page, (s) => s.tasks[1]?.status === 'running');
    await page.waitForTimeout(700);
    check('a folder is on the line while the work passes', (await page.locator('.folder').count()) > 0);
    await shot('8-hand-over');
    await untilState(page, (s) => s.tasks[1]?.status === 'accepted');
    const [a, b] = ids;
    check('the work went there, back, there again and home', moves.join(' ') === [`pm>${a}`, `${a}>${b}`, `${b}>${a}`, `${a}>${b}`, `${b}>pm`].join(' '), moves.join(' '));

    await page.keyboard.press('Escape');
    await page.waitForTimeout(2600);
    check('leaving brings the camera back', (await view()) === home, `${home} ${await view()}`);
    await shot('9-office-after');
    // an approval for a hand-over, over the office
    await page.evaluate(async (who) => { await window.engine.setRoutes([{ from: 'pm', to: who, approval: true }]); const { conversations } = await window.engine.state(); await window.engine.sendToPm(conversations[0].id, 'flow'); }, a);
    await page.waitForSelector('.doorway .card.ask');
    await page.waitForTimeout(500);
    await shot('10-asks-before');
    await page.locator('.doorway .card.ask .main').click();
    await untilState(page, (s) => s.tasks[2]?.status === 'accepted');
    check('after a yes the work goes on', true);
  } catch (error) { check(error.message.slice(0, 500), false); await shot('failed'); }
  check('no error in the window', problems.length === 0, problems.join('\n'));
  await app.close();
}
await Promise.all(['fa', 'en'].map(run));
process.exitCode = failed ? 1 : 0;
