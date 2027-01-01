// An employee sees and uses a window of this computer: a small one of our own, behind all others, that closes by itself. The
// scripted team does it. No window of the user is looked at or touched, the mouse and the focus stay where they are, and the
// one picture of a whole screen is only measured and never kept. Usage: node scripts/desktop-check.mjs
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { idsOf, newIn, start, wholeState } from './shell.mjs';

const ps = (text) => execFileSync('powershell.exe', ['-NoProfile', '-Command', text], { encoding: 'utf8', windowsHide: true }).trim();
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const probeFile = resolve('out/checks/OfficeProbe.exe');

/** Builds the small window with the compiler every Windows has. */
export function build() {
  mkdirSync('out/checks', { recursive: true });
  execFileSync(join(process.env.SystemRoot, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'), ['/nologo', '/target:winexe', `/out:${probeFile}`, resolve('scripts/desktop-probe.cs')], { windowsHide: true });
}
/** Opens one and gives its id, as agent-desktop calls it. */
export async function probe(seconds = 60, { at: [left, top] = [60, 60], front = false } = {}) {
  const child = spawn(probeFile, [String(seconds), String(left), String(top), ...(front ? ['front'] : [])], { stdio: 'ignore' });
  for (let i = 0; i < 40; i++) {
    await pause(250);
    const handle = Number(ps(`(Get-Process -Id ${child.pid} -ErrorAction SilentlyContinue).MainWindowHandle`));
    if (handle) return { id: `w-${handle}`, pid: child.pid, end: () => child.kill() };
  }
  throw new Error('The small window did not open.');
}
/** In the order in which they stand in the window. */
export const AT = { name: 1, password: 2, code: 3, save: 4, pay: 5, news: 6, cities: 7, city3: 10, colour: 38, express: 41 };

export async function team(page, { windows = true } = {}) {
  return page.evaluate(async (on) => {
    const { desk: engine } = window;
    await engine.setSettings({ welcomed: true, language: 'en' });
    window.project = (await engine.addProject()).id;
    const person = { name: 'Sara', title: 'Developer', job: '', provider: 'fake', model: 'dev', effort: null, level: 'full', agreed: true, approver: 'ceo', extra: '', role: 'developer' };
    const { id } = await engine.saveEmployee({ ...person, ...(on && { windows: true }) });
    window.sara = { ...person, id };
    await engine.setRoutes([{ from: 'pm', to: id }]);
    return id;
  }, windows);
}
/** Starts the steps, answers every card with `answers`, and does `meanwhile` as often as it can. */
export async function run(page, steps, answers = () => 'refuse', meanwhile = async () => {}) {
  const before = idsOf(await wholeState(page)), cards = [];
  await page.evaluate(async (text) => window.desk.sendToPm((await window.desk.newConversation(window.project, 'windows')).id, text), `eyes ${JSON.stringify(steps)} end`);
  for (const end = Date.now() + 90_000; Date.now() < end;) {
    const state = await wholeState(page);
    for (const one of state.approvals.filter((it) => it.approver === 'ceo' && it.status === 'pending' && !cards.some((old) => old.id === it.id))) {
      cards.push(one);
      const answer = await answers(one, cards);
      if (answer) await page.evaluate(([id, how]) => window.desk.answerApproval(id, how), [one.id, answer]);
    }
    const task = newIn(state, before);
    if (task) await meanwhile(task);
    if (task && !['waiting', 'running'].includes(task.status)) return { task, cards, said: task.report ? JSON.parse(task.report.summary) : [] };
    await pause(60);
  }
  const { tasks, approvals } = await wholeState(page), last = tasks.at(-1);
  throw new Error(`The task did not end: ${JSON.stringify([last?.status, last?.reason, approvals.map((one) => [one.status, one.kind, one.what])]).slice(0, 800)}`);
}
export const look = (window, more = {}) => ['desktop_look', { window, ...more }];
export const act = (action, element, text) => ['desktop_act', { action, ...(element && { element }), ...(text !== undefined && { text }) }];

if (process.argv[1]?.endsWith('desktop-check.mjs')) {
  let bad = 0, app, small;
  const check = (what, fine, seen) => { if (!fine) bad++; console.log(fine ? 'ok  ' : 'BAD ', what, fine ? '' : typeof seen === 'string' ? seen : JSON.stringify(seen)); };
  process.on('uncaughtException', async (error) => { console.log('BAD  stopped', error); small?.end(); await app?.close().catch(() => {}); process.exit(1); });
  const front = () => ps("Add-Type -Name F -Namespace W -MemberDefinition '[DllImport(\"user32.dll\")] public static extern IntPtr GetForegroundWindow();'; [W.F]::GetForegroundWindow()");
  build();
  const started = await start({ data: 'out/desktop-check', size: [1366, 768], env: { BOT_OFFICE_ONLY_PROGRAM: 'OfficeProbe.exe' } });
  const { page, problems, folder } = started;
  ({ app } = started);
  const home = join(folder, 'desktop');
  await team(page);
  small = await probe(200);

  console.log('--- the small window, behind all others');
  const first = front();
  let { said, cards } = await run(page, [
    look(small.id, { picture: true }), act('write', AT.name, 'سارا علی'), act('press', AT.save), act('tick', AT.news), act('choose', AT.city3), act('choose', AT.colour, 'Blue'), act('scroll', AT.cities, 'down'),
    act('write', AT.password, 'x'), act('write', AT.code, 'x'), look(small.id), look(small.id, { within: AT.cities }),
  ]);
  check('it is seen with a picture and its elements', said[0].startsWith('ok picture') && said[0].includes(`${AT.save} button "Save"`) && said[0].includes('OfficeProbe.exe'), said[0]);
  check('the password does not come out', !said.join().includes('hidden-word') && said[0].includes(`${AT.password} textfield (secret`), said[0]);
  check('Persian is written, and the answer says so', said[1].includes('"سارا علی"'), said[1]);
  check('a button is pressed without a second look', said[2].startsWith('ok') && said[2].includes('Saved سارا علی'), said[2]);
  check('a box is ticked', said[3].startsWith('ok') && said[3].includes('checked'), said[3]);
  check('an entry of a list is chosen', said[4].startsWith('ok'), said[4]);
  check('and one of a box', said[5].startsWith('ok'), said[5]);
  check('a list is scrolled', said[6].startsWith('ok'), said[6]);
  check('nobody writes a password or a code', said[7].startsWith('no Passwords') && said[8].startsWith('no Passwords'), said.slice(7, 9));
  check('a part can be looked at', said[10].includes('City 30') && !said[10].includes('"Save"'), said[10]);
  check('nothing was asked', cards.length === 0, cards);
  // the user may well have changed windows meanwhile; what counts is that neither of ours came to the front
  const second = front();
  check('the focus did not come to us', second === first || ![small.pid, app.process().pid].includes(Number(ps(`(Get-Process | Where-Object { $_.MainWindowHandle -eq ${second} } | Select-Object -First 1).Id`))), [first, second]);
  check('what the program wrote down is gone', existsSync(home) && readdirSync(home).length === 0, existsSync(home) ? readdirSync(home) : 'no folder');

  ({ said } = await run(page, [look(small.id), act('press', AT.news), act('press', AT.news), act('press', AT.express)]));
  console.log(said[0].split('\n').filter((one) => /radio|Newsletter/i.test(one)).join('\n'));
  check('a box is pressed off and on again', said[1].startsWith('ok') && said[1].includes('- 6 checkbox "Newsletter" [checked') && said[2].includes('+ 6 checkbox "Newsletter" [checked'), said.slice(1, 3));
  check('a round one is pressed', said[3].startsWith('ok') && said[3].includes('Express chosen'), said[3]);

  console.log('--- money');
  ({ said, cards } = await run(page, [look(small.id), act('press', AT.pay), act('press', AT.pay)], (_one, all) => (all.length === 1 ? 'refuse' : 'once')));
  check('paying comes to the CEO with the name of the window', cards.length === 2 && cards[0].web.reason === 'pay' && cards[0].web.site === 'Office probe' && cards[0].web.window === 'OfficeProbe.exe', cards);
  check('a no holds, a yes is done once', said[1].startsWith('no') && said[2].startsWith('ok') && said[2].includes('Paid'), said);

  console.log('--- the office itself, and a whole screen');
  const ours = await app.evaluate(({ BrowserWindow }) => `w-${BrowserWindow.getAllWindows()[0].getNativeWindowHandle().readUInt32LE(0)}`);
  ({ said } = await run(page, [look(ours), ['desktop_list', {}]]));
  check('its window is closed to everybody', said[0].startsWith('no') && /office itself|no such window/.test(said[0]), said[0]);
  // the list names the windows of the user: it is looked through here and written down nowhere
  check('the list has the small window and no title of the office', said[1].includes('"Office probe" OfficeProbe.exe') && !said[1].includes('"Bot Office"'), 'not shown, because it names the windows of the user');

  // a red sheet of this check stands for the office. The picture stays in memory, and only how red that place is comes out of it
  const red = async (hidden) => {
    await app.evaluate(async ({ BrowserWindow }, secret) => {
      const sheet = globalThis.sheet ??= new BrowserWindow({ x: 40, y: 40, width: 160, height: 90, frame: false, focusable: false, skipTaskbar: true, alwaysOnTop: true, show: false, backgroundColor: '#ff0000' });
      sheet.setContentProtection(secret); sheet.showInactive();
      await new Promise((done) => setTimeout(done, 400));
    }, hidden);
    const own = join(process.env.LOCALAPPDATA, 'Temp', `bo-check-${process.pid}`);
    const answer = JSON.parse(execFileSync(resolve('out/desktop/agent-desktop.exe'), ['screenshot', '--screen', '0'], { encoding: 'utf8', maxBuffer: 80_000_000, windowsHide: true, env: { ...process.env, AGENT_DESKTOP_HOME: own } }));
    return app.evaluate(({ nativeImage }, data) => { const image = nativeImage.createFromBuffer(Buffer.from(data, 'base64')); const { width } = image.getSize(), dots = image.toBitmap(); const at = (80 * width + 100) * 4; return [width, dots[at + 2] > 240 && dots[at + 1] < 20 && dots[at] < 20]; }, answer.data.data);
  };
  const plain = await red(false), secret = await red(true);
  await app.evaluate(() => globalThis.sheet.destroy());
  check('a window of ours is left out of the picture of a screen', plain[0] > 600 && plain[1] === true && secret[1] === false, [plain, secret]);
  ({ said } = await run(page, [['desktop_look', { screen: 0 }]]));
  check('an employee gets such a picture, and afterwards our window is as before', said[0].startsWith('ok picture') && !(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isContentProtected())), 'not shown');

  console.log('--- switched off, stopped, closed');
  let once = false;
  ({ said } = await run(page, [look(small.id), ['wait', 1500], look(small.id)], undefined, async (task) => {
    if (once || task.status !== 'running') return;
    once = true;
    await pause(1200);
    await page.evaluate(() => window.desk.saveEmployee({ ...window.sara, windows: false }));
  }));
  check('switched off in the middle counts at once', said.at(-1).startsWith('no') && said.at(-1).includes('did not switch on'), said);
  await page.evaluate(() => window.desk.saveEmployee({ ...window.sara, windows: true }));
  once = false;
  const { task } = await run(page, [look(small.id), ['wait', 30_000], act('press', AT.save)], undefined, async (it) => {
    if (once || it.status !== 'running') return;
    once = true;
    await pause(1500);
    await page.evaluate(() => window.desk.stopAll());
  });
  check('stop ends it', task.status === 'stopped', [task.status, task.report]);
  check('and leaves nothing behind', readdirSync(home).length === 0, readdirSync(home));
  once = false;
  let last;
  ({ said, task: last } = await run(page, [look(small.id), ['wait', 2500], act('press', AT.save)], undefined, async (it) => {
    if (once || it.status !== 'running') return;
    once = true;
    await pause(1500);
    small.end();
  }));
  check('a window that closed between look and act is said plainly', said.at(-1).startsWith('no') && said.at(-1).includes('no such window'), [said, last.status, last.report, last.cause]);

  check('no errors in the window', problems.length === 0, problems);
  await app.close();
  console.log(bad ? `${bad} BAD` : 'all ok');
  process.exit(bad ? 1 : 0);
}
