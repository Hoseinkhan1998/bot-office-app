// Pictures of everything the user sees of windows that employees use: the switch, the steps in the chat, the card before money
// and the pointer. Only our own small window is used. Usage: node scripts/desktop-shots.mjs [folder]
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { faults } from './contrast.mjs';
import { act, AT, build, look, probe } from './desktop-check.mjs';
import { start } from './shell.mjs';

const out = resolve(process.argv[2] ?? 'out/desktop-shots');
mkdirSync(out, { recursive: true });
build();
let bad = 0;
const check = (what, fine, seen = '') => { if (!fine) bad++; console.log(fine ? 'ok  ' : 'BAD ', what, fine ? '' : JSON.stringify(seen)); };
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
for (const [language, theme] of [['en', 'light'], ['fa', 'dark']]) {
  const fa = language === 'fa', name = fa ? 'سارا' : 'Sara', tag = `${language}-${theme}`;
  const { app, page, problems } = await start({ data: `out/desktop-shots-${language}`, size: [1366, 800], theme, env: { BOT_OFFICE_ONLY_PROGRAM: 'OfficeProbe.exe' } });
  let small;
  const until = async (test) => { for (const end = Date.now() + 40_000; Date.now() < end; await pause(40)) { const found = await test(); if (found) return found; } throw new Error(`Not reached: ${test}`); };
  const shot = async (what) => {
    await pause(600);
    // the small arrow that folds the lines of a course is older than this and faint on purpose
    const weak = (await faults(page)).filter((one) => one !== 'sign 2.38 svg.icon in . ""');
    check(`${tag} ${what}: contrast`, weak.length === 0, weak.slice(0, 5));
    await page.screenshot({ path: join(out, `${what}-${tag}.png`) });
  };
  try {
    const id = await page.evaluate(async ([chosen, who]) => {
      const { desk: engine } = window;
      await engine.setSettings({ language: chosen, welcomed: true });
      await engine.addProject();
      const one = await engine.saveEmployee({ name: who, title: 'Developer', job: '', provider: 'fake', model: 'dev', effort: null, level: 'full', approver: 'ceo', extra: '', role: 'developer' });
      await engine.setRoutes([{ from: 'pm', to: one.id }]);
      return one.id;
    }, [language, name]);
    await page.reload();
    await page.waitForFunction(() => window.officeDebug, null, { timeout: 30_000 });
    await page.click('.enter');
    await page.click('.full-sign');
    await page.locator('.full-access .row button').first().click();
    const level = page.locator('select').filter({ has: page.locator('option[value="full"]') }), box = page.locator('[data-do=windows]');
    await level.selectOption('trusted');
    check(`${tag}: it is there only with full access`, await box.count() === 0);
    await level.selectOption('full');
    await page.click('[data-do="full-yes"]');
    await box.waitFor({ timeout: 10_000 });
    check(`${tag}: it is off at first`, !(await box.isChecked()));
    await box.check();
    await box.evaluate((one) => one.closest('div').scrollIntoView({ block: 'end' }));
    await shot('1-switch');
    await page.locator('button.main', { hasText: fa ? 'ذخیره' : 'Save' }).first().click();
    await until(() => page.evaluate(async (person) => (await window.desk.state()).employees.find((one) => one.id === person).windows === true, id));
    // on top for a few seconds so that the pointer has something to point at, still without the focus
    small = await probe(60, { front: true });
    const focused = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
    await page.locator('.composer textarea').fill(`eyes ${JSON.stringify([look(small.id, { picture: true }), act('write', AT.name, 'سارا علی'), ['wait', 900], act('press', AT.save), ['wait', 2500], act('press', AT.pay)])} end`);
    await page.keyboard.press('Enter');
    await until(() => app.evaluate(({ BrowserWindow }, before) => BrowserWindow.getAllWindows().length > before, focused));
    // on its way to the button, which the chat says at the same moment
    await page.locator('.course .act', { hasText: 'Save' }).waitFor({ timeout: 20_000 });
    await pause(700);
    const glass = await app.evaluate(async ({ BrowserWindow }) => {
      const one = BrowserWindow.getAllWindows().find((it) => it.webContents.getURL().startsWith('data:'));
      const image = await one.webContents.capturePage();
      return { data: image.toPNG().toString('base64'), ...image.getSize(), focus: one.isFocused(), secret: one.isContentProtected(), bounds: one.getBounds() };
    });
    check(`${tag}: the pointer takes no focus and is in no picture`, !glass.focus && glass.secret, [glass.focus, glass.secret]);
    writeFileSync(join(out, 'glass.png'), Buffer.from(glass.data, 'base64'));
    const answer = JSON.parse(execFileSync(resolve('out/desktop/agent-desktop.exe'), ['screenshot', '--window-id', small.id], { encoding: 'utf8', maxBuffer: 80_000_000, windowsHide: true, env: { ...process.env, AGENT_DESKTOP_HOME: join(process.env.LOCALAPPDATA, 'Temp', `bo-check-${process.pid}`) } }));
    writeFileSync(join(out, 'small.png'), Buffer.from(answer.data.data, 'base64'));
    // the pointer is in no picture, so the two are laid over each other here
    const side = Math.round((glass.bounds.width - answer.data.width) / 2);
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', join(out, 'small.png'), '-i', join(out, 'glass.png'), '-filter_complex', `[0]pad=${glass.bounds.width}:${glass.bounds.height}:${side}:0:color=0x808080[a];[1]scale=${glass.bounds.width}:${glass.bounds.height}[b];[a][b]overlay`, '-frames:v', '1', join(out, `4-pointer-${tag}.png`)]);
    await page.waitForSelector('.web-ask', { timeout: 20_000 });
    await shot('3-pay-card');
    await page.locator('.web-ask button.main').click();
    const seen = await until(() => page.evaluate(async () => { const all = (await window.desk.tasks()); return all.length && !['waiting', 'running'].includes(all.at(-1).status) && all.at(-1).report; }));
    check(`${tag}: everything was done`, JSON.parse(seen.summary).every((one) => one.startsWith('ok')), seen.summary);
    await pause(1500);
    await page.locator('summary', { hasText: fa ? 'روند کار' : 'How it went' }).first().click();
    await pause(500);
    for (const one of await page.locator('.course .act summary').all()) await one.click();
    await shot('2-steps');
    const left = await until(async () => (await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)) === focused);
    check(`${tag}: the pointer goes by itself`, left);
    check(`${tag}: no errors`, problems.length === 0, problems);
  } catch (error) { bad++; console.log('BAD  stopped', tag, error); await page.screenshot({ path: join(out, `stopped-${tag}.png`) }); } finally { small?.end(); await app.close(); }
}
console.log(bad ? `${bad} BAD` : 'all ok');
process.exit(bad ? 1 : 0);
