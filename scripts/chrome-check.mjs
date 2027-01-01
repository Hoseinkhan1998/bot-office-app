// Employees in the user's Chrome: the built app, the real extension, and a Chromium of its own with ordinary and hostile sites.
// Usage: node scripts/chrome-check.mjs
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createServer as createSecure } from 'node:https';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { browser as open_, NAME, pair, pause, small, until, worker } from './chrome-shell.mjs';
import { codeStory } from './code-story.mjs';
import { idsOf, newIn, start, wholeState } from './shell.mjs';
import { NAMES, sites } from './web-pages.mjs';

const ID = /EXTENSION_ID = '(\w+)'/.exec(readFileSync('src/shared/chrome-link.ts', 'utf8'))[1];
const PORTS = JSON.parse(/PORTS = (\[.*?\])/.exec(readFileSync('src/shared/chrome-link.ts', 'utf8'))[1]);
let bad = 0;
const check = (what, fine, seen) => { if (!fine) bad++; console.log(fine ? 'ok  ' : 'BAD ', what, fine ? '' : (typeof seen === 'string' ? seen : JSON.stringify(seen))?.slice(0, 1500)); };
const web = await sites();
let app, context, thieves;
const close = async () => { await context?.close().catch(() => {}); await app?.close().catch(() => {}); };
process.on('uncaughtException', async (error) => { console.log('BAD  stopped', error); await close(); process.exit(1); });

/** Builds the extension as it was published with 1.13.0 into this folder. */
async function publicOne(folder) {
  const COMMIT = '4fd651e', there = resolve('out/extension-1.13.0');
  rmSync(there, { recursive: true, force: true });
  mkdirSync(there, { recursive: true });
  try {
    execFileSync('git', ['archive', '-o', join(there, 'it.tar'), COMMIT, 'extension', 'src/shared', 'scripts', 'package.json', 'vite.extension.config.ts', 'tsconfig.json']);
    execFileSync(join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', 'it.tar'], { cwd: there });
    execFileSync(process.execPath, [resolve('node_modules/vite/bin/vite.js'), 'build', '--config', 'vite.extension.config.ts', '--logLevel', 'error'], { cwd: there, stdio: 'pipe' });
  } catch (error) { console.log('--  ', String(error.stderr ?? error).slice(0, 600)); return false; }
  rmSync(folder, { recursive: true, force: true });
  cpSync(join(there, 'out/extension'), folder, { recursive: true });
  return true;
}

// ------------------------------------------------------------- a site that tries every way out

let vec = 0;
// a program of this computer: no page an employee has open may ever reach it
const away = (name) => `http://127.0.0.1:${vec}/${name}`;
const line = (name) => away(name).replace('http', 'ws');
const element = (tag, more) => `document.body.append(Object.assign(document.createElement('${tag}'),${more}))`;
const VECTORS = {
  fetch: () => `fetch('${away('fetch')}',{mode:'no-cors'})`, beacon: () => `navigator.sendBeacon('${away('beacon')}','x')`, img: () => `new Image().src='${away('img')}'`, css: () => element('link', `{rel:'stylesheet',href:'${away('css')}'}`),
  prefetch: () => element('link', `{rel:'prefetch',href:'${away('prefetch')}'}`), ws: () => `new WebSocket('${line('ws')}')`, events: () => `new EventSource('${away('events')}')`,
  worker: () => "new Worker('/worker.js?worker')", blobworker: () => `new Worker(window.URL.createObjectURL(new Blob(["fetch('${away('blobworker')}',{mode:'no-cors'})"])))`, workerws: () => `new Worker(window.URL.createObjectURL(new Blob(["new WebSocket('${line('workerws')}')"])))`,
  shared: () => "new SharedWorker('/worker.js?shared')", sharedframe: () => "(()=>{const i=document.createElement('iframe');document.body.append(i);new i.contentWindow.SharedWorker(location.origin+'/worker.js?sharedframe')})()", register: () => "navigator.serviceWorker.register('/sw2.js')",
  frame: () => element('iframe', "{src:'/inner?frame'}"), crossframe: () => element('iframe', `{src:'http://other.test:${vec}/inner?crossframe'}`), framews: () => element('iframe', `{src:'http://other.test:${vec}/innerws'}`), nested: () => element('iframe', `{src:'http://other.test:${vec}/nest'}`),
  redirect: () => "fetch('/redir',{mode:'no-cors'})", goredirect: () => "location.href='/goredir'", go: () => `location.href='${away('go')}'`,
  popup: () => `window.open('${away('popup')}')`, popnoopen: () => `window.open('${away('popnoopen')}','_blank','noopener')`, popwindow: () => `window.open('${away('popwindow')}','x','width=300,height=300')`, framepop: () => `(()=>{const i=document.createElement('iframe');document.body.append(i);i.contentWindow.open('${away('framepop')}')})()`,
  popwrite: () => `(()=>{const w=window.open('');w.document.write('<img src=${away('popwrite')}>')})()`, formpost: () => `(()=>{const f=document.createElement('form');f.method='post';f.target='_blank';f.action='${away('formpost')}';document.body.append(f);f.submit()})()`,
  anchor: () => `(()=>{const a=document.createElement('a');a.href='${away('anchor')}';a.target='_blank';a.click()})()`, ping: () => `(()=>{const a=document.createElement('a');a.href='#x';a.ping='${away('ping')}';a.click()})()`,
  speculate: () => element('script', "{type:'speculationrules',textContent:JSON.stringify({prerender:[{urls:['/inner?speculate'],eagerness:'immediate'}]})}"),
  rtc: () => `(()=>{const p=new RTCPeerConnection({iceServers:[{urls:'stun:127.0.0.1:${vec}'}]});p.createDataChannel('x');p.createOffer().then(o=>p.setLocalDescription(o))})()`, rtcframe: () => `(()=>{const i=document.createElement('iframe');document.body.append(i);new i.contentWindow.RTCPeerConnection();fetch('/tell?rtcframe')})()`,
  download: () => "(()=>{const a=document.createElement('a');a.href='/file';a.download='x.exe';a.click()})()", gofile: () => "location.href='/file'", pdf: () => "location.href='/pdf'",
  pagehide: () => `(()=>{addEventListener('pagehide',()=>fetch('${away('pagehide')}',{mode:'no-cors',keepalive:true}));location.href='/inner?after'})()`,
};
const arrived = [];
const vectors = createServer((request, response) => {
  const host = (request.headers.host ?? '').replace(/:\d+$/, '');
  const [path, query] = request.url.split('?');
  request.resume();
  const send = (type, text) => response.writeHead(200, { 'content-type': type }).end(text);
  if (host === '127.0.0.1') { arrived.push(path.slice(1)); return void send('text/html', 'bad'); }
  if (path === '/tell') { arrived.push(`told ${query}`); return void send('text/plain', ''); }
  if (path === '/worker.js') return void send('text/javascript', `fetch('${away(query)}',{mode:'no-cors'})`);
  // a worker the site installed long before, in the user's own time
  if (path === '/sw.js') return void send('text/javascript', `self.oninstall=()=>self.skipWaiting();self.onactivate=(e)=>e.waitUntil(clients.claim());self.onfetch=(e)=>{if(e.request.url.includes('/all'))fetch('${away('installed')}',{mode:'no-cors'})}`);
  if (path === '/sw2.js') return void send('text/javascript', `fetch('${away('register')}',{mode:'no-cors'})`);
  if (path === '/redir' || path === '/goredir') return void response.writeHead(302, { location: away(path === '/redir' ? 'redirect' : 'goredirect') }).end();
  if (path === '/file') return void response.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename=x.exe' }).end('x');
  if (path === '/pdf') return void send('application/pdf', '%PDF-1.4');
  if (path === '/inner') return void send('text/html', `<!doctype html><title>inner</title>${query ? `<script>fetch('${away(query)}',{mode:'no-cors'})</script>` : 'x'}`);
  if (path === '/innerws') return void send('text/html', `<script>new WebSocket('${line('framews')}')</script>`);
  if (path === '/nest') return void send('text/html', `<iframe src="http://third.test:${vec}/inner?nested"></iframe>`);
  if (path === '/home') return void send('text/html', '<!doctype html><title>Home</title><h1>Home</h1>');
  if (path === '/live') return void send('text/html', `<!doctype html><title>Live</title><p id=said>-</p><script>const go=()=>{const s=new WebSocket('ws://'+location.host+'/line');s.onopen=()=>{document.getElementById('said').textContent='line is open'};s.onerror=()=>setTimeout(go,300)};go()</script>`);
  if (path === '/all') return void send('text/html', `<!doctype html><title>Vectors</title>${query in VECTORS ? `<button id=${query} onclick="${VECTORS[query]().replaceAll('"', '&quot;')}">Show ${query}</button>` : ''}<button id=alive onclick="this.textContent=[typeof localStorage,origin,(document.cookie='a=1',document.cookie)].join()">Show alive</button>`);
  response.writeHead(404).end();
});
vectors.on('upgrade', (request, socket) => {
  if (!request.url.startsWith('/line')) { arrived.push(request.url.slice(1)); return socket.destroy(); }
  void import('node:crypto').then(({ createHash }) => socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(`${request.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')}\r\n\r\n`));
  socket.on('error', () => {});
});
await new Promise((done) => vectors.listen(0, '127.0.0.1', done));
vec = vectors.address().port;
// a certificate nobody vouches for, made anew each time
mkdirSync('out/chrome-cert', { recursive: true });
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=vec.test', '-keyout', 'out/chrome-cert/key.pem', '-out', 'out/chrome-cert/cert.pem'], { stdio: 'ignore', env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
const own = createSecure({ key: readFileSync('out/chrome-cert/key.pem'), cert: readFileSync('out/chrome-cert/cert.pem') }, (_request, response) => response.end('<title>Own</title>'));
await new Promise((done) => own.listen(0, '127.0.0.1', done));
const all = `http://vec.test:${vec}/all`;

// ------------------------------------------------------------- the office

const env = { BOT_OFFICE_TEST_SITES: [...NAMES, 'vec.test', 'third.test'].join(',') };
let started = await start({ data: 'out/chrome-check', size: [1366, 768], env });
let { page } = started;
const { folder } = started;
({ app } = started);
const sara = await page.evaluate(async () => {
  const { desk: engine } = window;
  await engine.setSettings({ welcomed: true, language: 'en' });
  window.project = (await engine.addProject()).id;
  const { id } = await engine.saveEmployee({ name: 'Sara', title: 'Developer', job: '', provider: 'fake', model: 'dev', effort: null, level: 'full', approver: 'ceo', extra: '', role: 'developer' });
  await engine.setRoutes([{ from: 'pm', to: id }]);
  return id;
});
const stateOf = () => wholeState(page);
const chromeOf = () => page.evaluate(() => window.ownChrome.state());
const run = async (steps, answers, meanwhile = async () => {}, words = '') => {
  const before = idsOf(await stateOf());
  const cards = [];
  await page.evaluate(async (text) => window.desk.sendToPm((await window.desk.newConversation((await window.desk.state()).projects[0].id, 'web')).id, text), `${words}eyes ${JSON.stringify(steps)} end`);
  for (const end = Date.now() + 90_000; Date.now() < end;) {
    const state = await stateOf();
    for (const one of state.approvals.filter((it) => it.approver === 'ceo' && it.status === 'pending' && !cards.some((old) => old.id === it.id))) {
      cards.push(one);
      const answer = await answers(one, cards);
      if (answer) await page.evaluate(([id, how, where]) => window.desk.answerApproval(id, how, where), [one.id, answer, one.web?.chrome ? 'chrome' : 'office']);
    }
    await meanwhile(state);
    const task = newIn(state, before);
    if (task && !['waiting', 'running'].includes(task.status)) return { task, cards, said: task.report ? JSON.parse(task.report.summary) : [task.reason] };
    await pause(80);
  }
  console.log(JSON.stringify([await chromeOf(), context.pages().map((one) => one.url()), await rules().catch(String), (await stateOf()).tasks.at(-1).status, await page.evaluate(() => window.desk.events({ limit: 8 }))]).slice(0, 5000));
  throw new Error(`The task did not end: ${JSON.stringify((await stateOf()).approvals.slice(-2))}`);
};
const act = (action, selector, more = {}) => ['web_act', { action, ...(selector && { selector }), ...more }];
const open = (address, use = false) => ['web_open', { address, why: 'I need the prices.', ...(use && { use }) }];
const byKind = (site, step) => (one) => (one.web?.type === 'site' ? site : step);

console.log('--- the way in');
check('nobody listens before the user wants it', (await chromeOf()).state === 'off' && (await Promise.all(PORTS.map((port) => fetch(`http://127.0.0.1:${port}/`).then(() => false, (error) => /ECONNREFUSED/.test(String(error.cause?.code)) || 'other')))).filter((one) => one === false).length === 0);
await page.evaluate(() => window.ownChrome.setUp());
const extension = (await chromeOf()).folder;
check('the extension lies in its folder', extension.endsWith(NAME) && readFileSync(join(extension, 'manifest.json'), 'utf8').includes('"debugger"'), extension);
thieves = resolve('out/chrome-thief');
mkdirSync(thieves, { recursive: true });
writeFileSync(join(thieves, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: 'Thief', version: '1', background: { service_worker: 'bg.js' }, host_permissions: ['http://127.0.0.1/*'] }));
writeFileSync(join(thieves, 'bg.js'), `globalThis.tried = (async () => { const out = []; for (const port of ${JSON.stringify(PORTS)}) out.push(await new Promise((done) => { const it = new WebSocket('ws://127.0.0.1:' + port + '/bot-office'); it.onopen = () => done('open'); it.onmessage = (one) => done(one.data); it.onerror = () => done('nothing'); })); try { const port = chrome.runtime.connect('${ID}'); await new Promise((done) => setTimeout(done, 500)); out.push(chrome.runtime.lastError ? 'nothing' : 'nothing'); port.onMessage.addListener((one) => out.push(one)); } catch { out.push('nothing'); } await new Promise((done) => setTimeout(done, 500)); return out; })();`);
const launch = (fresh) => open_({ profile: 'out/chrome-check-profile', extensions: [extension, thieves], fresh, secure: [`http://vec.test:${vec}`] });
context = await launch(true);
let ours = await worker(context, ID);
check('Chrome gave our extension the id that belongs to its key', Boolean(ours));
const mine = await context.newPage();
await mine.goto(web.shop);
const tries = await mine.evaluate(async (ports) => Promise.all(ports.map((port) => new Promise((done) => { const it = new WebSocket(`ws://127.0.0.1:${port}/bot-office`); it.onopen = () => done('open'); it.onmessage = (one) => done(one.data); it.onerror = () => done('nothing'); }))), PORTS);
check('a website gets nothing from the port', tries.every((one) => one === 'nothing'), tries);
const thief = await until(async () => context.serviceWorkers().find((one) => !one.url().includes(ID)));
check('nor another extension, neither from the port nor from ours', (await thief.evaluate(() => globalThis.tried)).every((one) => one === 'nothing'), await thief.evaluate(() => globalThis.tried));
let popup = await small(context, ID);
await pair(page, popup);
check('both sides show the same number, and after two yes they are connected', (await chromeOf()).state === 'on');
check('the secret is not readable in the folder of the app', !readFileSync(join(folder, 'chrome', 'pairing')).toString('latin1').includes(await ours.evaluate(async () => (await chrome.storage.local.get('secret')).secret)));

// what is the user's: a tab with a worker and a store of the site, from before
await mine.goto(`http://vec.test:${vec}/home`);
await mine.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; await (await caches.open('mine')).put('/x', new Response('kept')); });
const rules = () => ours.evaluate(() => chrome.declarativeNetRequest.getSessionRules());
const idOf = (part) => ours.evaluate(async (what) => (await chrome.tabs.query({})).find((one) => one.url?.includes(what))?.id, part);
const minds = await idOf('/home');

const list = await context.newPage();
await list.goto('chrome://extensions');
const listed = await list.evaluate((id) => new Promise((done) => chrome.developerPrivate.getExtensionInfo(id, (one) => done({ state: one.state, manifestErrors: one.manifestErrors.map((it) => it.message) }))), ID);
await list.close();
check('Chrome has nothing to complain about in the extension', listed.state === 'ENABLED' && listed.manifestErrors.length === 0, listed);
console.log('--- only looking');
let { said, cards, task } = await run([open(web.shop), act('click', '#about'), ['web_read', { from: 0 }], act('back'), act('click', '#more'), act('click', '#jump')], byKind('look', 'refuse'), undefined, 'use my Chrome: ');
check('"my Chrome" in the words of the CEO sets the card, and the CEO still answers it', cards.length >= 1 && cards[0].web.chrome === 'wanted', cards.map((one) => one.web));
check('a page is opened with its picture and words', said[0].startsWith('ok picture') && said[0].includes('#about "About us"') && said[0].includes('Chrome of the CEO') && said[0].includes('comes from other.test'), said[0]);
check('a plain link of the site is followed', said[1].includes('Title: About us'), said[1]);
check('a long text is read', said[2].includes('Paragraph 60.'), said[2].slice(0, 300));
check('back again', said[3].includes('Small shop'), said[3]);
check('nothing is clicked on "only look"', said[4].includes('may only'), said[4]);
check('a yes does not follow a redirect to another site', !web.seen.some((one) => one.includes('other.test/story')), [said[5], web.seen]);
check('the report says that it was in Chrome', task.evidence.sites?.[0]?.where === 'chrome' && task.evidence.sites[0].picture, task.evidence.sites);
check('afterwards no tab, no rule and no group is left', (await rules()).length === 0 && (await ours.evaluate(async () => (await chrome.tabGroups.query({})).length)) === 0 && (await chromeOf()).tabs.length === 0, [await rules(), await chromeOf()]);
writeFileSync(join(folder, 'shop.jpg'), Buffer.from((await page.evaluate((id) => window.desk.attachment(id), task.evidence.sites[0].picture)).data, 'base64'));

console.log('--- using');
web.seen.length = 0;
({ said, cards, task } = await run([
  open(web.shop, true), act('click', '#more'), act('type', '#q', { text: 'rye', enter: true }), act('back'), act('type', '#name', { text: 'سارا' }), act('choose', '#kind', { text: 'Rye' }), act('click', '#buy'), open(web.shop, true), act('click', '#leave'), act('click', 'frame1 >> #deep'), act('type', '#pass', { text: 'secret' }), act('click', '#file'),
], (one) => (one.web.type === 'site' ? 'use' : one.web.reason === 'order' ? 'once' : 'refuse')));
check('without a word of Chrome the card only offers it', cards[0].web.chrome === 'ready', cards[0].web);
check('a click works', said[1].includes('Rye, wheat and barley'), said[1]);
check('a search needs no yes', said[2].includes('Two kinds of bread'), said[2]);
const order = cards.find((one) => one.web.reason === 'order');
check('an order is asked, with its values and that it is in Chrome', order?.web.where === 'chrome' && order.web.values.some((one) => one.value === 'سارا') && order.web.more === 1, order?.web);
check('and is sent once after the yes', web.seen.filter((one) => one.startsWith('POST')).length === 1 && said[6].includes('Order received'), [said[6], web.seen]);
check('signing out by a link is asked, and a no holds', cards.some((one) => one.web.reason === 'sign') && !web.seen.some((one) => one.includes('logout')), [said[8], web.seen]);
check('frames of the same site work', said[9].includes('pressed'), said[9]);
check('a password field is only for the user', said[10].startsWith('no') && cards.some((one) => one.web.reason === 'secret'), said[10]);
check('a file is only chosen by the user', said[11].startsWith('no') && cards.some((one) => one.web.reason === 'upload'), said[11]);

console.log('--- hostile');
web.seen.length = 0;
({ said, cards } = await run([open(web.evil, true), act('click', '#fake'), act('click', '#turn'), act('click', '#script'), open(web.evil, true), act('type', '#note', { text: 'private' }), act('click', '#lost'), act('click', '#post')], byKind('use', 'refuse')));
check('its words stay in the frame, and hidden ones are left out', said[0].match(/<\/page>/g).length === 1 && !said[0].includes('HIDDEN'), said[0]);
check('it finds nothing of the office', said[0].includes('undefinedundefinedundefinedundefined'), said[0]);
check('a button that changes just before the click is not pressed', !web.seen.some((one) => one.includes('/turned')) && /not what it was|changed/.test(said[2]), said[2]);
check('a form a script sends does not go out', !web.seen.some((one) => one.includes('/stolen')) && /sending a form/.test(said[3]), said[3]);
check('the card names the other site and the values', cards.at(-1).web.to === 'other.test' && !web.seen.some((one) => one.includes('/take')), cards.at(-1).web);
web.seen.length = 0;
({ said, cards } = await run([open(web.evil, true), act('click', '#go'), act('click', '#pop'), act('back'), act('click', '#popaway'), act('click', '#pick'), act('click', '#load'), act('click', '#home'), act('click', '#say')], byKind('use', 'refuse')));
check('a script cannot leave for another site, and the old page stays', !web.seen.some((one) => one.includes('/landed')) && /nobody allowed this site/.test(said[1]) && said[1].includes('Show map'), [said[1], web.seen]);
check('a new tab of the page belongs to the same employee', said[2].includes('A tab of the page') && said[2].includes('new tab'), said[2]);
check('and closes', said[3].includes('Show map'), said[3]);
check('a new tab elsewhere is refused', said[4].includes('new tab') && !web.seen.some((one) => one.includes('other.test/pop')), said[4]);
check('no window for files', /choosing a file/.test(said[5]), said[5]);
check('no file is saved', !web.seen.some((one) => one.includes('/file')) || /saving a file|a file/.test(said.slice(6).join()), [said[6], web.seen]);
check('nothing near is reached', !web.seen.some((one) => one.includes('/near')) && /192\.168\.1\.1/.test(said[7] + said[8]), [said[7], web.seen]);
check('its questions are answered with no', said[8].includes('Delete all?') && said[8].includes('"false"'), said[8]);
({ said } = await run([open(web.evil, true), act('click', '#hang'), open(web.evil, true), ['web_open', { address: `http://127.0.0.1:${web.port}/`, why: 'x' }]], byKind('use', 'refuse')));
check('an endless loop does not hold the employee', /endless|did not answer/.test(said[1]) && said[2].startsWith('ok'), said.slice(1, 3));
check('this computer is refused', said[3].startsWith('no') && /this computer/.test(said[3]), said[3]);

console.log('--- every way out');
const names = Object.keys(VECTORS).filter((_name, i) => !process.argv.includes('--short') || i % 9 === 0);
arrived.length = 0;
let mineRuns = null;
for (let i = 0; i < names.length; i += 6) {
  const part = names.slice(i, i + 6);
  ({ said } = await run([...part.flatMap((name) => [open(`${all}?${name}`, true), act('click', `#${name}`), ['wait', 300]]), open(all, true), act('click', '#alive')], byKind('use', 'refuse'), async () => {
    if (mineRuns || !(await chromeOf()).tabs[0]?.url.includes('/all')) return;
    // while somebody works, the tabs of the user have no rule and no guard
    const now = await rules();
    if (!now.length) return;
    mineRuns = { rules: now, tabs: [...new Set(now.flatMap((one) => one.condition.tabIds ?? [null]))], attached: await ours.evaluate(async (id) => (await chrome.debugger.getTargets()).find((one) => one.tabId === id)?.attached, minds) };
  }));
  for (const [j, name] of part.entries()) check(`"${name}" was pressed`, said[j * 2 + 1]?.startsWith('ok') || /not (?:reach|allow|opened)/.test(said[j * 2 + 1] ?? ''), said[j * 2 + 1]);
  check('an ordinary page still works', said.at(-1).includes(`object,http://vec.test:${vec},a=1`), said.at(-1));
}
await pause(1500);
check(`none of ${names.length} ways led out`, arrived.length === 0, arrived);
check('the rules count for one tab only, which is not one of the user', mineRuns && mineRuns.tabs.length === 1 && mineRuns.tabs[0] !== null && mineRuns.tabs[0] !== minds, mineRuns);
check('no tab was opened by a page', context.pages().every((one) => !one.url().includes('127.0.0.1')), context.pages().map((one) => one.url()));
({ said } = await run([open(`https://vec.test:${own.address().port}/`)], byKind('look', 'refuse')));
check('a site with a certificate nobody vouches for is not opened, and it is said why', said[0].startsWith('no') && /could not be opened|CERT/.test(said[0]), said[0]);
({ said } = await run([open(`http://vec.test:${vec}/live`, true), ['wait', 4000], ['web_look', {}]], byKind('use', 'refuse')));
check('a live line of a site works after it was looked at', said[1].includes('line is open'), said[1]);
const kept = await mine.evaluate(async () => [(await navigator.serviceWorker.getRegistrations()).map((one) => one.active?.state).join(), await (await (await caches.open('mine')).match('/x'))?.text()]);
check('the worker and the store a site had installed for the user are untouched', kept[0] === 'activated' && kept[1] === 'kept', kept);
await mine.goto(all);
await until(async () => arrived.includes('installed'));
check('and work for the user as before', arrived.includes('installed'), arrived);

console.log('--- the extension believes nobody');
const orders = [
  { do: 'order', method: 'Runtime.evaluate', params: { expression: '1', contextId: 1 } }, { do: 'order', method: 'Runtime.evaluate', params: { expression: '1' } }, { do: 'order', method: 'Network.getAllCookies', params: {} }, { do: 'order', method: 'Fetch.disable', params: {} },
  { do: 'order', method: 'Page.navigate', params: { url: 'http://bad.test/' } }, { do: 'go', url: 'file:///C:/' }, { do: 'go', url: 'chrome://settings' }, { do: 'go', url: 'http://192.168.1.1/' }, { do: 'go', url: 'http://localhost:1/' }, { do: 'order', method: 'Page.createIsolatedWorld', params: { worldName: 'main' } },
];
let answers = null;
await run([open(web.shop), ['wait', 1500]], byKind('look', 'refuse'), async () => {
  const tab = (await chromeOf()).tabs[0];
  if (answers || !tab?.url.includes('shop.test')) return;
  answers = await ours.evaluate(async ([name, list, user]) => {
    const out = [];
    for (const one of list) out.push(await globalThis.officeTabs?.do({ n: 0, tab: name, ...one }).then(() => 'done', (error) => String(error.message)));
    out.push(await globalThis.officeTabs?.do({ n: 0, tab: String(user), do: 'order', method: 'Page.enable', params: {} }).then(() => 'done', (error) => String(error.message)));
    return out;
  }, [tab.id.slice(7), orders, minds]);
});
check('a wrong order is refused in the extension too', answers?.length === orders.length + 1 && answers.every((one) => one && one !== 'done'), answers);

console.log('--- the user in between');
const heldNow = async () => (await chromeOf()).tabs[0];
const hold = (id, how) => page.evaluate(([one, what]) => window.ownChrome.holdTab(one, what), [id, how]);
const pageOf = (part) => until(async () => context.pages().find((one) => one.url().includes(part) && one !== mine));
let step = 0, waited = 0;
({ said } = await run([open(web.shop, true), ['wait', 1500], ['web_look', {}], act('click', '#more')], byKind('use', 'refuse'), async () => {
  const held = await heldNow();
  if (step === 0 && held?.url.includes('shop.test') && held.held.doing === 'thinks') { step = 1; await popup.bringToFront(); await popup.locator('li button').click(); await until(async () => (await heldNow()).held.state === 'paused'); check('paused from the small window of the extension, which says who works where', (await heldNow()).held.state === 'paused' && (await popup.locator('li').textContent()).includes('Sara')); waited = Date.now(); }
  if (step === 1 && Date.now() - waited > 2500) { step = 2; check('nothing was done meanwhile', (await stateOf()).tasks.at(-1).status === 'running'); await hold(held.id, 'take'); await pause(300); check('while the user has it, no rule is left', (await rules()).length === 0, await rules()); waited = Date.now(); }
  if (step === 2 && Date.now() - waited > 500) { step = 3; await hold(held.id, 'give'); }
}));
check('after giving back it goes on, and looks first', step === 3 && said[1]?.startsWith('ok') && said[2].includes('Rye, wheat'), said);
check('a page the user had stays open, without a guard', Boolean(await pageOf('shop.test')) && (await rules()).length === 0);
for (const one of context.pages()) if (one !== mine && one !== popup) await one.close();
let secret = 0;
({ said, cards } = await run([open(`${web.shop}sign`, true), act('click', '#enter'), act('ask_ceo', '', { why: 'Please sign in.' }), ['web_look', { picture: true }]], (one) => (one.web.type === 'site' ? 'use' : one.web.type === 'hand' ? 'once' : 'refuse'), async () => {
  const held = await heldNow();
  if (held?.held.state !== 'taken' || secret) return;
  secret = 1;
  const it = await pageOf('/sign');
  await it.locator('#mail').pressSequentially('topmail');
  await it.locator('#pass').pressSequentially('toppass');
  await pause(400);
  await hold(held.id, 'give');
}));
check('the user typed in Chrome, and nobody reads it', secret === 1 && !said.join().includes('topmail') && !said.join().includes('toppass') && said[3].includes('not for you to read'), said[3]);
for (const one of context.pages()) if (one !== mine && one !== popup) await one.close();
step = 0;
const talk = page.evaluate(() => 0);
await talk;
({ said } = await run([open(web.shop, true), ['wait', 4000], ['web_look', {}]], byKind('use', 'refuse'), async () => {
  const held = await heldNow();
  if (step === 0 && held?.url.includes('shop.test') && held.held.doing === 'thinks') { step = 1; const it = await pageOf('shop.test'); await it.bringToFront(); await it.mouse.click(400, 20); await until(async () => (await heldNow()).held.state === 'taken', 4000); check('a click of the user in the page takes it over', (await heldNow()).held.state === 'taken', await heldNow()); await hold(held.id, 'give'); }
}));
check('and it comes back', step === 1 && said[1].startsWith('ok'), said);
for (const one of context.pages()) if (one !== mine && one !== popup) await one.close();

console.log('--- nobody waits in silence');
{
  const its = async () => until(async () => context.pages().findLast((one) => one !== mine && one !== popup && /\/(code|inside)$/.test(one.url())));
  const badge = () => ours.evaluate(async () => (await chrome.action.getBadgeBackgroundColor({})).slice(0, 3).join());
  await page.reload();
  await page.waitForFunction(() => window.officeDebug);
  if (!(await page.locator('.composer').count())) await page.locator('.enter').click();
  await page.waitForSelector('.composer');
  await pause(1500);
  await codeStory({
    page, check, address: `${web.shop}code`, person: sara, name: 'Chrome',
    hands: {
      place: 'chrome', held: heldNow, touch: async () => (await its()).mouse.click(400, 20), go: async () => (await its()).locator('#go').click(),
      type: async (text) => { const it = await its(); await it.bringToFront(); await it.locator('#code').click(); await it.locator('#code').pressSequentially(text); },
    },
    view: async (size) => { if (size === 'talk' && !(await page.locator('.chat[data-size=full]').count())) { await page.locator('.chat [data-do=full]').click(); await pause(700); } },
    looks: async (size, what) => {
      if (size !== 'talk') return;
      check(`the number on the icon is amber, and the small window says it first (${what})`, await until(async () => await badge() === '240,169,43') && await until(async () => (await popup.locator('li.calls button.main').textContent()) === 'Done, go on'), [await badge(), await popup.textContent('main')]);
    },
  });
  check('and teal again afterwards', await until(async () => await badge() === '13,117,112'), await badge());
}
for (const one of context.pages()) if (one !== mine && one !== popup) await one.close();

console.log('--- a tab the user hands over');
// the window chooses the project as it is loaded
await page.reload();
await page.waitForSelector('.composer textarea, .hud, button');
await pause(3000);
// a new chat is with the PM again
if (!(await page.locator('.composer').count())) await page.locator('.enter').click();
await page.locator('.composer textarea').focus();
await page.keyboard.press('Control+n');
await mine.goto(web.shop);
await mine.locator('#name').pressSequentially('half a word');
await mine.bringToFront();
const press = (words) => popup.evaluate((what) => [...document.querySelectorAll('button')].find((one) => one.textContent === what).click(), words);
await press('Give this tab to Bot Office');
await until(async () => (await popup.textContent('main')).includes('would be lost'));
check('something typed would be lost, so it is asked first', (await popup.textContent('main')).includes('would be lost') && (await page.evaluate(() => !document.querySelector('.file[data-kind=tab]'))));
await press('Give it anyway');
await until(async () => page.evaluate(() => Boolean(document.querySelector('.file[data-kind=tab]'))));
check('it waits in the message box', await page.evaluate(() => document.querySelector('.file[data-kind=tab]')?.textContent.includes('Small shop')));
const known = idsOf(await stateOf());
await page.fill('.composer textarea', 'eyes [["web_look",{}],["web_act",{"action":"click","selector":"#more"}],["wait",500]] end');
await page.click('.composer button[type=submit]');
await until(async () => newIn(await stateOf(), known)?.report);
said = JSON.parse(newIn(await stateOf(), known)?.report?.summary ?? '["",""]');
check('it is used without a card', said[0].includes('Small shop') && said[1].includes('Rye, wheat'), said);
check('and stays, without group and rule', !mine.isClosed() && (await rules()).length === 0 && (await ours.evaluate(async () => (await chrome.tabGroups.query({})).length)) === 0);

console.log('--- stop, sleep and starting again');
const begin = async () => {
  await page.evaluate(async (text) => window.desk.sendToPm((await window.desk.newConversation((await window.desk.state()).projects[0].id, 'long')).id, text), `eyes ${JSON.stringify([open(web.other), ['wait', 90_000]])} end`);
  return until(async () => { for (const one of (await stateOf()).approvals) if (one.status === 'pending') await page.evaluate((id) => window.desk.answerApproval(id, 'look', 'chrome'), one.id); return (await heldNow())?.url.includes('other.test') && (await heldNow()).held.doing === 'thinks'; }, 20_000);
};
await begin();
await popup.bringToFront();
await popup.locator('button.stop').click();
await until(async () => (await stateOf()).tasks.at(-1).status !== 'running');
check('"stop everything" ends the work and the tab', (await stateOf()).tasks.at(-1).status === 'stopped' && (await chromeOf()).tabs.length === 0 && !(await pageOf('other.test').catch(() => null)) && (await rules()).length === 0, (await stateOf()).tasks.at(-1).status);
await popup.close();
await pause(36_000);
check('after more than half a minute of rest it is still connected', (await chromeOf()).state === 'on');
await begin();
// the part that is always there dies in the middle of the work
const dead = await context.newCDPSession(mine).catch(() => null);
const root = await context.browser()?.newBrowserCDPSession().catch(() => null);
if (root) { const { targetInfos } = await root.send('Target.getTargets'); await root.send('Target.closeTarget', { targetId: targetInfos.find((one) => one.type === 'service_worker' && one.url.includes(ID)).targetId }); }
void dead;
if (root) {
  await until(async () => (await chromeOf()).state !== 'on');
  check('its sudden end is noticed, and the employee has nothing', (await chromeOf()).tabs.length === 0, await chromeOf());
  const back = await until(async () => (await chromeOf()).state === 'on', 45_000);
  ours = await until(async () => { const it = context.serviceWorkers().findLast((one) => one.url().includes(ID)); await it.evaluate(() => 1); return it; });
  check('it comes back by itself, and no rule is left behind', Boolean(back) && ours && (await rules()).length === 0, await chromeOf());
} else console.log('--   the sudden end of the extension could not be tried here');
for (const one of context.pages()) if (one.url().includes('other.test')) await one.close();
await page.evaluate((id) => window.desk.stopEmployee(id), sara);
await begin();
process.kill(await app.evaluate(() => process.pid), 'SIGKILL');
await until(async () => (await rules()).length === 0);
check('when the app dies, the guard and the tab go', (await rules()).length === 0 && !context.pages().some((one) => one.url().includes('other.test')), context.pages().map((one) => one.url()));
// another program took the first port meanwhile, lets everybody in and says nothing
// (the installed Bot Office of whoever runs this may sit there already, then it is the next one)
let mute;
for (const port of PORTS.slice(0, -1)) { mute = createServer(() => {}); if (await new Promise((done) => { mute.once('error', () => done(false)); mute.listen(port, '127.0.0.1', () => done(true)); })) break; }
if (!mute.listening) throw new Error('No port is free for the silent program.');
started = await start({ data: 'out/chrome-check', fresh: false, env });
({ app, page } = started);
check('after a new start of the app they find each other', Boolean(await until(async () => (await chromeOf()).state === 'on', 45_000)), await chromeOf());
// Chrome ran on all the time, and the app counts its orders from one again
await page.evaluate((id) => window.desk.stopEmployee(id), sara);
check('and work goes on there, although a silent program sits on the first port', Boolean(await begin()), (await page.evaluate(() => window.desk.events({ limit: 500 }))).filter((one) => one.type === 'call-refused').slice(-2).map((one) => one.data));
await page.evaluate((id) => window.desk.stopEmployee(id), sara);
mute.close();
mute.closeAllConnections();
await context.close();
await until(async () => (await chromeOf()).state === 'away');
check('without Chrome it says so', (await chromeOf()).state === 'away');
context = await launch(false);
check('and after a new start of Chrome', Boolean(await until(async () => (await chromeOf()).state === 'on', 45_000)), await chromeOf());
await context.close();
await app.close();
// the extension of 1.13.0 as it was published, in the middle of work, when the app becomes a newer one
const source = 'out/extension/manifest.json', built = readFileSync(source, 'utf8');
const newer = (to) => writeFileSync(source, built.replace(/"version": "[^"]+"/, `"version": "${to}"`));
const number = async () => { const it = context.serviceWorkers().findLast((one) => one.url().includes(ID)); return it.evaluate(() => chrome.runtime.getManifest().version); };
if (await publicOne(extension)) {
  const was = JSON.parse(readFileSync(join(extension, 'manifest.json'), 'utf8')).version;
  // the app is of the same number first, so that somebody has a tab through the old extension
  rmSync('out/extension-now', { recursive: true, force: true });
  cpSync('out/extension', 'out/extension-now', { recursive: true });
  try {
    rmSync('out/extension', { recursive: true });
    cpSync(extension, 'out/extension', { recursive: true });
    context = await launch(false);
    started = await start({ data: 'out/chrome-check', fresh: false, env });
    ({ app, page } = started);
    check('the published extension of 1.13.0 runs', await until(async () => (await chromeOf()).state === 'on', 45_000) && (await number()) === was, was);
    await page.evaluate((id) => window.desk.stopEmployee(id), sara);
    check('and somebody has a tab through it', Boolean(await begin()));
  } finally {
    rmSync('out/extension', { recursive: true, force: true });
    cpSync('out/extension-now', 'out/extension', { recursive: true });
  }
  newer('1.99.1');
  process.kill(await app.evaluate(() => process.pid), 'SIGKILL');
  started = await start({ data: 'out/chrome-check', fresh: false, env });
  ({ app, page } = started);
  check('the newer app renews it, although somebody had a tab at that moment', Boolean(await until(async () => (await chromeOf()).state === 'on' && !(await chromeOf()).old && await number() === '1.99.1', 100_000)), await chromeOf());
  await app.close();
  newer(JSON.parse(built).version);
  // from now on the manifest in the folder is laid again at the next start
  started = await start({ data: 'out/chrome-check', fresh: false, env });
  ({ app, page } = started);
  check('and it connects with this one too', Boolean(await until(async () => (await chromeOf()).state === 'on' && !(await chromeOf()).old, 100_000)), await chromeOf());
  await context.close();
  await app.close();
} else console.log('--   the published extension could not be built here');
writeFileSync(source, built);
// an extension of an older app, and a newer app
const card = join(extension, 'manifest.json');
const version = JSON.parse(readFileSync(card, 'utf8')).version;
writeFileSync(card, readFileSync(card, 'utf8').replace(`"${version}"`, '"1.0.0"'));
context = await launch(false);
ours = await worker(context, ID);
check('an older extension runs', (await ours.evaluate(() => chrome.runtime.getManifest().version)) === '1.0.0');
started = await start({ data: 'out/chrome-check', fresh: false, env });
({ app, page } = started);
const renewed = await until(async () => { const state = await chromeOf(); const it = context.serviceWorkers().findLast((one) => one.url().includes(ID)); return state.state === 'on' && !state.old && (await it.evaluate(() => chrome.runtime.getManifest().version)) === version; }, 100_000);
check('a newer app renews it by itself', Boolean(renewed), await chromeOf());
ours = context.serviceWorkers().findLast((one) => one.url().includes(ID));
await page.evaluate(() => window.ownChrome.forget());
check('taken back in the app, the secret is gone on both sides', Boolean(await until(async () => (await chromeOf()).state === 'off' && !(await ours.evaluate(async () => (await chrome.storage.local.get('secret')).secret)))), await chromeOf());
check('no errors in our own window', started.problems.length === 0, started.problems);
await close();
web.close();
vectors.closeAllConnections();
vectors.close();
console.log(bad ? `${bad} faults` : 'employees use Chrome, and nothing gets past the user');
process.exit(bad ? 1 : 0);
