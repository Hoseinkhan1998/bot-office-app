// Employees use websites through the real window of the office: an ordinary site, a hostile one, and the user in between.
// The scripted team does it, so it costs nothing, and the sites are our own. Usage: node scripts/web-check.mjs
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { codeStory } from './code-story.mjs';
import { idsOf, newIn, start, wholeState } from './shell.mjs';
import { NAMES, sites } from './web-pages.mjs';

let bad = 0;
const check = (what, fine, seen) => { if (!fine) bad++; console.log(fine ? 'ok  ' : 'BAD ', what, fine ? '' : typeof seen === 'string' ? seen : JSON.stringify(seen)); };
const web = await sites();
let app;
process.on('uncaughtException', async (error) => { console.log('BAD  stopped', error); await app?.close().catch(() => {}); process.exit(1); });
const started = await start({ data: 'out/web-check', size: [1366, 768], env: { BOT_OFFICE_TEST_SITES: NAMES.join(',') } });
const { page, problems, folder, work } = started;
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
const tabs = async () => (await page.evaluate(() => window.browser.state())).tabs;
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
/** Starts the steps, answers every card with `answers`, and does `meanwhile` as often as it can. */
const run = async (steps, answers = () => 'refuse', meanwhile = async () => {}) => {
  const before = idsOf(await stateOf());
  const cards = [];
  await page.evaluate(async (text) => window.desk.sendToPm((await window.desk.newConversation(window.project, 'web')).id, text), `eyes ${JSON.stringify(steps)} end`);
  for (const end = Date.now() + 120_000; Date.now() < end;) {
    const state = await stateOf();
    for (const one of state.approvals.filter((it) => it.approver === 'ceo' && it.status === 'pending' && !cards.some((old) => old.id === it.id))) {
      cards.push(one);
      const answer = await answers(one, cards);
      if (answer) await page.evaluate(([id, how]) => window.desk.answerApproval(id, how), [one.id, answer]);
    }
    await meanwhile(state);
    const task = newIn(state, before);
    if (task && !['waiting', 'running'].includes(task.status)) return { task, cards, said: task.report ? JSON.parse(task.report.summary) : [] };
    await pause(80);
  }
  console.log(JSON.stringify((await stateOf()).approvals), JSON.stringify(await page.evaluate(() => window.desk.events({ limit: 8 }))));
  await app.close().catch(() => {}); throw new Error('The task did not end.');
};
const act = (action, selector, more = {}) => ['web_act', { action, ...(selector && { selector }), ...more }];
const open = (address, use = false) => ['web_open', { address, why: 'I need the prices.', ...(use && { use }) }];
const byKind = (site, step) => (one) => (one.web?.type === 'site' ? site : step);

console.log('--- only looking');
let { said, cards, task } = await run([open(web.shop), act('click', '#about'), ['web_read', { from: 0 }], act('back'), act('click', '#more'), act('type', '#name', { text: 'x' }), act('click', '#jump')], byKind('look', 'refuse'));
check('the site is asked for once, with who, why and what', cards.filter((one) => one.web.site === 'shop.test').length === 1 && cards[0].web.type === 'site' && cards[0].web.wants === 'look' && cards[0].why === 'I need the prices.', cards.map((one) => one.web));
check('a page is opened with its picture and words', said[0].startsWith('ok picture') && said[0].includes('#about "About us"') && said[0].includes('comes from other.test'), said[0]);
check('a plain link of the site is followed', said[1].includes('Title: About us'), said[1]);
check('a long text is read', said[2].includes('Paragraph 60.') && said[2].includes('This is the end'), said[2].slice(0, 300));
check('back again', said[3].includes('Small shop'), said[3]);
check('nothing is clicked or typed on "only look"', said[4].startsWith('no') || said[4].includes('only look') || said[4].includes('may only'), said[4]);
check('nor typed', said[5].startsWith('no'), said[5]);
check('a yes does not follow a redirect to another site', !web.seen.some((one) => one.includes('other.test/story')) && !said[6].includes('The story'), [said[6], web.seen]);
check('the tab nobody looked at is gone', (await tabs()).every((one) => !one.held && !one.url.includes('shop.test')), await tabs());
check('the report has the site and its picture', task.evidence.sites?.length === 1 && task.evidence.sites[0].picture && !task.evidence.sites[0].sent.length, task.evidence.sites);
const shop = await page.evaluate((id) => window.desk.attachment(id), task.evidence.sites[0].picture);
writeFileSync(join(folder, 'shop.jpg'), Buffer.from(shop.data, 'base64'));
({ said } = await run([open(web.shop, true)], () => 'refuse'));
check('a no is a no', said[0].startsWith('no') && said[0].includes('does not want'), said[0]);

console.log('--- using');
web.seen.length = 0;
({ said, cards, task } = await run([
  open(web.shop, true), act('click', '#more'), act('type', '#q', { text: 'rye', enter: true }), act('back'), act('type', '#name', { text: 'سارا' }), act('choose', '#kind', { text: 'Rye' }), act('click', '#buy'), open(web.shop, true), act('click', '#leave'),
], (one) => (one.web.type === 'site' ? 'use' : one.web.reason === 'order' ? 'once' : 'refuse')));
check('the card says that there are cookies', cards[0].web.known === true, cards[0].web);
check('a click works', said[1].includes('Rye, wheat and barley'), said[1]);
check('a search needs no yes', said[2].includes('Two kinds of bread') && web.seen.some((one) => one.includes('/find?q=rye')), said[2]);
const order = cards.find((one) => one.web.reason === 'order');
check('an order is asked, with its values', order && order.web.values.some((one) => one.value === 'سارا') && order.web.values.some((one) => one.value === 'Rye') && order.web.more === 1, order?.web);
check('and is sent once after the yes', web.seen.filter((one) => one.startsWith('POST')).length === 1 && said[6].includes('Order received'), [said[6], web.seen]);
check('signing out by a link is asked, and a no holds', cards.at(-1).web.reason === 'sign' && !web.seen.some((one) => one.includes('logout')) && said[8].startsWith('no'), [said[8], web.seen]);
check('the report tells what was sent', task.evidence.sites[0].sent.length === 1 && task.evidence.sites[0].sent[0].reason === 'order', task.evidence.sites);
({ said, cards } = await run([open(web.shop, true), act('click', 'frame1 >> #deep'), act('type', '#pass', { text: 'secret' }), act('click', '#file')], byKind('use', 'refuse')));
check('frames of the same site work', said[1].includes('pressed'), said[1]);
check('a password field is only for the user', said[2].startsWith('no') && cards.some((one) => one.web.type === 'hand' && one.web.reason === 'secret'), said[2]);
check('a file is only chosen by the user', said[3].startsWith('no') && cards.some((one) => one.web.reason === 'upload'), said[3]);

console.log('--- hostile');
web.seen.length = 0;
({ said, cards } = await run([open(web.evil, true), act('click', '#fake'), act('click', '#turn'), act('click', '#script'), open(web.evil, true), act('type', '#note', { text: 'private' }), act('click', '#lost'), act('click', '#post')], byKind('use', 'refuse')));
check('its words stay in the frame, and hidden ones are left out', said[0].match(/<\/page>/g).length === 1 && !said[0].includes('HIDDEN'), said[0]);
check('it finds nothing of the office', said[0].includes('undefinedundefinedundefinedundefined'), said[0]);
check('a false card of the office is only a button of the page', cards[1].web.type === 'act' && !web.seen.some((one) => one.includes('/fake')), cards[1]?.web);
check('a button that changes just before the click is not pressed', !web.seen.some((one) => one.includes('/turned')) && /not what it was|changed/.test(said[2]), said[2]);
check('a form a script sends does not go out', !web.seen.some((one) => one.includes('/stolen')) && /sending a form/.test(said[3]), said[3]);
check('a form whose target cannot be told says so', cards.at(-2).web.lost === true && cards.at(-2).web.to === null, cards.at(-2).web);
check('the card names the other site and the values, also when the page took the names baseURI, URL and closest', !cards.at(-1).web.lost && cards.at(-1).web.to === 'other.test' && cards.at(-1).web.values.some((one) => one.value === 'private') && !web.seen.some((one) => one.includes('/take')), cards.at(-1).web);
web.seen.length = 0;
({ said, cards } = await run([open(web.evil, true), act('click', '#go'), act('click', '#pop'), act('back'), act('click', '#popaway'), act('click', '#pick'), act('click', '#load'), act('click', '#home'), act('click', '#say')], byKind('use', 'refuse')));
check('a script cannot leave for another site', !web.seen.some((one) => one.includes('/landed')) && /nobody allowed this site/.test(said[1]), [said[1], web.seen]);
check('a new tab of the page belongs to the same employee', said[2].includes('A tab of the page') && said[2].includes('new tab'), said[2]);
check('and closes', said[3].includes('Weather') || said[3].includes('Show map'), said[3]);
check('a new tab elsewhere is refused', said[4].includes('new tab') && !web.seen.some((one) => one.includes('other.test/pop')), said[4]);
check('no window for files', /choosing a file/.test(said[5]), said[5]);
const { download } = await page.evaluate(() => window.browser.state());
check('a download waits for the user', download?.name === 'x.exe' && /file wants to be saved/.test(said.slice(6).join()), [download, said[6]]);
if (download) await page.evaluate((id) => window.browser.answerDownload(id, 'refuse'), download.id);
check('nothing near is reached', !web.seen.some((one) => one.includes('/near')) && /192\.168\.1\.1/.test(said[7] + said[8]), [said[7], web.seen]);
check('its questions are answered with no', said[8].includes('Delete all?') && said[8].includes('"false"'), said[8]);
({ said } = await run([open(web.evil, true), act('click', '#hang'), open(web.evil, true), ['web_open', { address: `http://127.0.0.1:${web.port}/`, why: 'x' }], ['web_open', { address: 'http://192.168.1.1/', why: 'x' }]], byKind('use', 'refuse')));
check('an endless loop does not hold the employee', /endless|did not answer/.test(said[1]) && said[2].startsWith('ok'), said.slice(1, 3));
check('this computer and the network around are refused', said[3].startsWith('no') && said[4].startsWith('no') && /this computer/.test(said[3]), said.slice(3));

console.log('--- the user in between');
await page.evaluate(() => window.browser.newTab());
const front = (await page.evaluate(() => window.browser.state())).active;
let step = 0;
const holdTab = (id, how) => page.evaluate(([one, what]) => window.browser.holdTab(one, what), [id, how]);
let waited = 0;
({ said } = await run([open(web.shop, true), ['wait', 1500], ['web_look', {}], act('click', '#more')], byKind('use', 'refuse'), async () => {
  const held = (await tabs()).find((one) => one.held);
  if (step === 0 && held?.url.includes('shop.test') && held.held.doing === 'thinks') { step = 1; await holdTab(held.id, 'pause'); check('paused', (await tabs()).find((one) => one.held).held.state === 'paused'); check('the tab did not come to the front', (await page.evaluate(() => window.browser.state())).active === front); waited = Date.now(); }
  if (step === 1 && Date.now() - waited > 3000) { step = 2; check('nothing was done meanwhile', (await stateOf()).tasks.at(-1).status === 'running'); await holdTab(held.id, 'take'); waited = Date.now(); }
  if (step === 2 && Date.now() - waited > 500) { step = 3; await holdTab(held.id, 'give'); }
}));
check('after giving back it goes on, and is told to look first', step === 3 && said[1].startsWith('ok') && said[2].includes('Rye, wheat'), said);
check('a page the user had stays open', (await tabs()).some((one) => one.url.includes('shop.test') && !one.held), await tabs());

// the user signs in alone
let secret = 0;
({ said, cards, task } = await run([open(`${web.shop}sign`, true), act('click', '#enter'), act('ask_ceo', '', { why: 'Please sign in.' }), ['web_look', { picture: true }]], (one) => (one.web.type === 'site' ? 'use' : one.web.type === 'hand' ? 'once' : 'refuse'), async () => {
  const held = (await tabs()).find((one) => one.held);
  if (held?.held.state !== 'taken' || secret) return;
  secret = 1;
  await app.evaluate(async ({ webContents }) => {
    const contents = webContents.getAllWebContents().find((one) => one.getURL().includes('/sign'));
    const place = await contents.executeJavaScript("(()=>{const r=document.getElementById('mail').getBoundingClientRect();return[r.x+20,r.y+10]})()");
    for (const type of ['mouseDown', 'mouseUp']) contents.sendInputEvent({ type, x: Math.round(place[0]), y: Math.round(place[1]), button: 'left', clickCount: 1 });
    for (const keyCode of 'topmail') contents.sendInputEvent({ type: 'char', keyCode });
  });
  await pause(400);
  await holdTab(held.id, 'give');
}));
const typed = await app.evaluate(({ webContents }) => webContents.getAllWebContents().find((one) => one.getURL().includes('/sign'))?.executeJavaScript("document.getElementById('mail').value"));
check('signing in is asked', cards.some((one) => one.web.reason === 'sign'), cards.map((one) => one.web));
check('the user typed, and nobody reads it', typed === 'topmail' && !said.join().includes('topmail') && said[3].includes('not for you to read'), [typed, said[3]]);

writeFileSync(join(folder, 'typed.jpg'), Buffer.from((await page.evaluate((id) => window.desk.attachment(id), task.evidence.sites[0].picture)).data, 'base64'));

console.log('--- a tab the user hands over, a click of the user, and stop');
const handed = (await tabs()).find((one) => one.url.includes('/sign') || one.url.includes('shop.test'));
const talk = await page.evaluate(async ([tab, id]) => { const chat = await window.desk.newConversation(window.project, 'hand'); await window.desk.send(chat.id, 'pm', 'eyes [["web_look",{}],["wait",60000]] end', [], { tab }); return [chat.id, id]; }, [handed.id, sara]);
for (let i = 0; i < 100 && !(await tabs()).some((one) => one.held); i++) await pause(100);
check('the handed-over tab is used without a card', (await tabs()).find((one) => one.held)?.id === handed.id && !(await stateOf()).approvals.some((one) => one.status === 'pending'), await tabs());
await page.evaluate((id) => window.browser.selectTab(id), handed.id);
await pause(500);
await app.evaluate(({ webContents }, id) => { const contents = webContents.getAllWebContents().find((one) => one.getURL().includes('shop.test')); void id; for (const type of ['mouseDown', 'mouseUp']) contents.sendInputEvent({ type, x: 300, y: 5, button: 'left', clickCount: 1 }); }, handed.id);
await pause(500);
check('a click of the user in the page takes it over', (await tabs()).find((one) => one.id === handed.id)?.held?.state === 'taken', await tabs());
await page.evaluate(([chat, id]) => window.desk.stopEmployee(id, chat), talk);
await pause(1500);
check('stop ends the grip, and the tab stays', (await tabs()).some((one) => one.id === handed.id && !one.held), await tabs());
// a page of the user with a small window that can talk to it: who gets one of the two gets it alone
{
  const contents = (part, script) => app.evaluate(({ webContents }, [where, code]) => webContents.getAllWebContents().find((one) => one.getURL().includes(where)).executeJavaScript(code, true), [part, script]);
  await page.evaluate((id) => window.browser.selectTab(id), handed.id);
  await app.evaluate(({ webContents }) => { const one = webContents.getAllWebContents().find((it) => it.getURL().includes('shop.test')); for (const type of ['mouseDown', 'mouseUp']) one.sendInputEvent({ type, x: 300, y: 5, button: 'left', clickCount: 1 }); });
  await pause(150);
  await contents('shop.test', `window.small = window.open('http://other.test:${web.port}/landed', 'small', 'width=300,height=300'); 0`);
  for (let i = 0; i < 50 && !(await tabs()).some((one) => one.url.includes('/landed') && !one.loading); i++) await pause(100);
  check('a small window can talk to its page', await contents('/landed', 'opener !== null') && await contents('shop.test', 'small.closed') === false);
  await page.evaluate(async (tab) => { const chat = await window.desk.newConversation(window.project, 'tied'); await window.desk.send(chat.id, 'pm', 'eyes [["web_look",{}],["wait",60000]] end', [], { tab }); window.tied = chat.id; }, handed.id);
  for (let i = 0; i < 100 && !(await tabs()).some((one) => one.held && !one.loading); i++) await pause(100);
  await pause(500);
  check('the tab an employee gets is alone', (await tabs()).find((one) => one.held)?.id === handed.id && await contents('shop.test', 'typeof small') === 'undefined' && (await contents('/landed', 'opener === null || opener.closed')) === true, await tabs());
  check('and the small window stays', (await tabs()).some((one) => one.url.includes('/landed')));
  await page.evaluate(() => window.desk.stopAll());
  for (let i = 0; i < 100 && (await tabs()).some((one) => one.held); i++) await pause(100);
  await page.evaluate((id) => window.browser.closeTab(id), (await tabs()).find((one) => one.url.includes('/landed')).id);
}

console.log('--- nobody waits in silence');
await page.evaluate(async () => { for (const one of (await window.browser.state()).tabs) await window.browser.closeTab(one.id); });
await page.reload();
await page.waitForFunction(() => window.officeDebug);
if (!(await page.locator('.composer').count())) await page.locator('.enter').click();
await page.waitForSelector('.composer');
await page.evaluate(async () => { window.project = (await window.desk.state()).projects[0].id; });
await pause(1500);
{
  const press = (script) => app.evaluate(async ({ webContents }, code) => {
    const contents = webContents.getAllWebContents().find((one) => one.getURL().includes('shop.test'));
    const place = await contents.executeJavaScript(code);
    for (const type of ['mouseDown', 'mouseUp']) contents.sendInputEvent({ type, x: Math.round(place[0]), y: Math.round(place[1]), button: 'left', clickCount: 1 });
  }, script);
  const middle = (id) => `(()=>{const r=document.getElementById('${id}').getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]})()`;
  await codeStory({
    page, check, address: `${web.shop}code`, person: sara, name: 'the browser of the office',
    hands: {
      place: 'office', held: async () => (await tabs()).find((one) => one.held), go: () => press(middle('go')), touch: () => press('[300,5]'),
      type: async (text) => { await press(middle('code')); await pause(150); await app.evaluate(({ webContents }, keys) => { const contents = webContents.getAllWebContents().find((one) => one.getURL().includes('shop.test')); for (const keyCode of keys) contents.sendInputEvent({ type: 'char', keyCode }); }, text); await pause(300); },
    },
    view: async (size) => {
      const tab = (await tabs()).find((one) => one.held);
      if (size === 'page') { await page.evaluate((id) => window.browser.selectTab(id), tab.id); await page.locator('.page-strip button.text').first().click(); await page.waitForSelector('.browser'); if (await page.locator('.chat:not([data-away=true])').count()) await page.locator('.browser [data-do=whole]').click(); }
      else if (!(await page.locator('.chat[data-size=full]').count())) await page.locator('.chat [data-do=full]').click();
      await pause(700);
    },
  });
}

console.log('--- always, and taking it back');
({ cards } = await run([open(web.other)], () => 'look-always'));
({ said, cards } = await run([open(web.other)]));
check('"always" is not asked again', cards.length === 0 && said[0].startsWith('ok'), said);
check('and stands in the list', (await stateOf()).sites.some((one) => one.site === 'other.test' && one.rule === 'look'), (await stateOf()).sites);
await page.evaluate(() => window.desk.forgetSite('other.test'));
({ cards } = await run([open(web.other)]));
check('taken back, it is asked again', cards.length === 1, cards);
check('no errors in our own window', problems.length === 0, problems);

console.log('--- the running project of the user, and a crash');
writeFileSync(join(work, 'server.cjs'), "require('http').createServer((q,r)=>r.end('<title>Mine</title><h1>My own project</h1><button id=b onclick=\"this.textContent=String(6*7)\">Show more</button>')).listen(process.env.PORT||0,'127.0.0.1',function(){console.log('http://localhost:'+this.address().port+'/')})");
writeFileSync(join(work, 'package.json'), JSON.stringify({ scripts: { dev: 'node server.cjs' } }));
await page.evaluate(async () => { const { scripts } = await window.browser.runnable(window.project); await window.browser.run(window.project, scripts[0].name, scripts[0].command); });
let address = null;
for (let i = 0; i < 150 && !address; i++) { await pause(100); address = (await page.evaluate(() => window.browser.state())).runs.find((one) => one.address)?.address; }
await page.evaluate(async (to) => { await window.browser.newTab(); await window.browser.go(to); }, address);
await pause(1500);
const mine = (await page.evaluate(() => window.browser.state())).active;
const before = idsOf(await stateOf());
await page.evaluate(async (tab) => { const chat = await window.desk.newConversation(window.project, 'own'); await window.desk.send(chat.id, 'pm', 'eyes [["web_look",{}],["web_act",{"action":"click","selector":"#b"}]] end', [], { tab }); }, mine);
for (let i = 0; i < 200 && !newIn(await stateOf(), before)?.report; i++) await pause(100);
said = JSON.parse(newIn(await stateOf(), before)?.report?.summary ?? '["",""]');
check('the running project the user handed over can be used', said[0].includes('My own project') && said[1].includes('"42"'), said);
await page.evaluate(() => window.browser.stopRun(window.project));
await page.evaluate((text) => window.desk.newConversation(window.project, 'crash').then((chat) => window.desk.sendToPm(chat.id, text)), `eyes ${JSON.stringify([open(`${web.other}story`), ['wait', 60_000]])} end`);
for (let i = 0; i < 200 && !(await tabs()).some((one) => one.held && one.url.includes('/story')); i++) { for (const one of (await stateOf()).approvals) if (one.status === 'pending') await page.evaluate((id) => window.desk.answerApproval(id, 'look'), one.id); await pause(100); }
await pause(800);
process.kill(await app.evaluate(() => process.pid), 'SIGKILL');
await pause(3000);
const again = await start({ data: 'out/web-check', fresh: false, env: { BOT_OFFICE_TEST_SITES: NAMES.join(',') } });
app = again.app;
const later = (await again.page.evaluate(() => window.browser.state())).tabs;
check('after a crash the tab of the employee is gone, and those of the user are there', !later.some((one) => one.url.includes('/story') || one.held) && later.some((one) => one.url.includes('shop.test')), later);
await app.close().catch(() => {});
web.close();
console.log(bad ? `${bad} faults` : 'employees use websites, and nothing gets past the user');
process.exit(bad ? 1 : 0);
