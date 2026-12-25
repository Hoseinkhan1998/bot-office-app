// The sample in the finished app. Usage: npm run dist, then node scripts/sample-packaged.mjs
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { open, processesOf, ps, wait } from './packaged.mjs';
import { dayIsOver, samples, until } from './sample-check.mjs';
import { playground } from './playground.mjs';

const APP = resolve('release/win-unpacked');
const DATA = playground(`sample-${Date.now()}`);
const check = (name, good) => { console.log(`${good ? 'ok  ' : 'FAIL'} ${name}`); if (!good) process.exitCode = 1; };
const own = () => processesOf(APP).filter((one) => one.line.includes('--sample=') && !one.line.includes('--type='));
const before = samples();
/** Asked from Windows: a debugger makes every page believe that it can be seen. */
const seen = (id) => ps(`(Get-Process -Id ${id}).MainWindowHandle`) !== '0';

// from the first window, as a visitor does it; every switch for developers is set and must do nothing
const office = await open(APP, join(DATA, 'office'), { env: { BOT_OFFICE_DEBUG: '1', BOT_OFFICE_SIMULATED: '1', BOT_OFFICE_DEMO: '1', BOT_OFFICE_SAMPLE_PORT: '9555' } });
await office.page.waitForSelector('dialog .sample-day');
await office.page.waitForTimeout(6000);
await office.page.screenshot({ path: 'out/sample/packaged-first.png' });
const was = JSON.stringify(await office.page.evaluate(() => window.engine.state()));
await office.page.click('.sample-day button');
for (let i = 0; i < 60 && !own().length; i++) await wait(250);
await wait(4000);
const [child] = own();
check('a second program runs, without a way in for others', Boolean(child) && !child.line.includes('remote-debugging'));
check('the office has stepped back, and the sample is seen', !seen(office.child.pid) && seen(child.id));
execFileSync('taskkill', ['/pid', String(child.id)], { stdio: 'ignore' });
for (let i = 0; i < 60 && own().length; i++) await wait(250);
await wait(2500);
check('the office is back when the window of the sample is closed', seen(office.child.pid));
check('its folder is gone', samples().every((one) => before.includes(one)));
check('the office is unchanged and at its first window', JSON.stringify(await office.page.evaluate(() => window.engine.state())) === was && await office.page.locator('dialog .steps').count() === 1);
await office.close();

// the whole day, watched
for (const language of ['en', 'fa']) {
  const one = await open(APP, join(DATA, `sample-${language}`), { args: [`--sample=${language}`], size: [1600, 900] });
  const state = await until(one.page, dayIsOver);
  check(`the day goes from start to end by itself (${language})`, state.tasks.some((task) => task.returns === 1) && state.employees.every((person) => person.provider === 'fake'));
  await one.page.waitForTimeout(1200);
  await one.page.screenshot({ path: `out/sample/packaged-${language}.png` });
  check('no tool was started', processesOf(APP).every((each) => /Bot Office\.exe/i.test(each.name)));
  check(`no errors ${JSON.stringify(one.problems)}`, one.problems.length === 0);
  const gone = one.gone;
  await one.page.click('.simulated.sample button').catch(() => {});
  await Promise.race([gone, wait(8000)]);
  check('"Leave the sample" ends it', one.child.exitCode !== null);
}
// started by hand, so there was no office to throw their folders away
for (const name of samples().filter((one) => !before.includes(one))) rmSync(join(tmpdir(), name), { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
