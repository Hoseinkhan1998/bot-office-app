// The mouse of an employee in a page: whether its tip is where the click lands, that it goes when it should, costs no time when nobody
// looks, and that no page profits from it. Pictures of it too. The scripted team does it, and the sites are our own.
// Usage: node scripts/pointer-check.mjs [office|chrome] [folder for pictures] [only a part]
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { browser as chromium, pair, small, until, worker } from './chrome-shell.mjs';
import { idsOf, newIn, start, wholeState } from './shell.mjs';

const [where = 'office', out = `out/pointer-check/${where}`, only = ''] = process.argv.slice(2);
const inChrome = where === 'chrome';
mkdirSync(out, { recursive: true });
let bad = 0;
const check = (what, fine, seen = '') => { if (!fine) bad++; console.log(fine ? 'ok  ' : 'BAD ', what, fine ? '' : JSON.stringify(seen)?.slice(0, 900)); };
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

// ------------------------------------------------------------- the pages

// Every page writes down where the real mouse was and what of ours it can find out.
const EARS = `<script>
var moves=[],clicks=[],found=[];addEventListener('mousemove',(e)=>moves.push([e.clientX,e.clientY,performance.now()]),true);
addEventListener('click',(e)=>clicks.push([e.clientX,e.clientY,e.target.id]),true);
new MutationObserver((all)=>{for(const m of all)for(const n of m.addedNodes)if(n.parentElement===document.documentElement&&!/^(HEAD|BODY)$/.test(n.tagName))found.push(n)}).observe(document.documentElement,{childList:true});
</script>`;
const style = (dark) => `<meta charset=utf-8><meta name=viewport content="width=device-width"><style>body{margin:0;font:16px "Segoe UI",Tahoma,sans-serif;background:${dark ? '#0c0f14' : '#fff'};color:${dark ? '#dde3ea' : '#223'}}header{background:${dark ? '#161c26' : '#17324d'};color:#fff;padding:16px 26px}h1{margin:0;font-size:22px}main{padding:22px 26px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}section{border:1px solid #8886;border-radius:12px;padding:16px}button,input,select{font:inherit;padding:8px 12px;border-radius:8px;border:1px solid #8889;background:${dark ? '#202938' : '#f3f5f8'};color:inherit}.pic{height:110px;border-radius:8px;background:linear-gradient(120deg,#e7a64c,#b24b3a 55%,#3a6f8f)}</style>`;
const shop = (dark, fa) => `<title>Shop</title>${style(dark)}${EARS}<body dir=${fa ? 'rtl' : 'ltr'}><header><h1>${fa ? 'نانوایی کوچک' : 'Small bakery'}</h1></header><main>
${Array.from({ length: 9 }, (_, i) => `<section><div class=pic></div><h3>${fa ? 'نان شمارهٔ' : 'Bread no.'} ${i + 1}</h3><p>${fa ? 'هر روز صبح تازه از تنور.' : 'Fresh from the oven every morning.'}</p><button id=b${i} onclick="this.textContent='${fa ? 'در سبد' : 'In the basket'}'">${fa ? 'نشان بده' : 'Show more'}</button></section>`).join('')}
<section><label>${fa ? 'جست‌وجو' : 'Search'} <input id=q type=search name=q></label></section></main>`;
const PAGES = {
  '/': shop(false, false), '/fa': shop(false, true), '/dark': shop(true, false), '/dark-fa': shop(true, true),
  '/plain': `<title>Plain</title>${EARS}<style>body{margin:0;height:3000px}button{position:absolute;width:91px;height:33px}</style><button id=a style="left:33px;top:47px">Show A</button><button id=b style="left:601.5px;top:333.25px">Show B</button><button id=c style="left:400px;top:2200px">Show C</button><iframe id=f src=/inner style="position:absolute;left:120px;top:420px;width:300px;height:120px;border:7px solid #ccc"></iframe>`,
  '/inner': `${EARS}<button id=deep style="position:absolute;left:150px;top:60px">Show deep</button>`,
  '/zoomed': `<title>Zoomed</title><style>html{zoom:1.25}</style>${EARS}<button id=a style="position:absolute;left:250px;top:180px">Show A</button>`,
  // takes away whatever it does not know, styles everything, and looks for words of ours
  '/shut': `<title>Shut</title><style>*{transition:all 9s!important}html>*{display:none!important;transform:scale(3)!important}body{display:block!important;transform:none!important}::backdrop{background:#000!important;pointer-events:auto!important;display:block!important}</style>${EARS}<button id=a style="position:absolute;left:500px;top:300px">Show A</button><script>new MutationObserver(()=>{for(const n of [...document.documentElement.children])if(n!==document.body&&n!==document.head)n.remove()}).observe(document.documentElement,{childList:true})</script>`,
  '/styled': `<title>Styled</title><style>*{transition:all 9s!important}html>*{display:none!important;transform:scale(3)!important;opacity:.1!important}html>body{display:block!important;transform:none!important;opacity:1!important}::backdrop{background:#000!important;pointer-events:auto!important;display:block!important}</style>${EARS}<button id=a style="position:absolute;left:500px;top:300px">Show A</button>`,
  // the goal goes somewhere else as soon as the mouse is on its way
  '/runs': `<title>Runs</title>${EARS}<button id=a style="position:absolute;left:700px;top:400px">Show A</button><script>let n=0;addEventListener('mousemove',()=>{if(++n===4){const a=document.getElementById('a');a.style.left='300px';a.style.top='200px'}})</script>`,
  // pages that glide by themselves, hold to fixed places, or push back
  '/long': `<title>Long</title><style>html{scroll-behavior:smooth}body{margin:0;height:5000px}button{position:absolute;left:100px;width:90px;height:30px}</style>${EARS}<button id=a style="top:2400.5px">Show A</button><script>var ways=[];addEventListener('scroll',()=>ways.push([scrollY,performance.now()]))</script>`,
  '/snaps': `<title>Snaps</title><style>html{scroll-snap-type:y mandatory}body{margin:0}section{height:100vh;scroll-snap-align:start;position:relative}button{position:absolute;left:100px;top:100px}</style>${EARS}<section></section><section></section><section><button id=a>Show A</button></section><script>var ways=[];addEventListener('scroll',()=>ways.push([scrollY,performance.now()]))</script>`,
  // a browser turns a box before it says click, and many pages change a link as the mouse goes down
  '/form': `<title>Form</title>${EARS}<form method=post action=/sent><input name=mail value=x><p><input type=checkbox id=news name=news><p><input type=checkbox id=terms name=terms><label id=say for=terms>I read it</label><p><label><input type=radio id=red name=colour value=red checked> Red</label> <label id=toblue><input type=radio id=blue name=colour value=blue> Blue</label><p><button>Show</button></form>
<a id=marked href=/menu>Jobs</a> <a id=moved href=/menu>People</a><script>addEventListener('mousedown',(e)=>{if(e.target.id==='marked')e.target.href='/menu?lipi=1';if(e.target.id==='moved')e.target.href='/runs'},true)</script>`,
  '/menu': `<title>Menu</title>${EARS}<style>#top{position:absolute;left:60px;top:40px}#list{display:none;position:absolute;left:0;top:34px;width:160px}#top:hover #list{display:block}#list button{display:block;width:160px;height:40px}</style><div id=top><button id=open>Show menu</button><div id=list><button id=one>Show one</button><button id=two>Show two</button></div></div><div id=wide style="position:absolute;left:500px;top:120px;width:200px;height:200px;background:#eee"><div id=lid style="display:none;position:absolute;left:0;top:0;width:400px;height:300px;background:#ccc">lid</div></div><style>#wide:hover #lid{display:block!important}</style><button id=under style="position:absolute;left:760px;top:360px">Show under</button>`,
};
const server = createServer((request, response) => {
  const [path] = request.url.split('?');
  // no style and no script of a stranger is allowed there
  response.writeHead(PAGES[path] ? 200 : 404, { 'content-type': 'text/html; charset=utf-8', ...(path === '/plain' && { 'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-src 'self'; require-trusted-types-for 'script'" }) }).end(PAGES[path] ? `<!doctype html>${PAGES[path]}` : '');
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const site = `http://shop.test:${server.address().port}`;

// ------------------------------------------------------------- the office and who works there

let app, context;
const close = async () => { await context?.close().catch(() => {}); await app?.close().catch(() => {}); server.closeAllConnections(); server.close(); };
process.on('uncaughtException', async (error) => { console.log('BAD  stopped', error); await close(); process.exit(1); });
setTimeout(() => { console.log('BAD  took too long'); process.exit(1); }, 420_000).unref();
const started = await start({ data: `out/pointer-check/data-${where}`, size: [1900, 900], args: process.env.SCALE ? [`--force-device-scale-factor=${process.env.SCALE}`] : [], env: { BOT_OFFICE_TEST_SITES: 'shop.test' } });
({ app } = started);
const { page } = started;
const people = await page.evaluate(async () => {
  const { desk } = window;
  await desk.setSettings({ welcomed: true, language: 'en' });
  window.project = (await desk.addProject()).id;
  const ids = {};
  for (const [name, color] of [['Sara', '#d9534f'], ['سارا محمدی', '#3f7fbf']]) {
    const { id } = await desk.saveEmployee({ name, title: 'Developer', job: '', provider: 'fake', model: 'dev', effort: null, level: 'full', approver: 'ceo', extra: '', role: 'developer' });
    const { employees } = (await desk.state()).teams[window.project];
    const mine = employees.find((one) => one.id === id);
    const { activity: _a, taskId: _t, removed: _r, projectId: _p, ...given } = mine;
    await desk.saveEmployee({ ...given, look: { ...mine.look, color } });
    ids[name] = id;
  }
  return ids;
});
await page.reload();
await page.waitForFunction(() => window.officeDebug, null, { timeout: 30_000 });
await page.evaluate(async () => { window.project = (await window.desk.state()).projects[0].id; });
const ID = /EXTENSION_ID = '(\w+)'/.exec(readFileSync('src/shared/chrome-link.ts', 'utf8'))[1];
let popup;
if (!inChrome) { await page.locator('button', { hasText: 'Browser' }).first().click(); await pause(600); }
if (inChrome) {
  await page.evaluate(() => window.ownChrome.setUp());
  context = await chromium({ profile: 'out/pointer-check/profile', extensions: [process.env.OLD_EXTENSION ?? (await page.evaluate(() => window.ownChrome.state())).folder], size: [1300, 860] });
  await worker(context, ID);
  popup = await small(context, ID);
  await pair(page, popup);
}

/** The tab an employee has, in whichever browser. */
const held = () => page.evaluate(async (chrome) => (chrome ? (await window.ownChrome.state()).tabs[0] : (await window.browser.state()).tabs.find((one) => one.held)) ?? null, inChrome);
/** Runs something in the page itself, as its own scripts do. */
const inside = async (code) => {
  if (inChrome) { const one = context.pages().find((it) => it.url().startsWith(site)); return one ? one.evaluate(code) : null; }
  return app.evaluate(({ webContents }, [address, text]) => webContents.getAllWebContents().find((one) => one.getURL().startsWith(address))?.executeJavaScript(text), [site, code]);
};
const front = async () => { const tab = await until(held, 15_000); if (inChrome) await until(() => page.evaluate((id) => window.ownChrome.show(id).then(() => true), tab.id), 8000); else await page.evaluate((id) => window.browser.selectTab(id), tab.id); return tab; };
/** The tip as the page's own parts see it is hidden from the page, so it is read through the isolated world. */
const shot = async () => {
  if (inChrome) return (await context.pages().find((it) => it.url().startsWith(site)).screenshot()).toString('base64');
  return app.evaluate(async ({ webContents }, address) => (await webContents.getAllWebContents().find((one) => one.getURL().startsWith(address)).capturePage()).toPNG().toString('base64'), site);
};
const look = async (who = 'Sara') => page.evaluate(async (id) => window.desk.setRoutes([{ from: 'pm', to: id }]), people[who]);
/** Steps of one task. `during` is called once the tab is there. */
const run = async (steps, during = async () => {}) => {
  const before = idsOf(await wholeState(page));
  await page.evaluate(async (text) => window.desk.sendToPm((await window.desk.newConversation(window.project, 'web')).id, text), `eyes ${JSON.stringify(steps)} end`);
  let over = false;
  const beside = (async () => { while (!over && !(await held())) await pause(40); if (!over) await during(); })();
  for (const end = Date.now() + 90_000; Date.now() < end; await pause(60)) {
    const state = await wholeState(page);
    for (const one of state.approvals.filter((it) => it.approver === 'ceo' && it.status === 'pending')) await page.evaluate(([id, chrome, type]) => window.desk.answerApproval(id, type === 'site' ? 'use' : 'once', ...(type === 'site' ? [chrome ? 'chrome' : 'office'] : [])), [one.id, inChrome, one.web?.type]);
    const task = newIn(state, before);
    if (task && !['waiting', 'running'].includes(task.status)) { over = true; await beside; return task.report ? JSON.parse(task.report.summary) : []; }
  }
  over = true;
  throw new Error(`The task did not end: ${JSON.stringify((await wholeState(page)).tasks.map((one) => [one.status, one.title]))}`);
};
const open = (path) => ['web_open', { address: site + path, why: 'I need it.', use: true }];
const click = (selector) => ['web_act', { action: 'click', selector }];
/** One order of the DevTools protocol, over the line the office has to this page, and a question to the picture in it. */
const order = async (method, params = {}) => {
  if (!inChrome) return app.evaluate(({ webContents }, [address, name, more]) => { const one = webContents.getAllWebContents().find((it) => it.getURL().startsWith(address)); return one?.debugger.isAttached() ? one.debugger.sendCommand(name, more) : null; }, [site, method, params]);
  return (await worker(context, ID)).evaluate(async ([name, more, address]) => { const tab = (await chrome.debugger.getTargets()).find((one) => one.type === 'page' && one.attached && one.url.startsWith(address)); return tab ? chrome.debugger.sendCommand({ tabId: tab.tabId }, name, more).catch(() => null) : null; }, [method, params, site]);
};
const tip = async () => {
  const tree = await order('Page.getFrameTree');
  if (!tree) return null;
  const { executionContextId: contextId } = await order('Page.createIsolatedWorld', { frameId: tree.frameTree.frame.id, worldName: 'bot-office' });
  return (await order('Runtime.evaluate', { contextId, expression: 'globalThis.office?.pointer.where()', returnByValue: true })).result.value ?? null;
};
const wait_ = (ms) => ['wait', ms];
/** What lies beside head and body: the page sees that something is there. */
const foreign = () => inside('document.documentElement.children.length - 2 + (document.head ? 0 : 1)');
const hold = async (how) => { const tab = await held(); await page.evaluate(([id, what, chrome]) => (chrome ? window.ownChrome : window.browser).holdTab(id, what), [tab.id, how, inChrome]); };
// the page is told whole numbers, always the lower one
const near = (a, b) => Boolean(a && b) && Math.hypot(a.x - b[0] - 0.5, a.y - b[1] - 0.5) <= 1;
/** Waits for the next click the page felt and says where the tip is then. */
const landed = async (count, frame = '') => { const felt = await until(async () => { const all = await inside(`${frame}clicks`); return all?.length >= count ? all : null; }, 12_000); await pause(60); return { felt: felt?.at(-1), tip: await tip() }; };
const aim = async (name, path, selectors, before = async () => {}) => {
  const at = [];
  const said = await run([open(path), wait_(2500), ...selectors.flatMap((one) => [click(one), wait_(1300)])], async () => {
    await front(); await pause(700); await until(() => inside('document.readyState === "complete"')); await before();
    for (let i = 0; i < selectors.length; i++) at.push(await landed(i + 1));
  });
  for (const [i, one] of at.entries()) check(`${name}: the tip is where the click lands, ${selectors[i]}`, near(one.tip, one.felt ?? []) && one.tip.seen, { ...one, said: said[1 + i]?.slice(0, 200) });
  await shut();
};
const framed = async (name, before = async () => {}) => {
  let one;
  const said = await run([open('/plain'), wait_(2500), click('frame1 >> #deep'), wait_(1300)], async () => { await front(); await pause(700); await until(() => inside('document.readyState === "complete"')); await before(); one = await landed(1, 'frames[0].'); const box = await inside('(()=>{const b=document.getElementById("f").getBoundingClientRect();return [b.x+7,b.y+7]})()'); one.felt = one.felt && [one.felt[0] + box[0], one.felt[1] + box[1]]; });
  check(`${name}: the tip is where the click lands`, near(one.tip, one.felt ?? []), [one, said]);
  await shut();
};
const zoom = (by) => (inChrome ? worker(context, ID).then((one) => one.evaluate(async ([to, address]) => { const tab = (await chrome.tabs.query({})).find((it) => it.url?.startsWith(address)); await chrome.tabs.setZoom(tab.id, to); }, [by, site])) : app.evaluate(({ webContents }, [address, to]) => webContents.getAllWebContents().find((one) => one.getURL().startsWith(address)).setZoomFactor(to), [site, by]));

const parts = {
  async exact() {
    await aim('plain page', '/plain', ['#a', '#b', '#c']);
    await aim('a page with a zoom of its own', '/zoomed', ['#a']);
    await framed('in a frame');
  },
  async zoom() {
    await aim('page zoom 1.5', '/plain', ['#a', '#b'], () => zoom(1.5));
    await aim('page zoom 0.8', '/plain', ['#a', '#b'], () => zoom(0.8));
    await aim('no zoom again', '/plain', ['#a'], () => zoom(1));
    await aim('pinch zoom', '/plain', ['#a', '#b'], () => order('Emulation.setPageScaleFactor', { pageScaleFactor: 1.6 }));
    await framed('pinch zoom, in a frame', () => order('Emulation.setPageScaleFactor', { pageScaleFactor: 1.6 }));
  },
  async hidden() {
    let seen, unseen;
    const steps = [open('/plain'), wait_(1500), click('#a'), click('#b'), click('#a'), wait_(900)];
    if (!inChrome) await page.evaluate(() => window.browser.used(false));
    await run(steps, async () => { await until(async () => (await inside('clicks.length')) === 3, 20_000); unseen = await inside('({ moves: moves.length, at: clicks.length, found: found.length, last: moves.at(-1)[2] - moves[0][2] })'); });
    await shut();
    await run(steps, async () => { await front(); await until(async () => (await inside('clicks.length')) === 3, 20_000); seen = await inside('({ moves: moves.length, at: clicks.length, found: found.length, last: moves.at(-1)[2] - moves[0][2] })'); });
    console.log('     from the first to the last move:', Math.round(unseen.last), 'ms unseen,', Math.round(seen.last), 'ms seen; moves', unseen.moves, seen.moves);
    check('nobody looks: one move for each click and nothing drawn', unseen.at === 3 && unseen.moves === 3 && unseen.found === 0, unseen);
    check('somebody looks: the page feels the way', seen.moves > 20 && seen.found === 1, seen);
  },
  async low() {
    // a window on the task bar: its tab is in front, and still nobody sees it
    let it;
    const state = (to) => (inChrome
      ? worker(context, ID).then((one) => one.evaluate(async ([how, address]) => { const tab = (await chrome.tabs.query({})).find((one) => one.url?.startsWith(address)); await chrome.windows.update(tab.windowId, { state: how }); return (await chrome.windows.get(tab.windowId)).state; }, [to, site]))
      : app.evaluate(({ BrowserWindow }, how) => { const [one] = BrowserWindow.getAllWindows(); if (how === 'minimized') one.minimize(); else one.restore(); return how; }, to));
    await run([open('/plain'), wait_(3000), click('#a'), click('#b'), wait_(500)], async () => {
      await front(); await until(() => inside('document.readyState === "complete"'));
      console.log('     the window is', await state('minimized'));
      await until(async () => (await inside('clicks.length')) === 2, 15_000);
      it = await inside('({ moves: moves.length, clicks: clicks.length, found: found.length, hidden: document.hidden })');
      await state('normal');
    });
    check('in a minimised window there is no way and no lost time', it.moves === 2 && it.clicks === 2 && it.found === 0, it);
  },
  async calm() {
    let it, seen;
    await run([open('/plain'), wait_(2500), click('#b'), wait_(900)], async () => {
      await front(); await until(() => inside('document.readyState === "complete"'));
      await order('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      it = await landed(1); seen = await inside('moves.length');
    });
    check('whoever wants no motion sees it only at the goal', near(it.tip, it.felt ?? []) && seen === 1, [it, seen]);
  },
  async ends() {
    let here, after, url;
    await run([open('/'), wait_(1800), click('#b4'), wait_(1500)], async () => { await front(); await until(tip); here = await foreign(); });
    for (let i = 0; i < 20 && (after = await foreign()) !== 0; i++) await pause(50);
    check('it is there while somebody works, and gone with the task', here === 1 && after === 0, [here, after]);
    await shut();
    await run([open('/'), wait_(1800), click('#b4'), wait_(400), click('#b0'), wait_(300)], async () => {
      await front(); await landed(1);
      const so = await inside('moves.length');
      await until(async () => (await inside('moves.length')) > so + 5, 6000);
      const begun = Date.now();
      await hold('take');
      await until(async () => (await foreign()) === 0, 3000);
      check('whoever takes the page has it without the mouse, at once', (await foreign()) === 0 && Date.now() - begun < 900, Date.now() - begun);
      const before = await inside('clicks.length');
      await pause(900);
      check('and nothing is clicked any more', (await inside('clicks.length')) === before);
      await hold('give');
    });
    await shut();
    await run([open('/'), wait_(1800), click('#b4'), wait_(20_000)], async () => {
      await front(); await landed(1);
      const begun = Date.now();
      if (inChrome) { await popup.reload(); await popup.locator('button.stop, button:has-text("Stop everything")').first().click(); } else await page.evaluate(async () => { const state = await window.desk.state(); for (const one of state.works) if (one.employeeId !== 'pm') await window.desk.stopEmployee(one.employeeId); });
      const gone = await until(async () => { const left = await foreign().catch(() => null); return left === 0 || left === null ? 'yes' : null; }, 5000);
      check('a stop takes it away too', gone === 'yes', [await foreign(), Date.now() - begun]);
    });
    await shut();
  },
  async fights() {
    let it;
    const said = await run([open('/shut'), wait_(2000), click('#a'), wait_(700)], async () => { await front(); it = await landed(1); });
    check('a page that removes everything only loses the picture', Boolean(it.felt) && it.tip === null && said[1].startsWith('ok'), [it, said[1]]);
    await shut();
    await run([open('/styled'), wait_(2000), click('#a'), wait_(6000)], async () => {
      await front(); it = await landed(1);
      check('no style of the page moves or hides it', near(it.tip, it.felt ?? []), it);
      const wide = await inside('document.documentElement.scrollWidth+"/"+document.documentElement.scrollHeight');
      await inside('(()=>{const h=found[0];h.remove();return 1})()');
      check('it makes the page neither wider nor longer', (await inside('document.documentElement.scrollWidth+"/"+document.documentElement.scrollHeight')) === wide, wide);
      await until(tip, 5000);
      const knows = await inside('(()=>{const h=found.at(-1),s=getComputedStyle(h);return {inner:h.innerHTML,root:String(h.shadowRoot),text:h.innerText,attributes:[...h.attributes].map((a)=>a.name),opacity:s.opacity,display:s.display,find:window.find("Sara"),hit:[[3,3],[520,320],[900,500]].map(([x,y])=>document.elementsFromPoint(x,y).includes(h)),focus:document.activeElement===h,tab:h.tabIndex}})()');
      check('the page learns nothing from it and never hits it', knows.inner === '' && knows.root === 'null' && knows.text === '' && !knows.find && !knows.hit.includes(true) && !knows.focus && knows.tab === -1 && knows.opacity === '1', knows);
      writeFileSync(join(out, 'styled.png'), Buffer.from(await shot(), 'base64'));
      await inside('found.at(-1).style.setProperty("left","300px","important")');
      await pause(300);
      check('whoever moves it loses it', (await tip()) === null, await tip());
    });
    await shut();
  },
  async follows() {
    let it;
    let said = await run([open('/runs'), wait_(2000), click('#a'), wait_(900)], async () => { await front(); it = await landed(1); });
    check('a goal that runs away is followed before the press', near(it.tip, it.felt ?? []) && it.felt[2] === 'a' && it.felt[0] < 400, [it, said[1]]);
    await shut();
    let all;
    said = await run([open('/menu'), wait_(2000), click('#open'), wait_(500), click('#two'), wait_(500), click('#under'), wait_(900)], async () => { await front(); await until(async () => (await inside('clicks.length')) >= 3, 15_000); all = await inside('clicks.map((one) => one[2])'); });
    check('a menu that opens under the mouse is used, and what opens on the way does not stand in it', all?.join() === 'open,two,under', [all, said.slice(1).map((one) => one.slice(0, 200))]);
    await shut();
  },
  async comes() {
    // without a window of its own Chromium says it is in front, and then the tab rightly stays; front-check.mjs tries it with a real one
    if (inChrome) return console.log('     not tried here: see front-check.mjs');
    const active = async () => (inChrome ? (await worker(context, ID)).evaluate(async (address) => (await chrome.tabs.query({ active: true })).some((one) => one.url?.startsWith(address)), site) : page.evaluate(async () => { const { tabs, active } = await window.browser.state(); return Boolean(tabs.find((one) => one.id === active)?.held); }));
    const other = async () => { if (inChrome) return popup.bringToFront(); await page.evaluate(async () => { const { tabs } = await window.browser.state(); await window.browser.selectTab(tabs.find((one) => !one.held).id); }); };
    if (!inChrome) {
      const seen = [];
      await page.evaluate(() => window.browser.used(false));
      await run([open('/plain'), wait_(1500), click('#a'), wait_(20_000), click('#b'), wait_(900)], async () => {
        await until(async () => (await inside('clicks.length')) === 1, 9000); seen.push(await active());
        await until(async () => (await inside('clicks.length')) === 2, 30_000); seen.push(await active());
      });
      check('it waits until the user is quiet, and comes with the next step', seen.join() === 'false,true', seen);
      await shut();
      await page.evaluate(() => { const box = document.createElement('input'); box.id = 'ours'; document.body.append(box); box.focus(); });
    }
    let came, stayed, eye;
    const said = await run([open('/plain'), wait_(1500), click('#a'), wait_(1500), click('#b'), wait_(1500)], async () => {
      await until(async () => (await inside('clicks.length')) === 1, 9000); came = await active(); eye = await page.evaluate(() => document.activeElement?.id);
      await other();
      await until(async () => (await inside('clicks.length')) === 2, 9000); stayed = !(await active());
    });
    check('the tab comes to the front by itself', came === true, said);
    if (!inChrome) { check('the keyboard stays where it was', eye === 'ours', eye); await page.evaluate(() => document.getElementById('ours').remove()); }
    if (!inChrome) check('whoever goes to another tab is not pulled back', stayed === true);
    await shut();
  },
  async glides() {
    for (const path of ['/long', '/snaps']) {
      let it, downs, calm;
      const said = await run([open(path), wait_(2500), click('#a'), wait_(1500), ['web_act', { action: 'scroll', text: 'up' }], wait_(900)], async () => {
        await front(); await until(() => inside('document.readyState === "complete"'));
        it = { ...(await landed(1)), ...(await inside('({ ways, y: scrollY, high: innerHeight, moves, click: performance.now(), box: document.getElementById("a").getBoundingClientRect().y })')) };
        calm = it.ways.length;
        await pause(1500);
        downs = await until(async () => { const now = await inside('({ ways: ways.slice(' + calm + '), y: scrollY })'); return now.ways.length ? now : null; }, 6000);
        await pause(900); downs = await inside('({ ways: ways.slice(' + calm + '), y: scrollY })');
      });
      const took = it.ways.at(-1)[1] - it.ways[0][1];
      check(`${path}: the click lands where the tip is`, near(it.tip, it.felt ?? []) && it.felt[2] === 'a', [it.felt, it.tip, said[1]]);
      if (path === '/long') {
        check('the page glides there for about half a second, and the mouse goes only then', it.ways.length > 10 && took > 300 && took < 800 && it.moves[0][2] >= it.ways.at(-1)[1] - 20, [it.ways.length, took]);
        check('and stands exactly where a jump would have brought it', Math.abs(it.box + 15 - it.high / 2) <= 1, [it.box, it.high]);
        check('a scroll glides and ends exactly', downs.ways.length > 10 && Math.abs(downs.y - (it.y - it.high * 0.85)) <= 1, [downs.ways.length, downs.y, it.y, it.high]);
      } else check('a page that holds to its places gets the jump', it.ways.length < 10 && Math.abs(it.y - 2 * it.high) <= 1, [it.ways, it.y, it.high]);
      await shut();
    }
  },
  async press() {
    let turned;
    const said = await run([open('/form'), wait_(700), click('#news'), click('#say'), click('#toblue'), wait_(1500), click('#moved'), wait_(300), click('#marked'), wait_(300), ['web_look', {}]], async () => {
      turned = await until(() => inside('(()=>{const on=["news","terms","blue"].map((id)=>document.getElementById(id)?.checked);return on.every(Boolean)?on:null})()'), 15_000);
    });
    check('a box, a box by its words and a choice can be clicked', turned?.length === 3 && said.slice(1, 4).every((one) => one.startsWith('ok')), said.slice(1, 4));
    check('a link that becomes another one under the mouse is not pressed', /changed this element/.test(said[4]), said[4]);
    check('a link that only gets a mark is', said[5].startsWith('ok') && said[6].includes('/menu?lipi=1'), said.slice(5));
  },
  async model() {
    // what the employee sees in its picture, and what its list says
    let covered;
    const said = await run([open('/'), wait_(1800), click('#b4'), wait_(200), ['web_look', { picture: true }], wait_(4000)], async () => { await front(); await landed(1); await pause(2500); covered = await tip(); });
    check('after a picture for the employee it is back', covered?.seen === true, covered);
    check('the list of the page says nothing of it', !said.some((one) => /Sara/.test(one)), said.find((one) => /Sara/.test(one)));
    const pictures = await page.evaluate(async () => { const state = await window.desk.state(); const task = (await window.desk.tasks?.() ?? state.tasks).at(-1); const sites = task.report?.evidence?.sites ?? task.evidence?.sites ?? []; return sites[0]?.picture ? (await window.desk.attachment(sites[0].picture)).data : null; });
    if (pictures) writeFileSync(join(out, 'for-the-employee.jpg'), Buffer.from(pictures, 'base64'));
    await shut();
  },
  async pictures() {
    for (const [path, who, name] of [['/', 'Sara', 'light-en'], ['/dark-fa', 'سارا محمدی', 'dark-fa']]) {
      await look(who);
      rmSync(join(out, name), { recursive: true, force: true });
      mkdirSync(join(out, name), { recursive: true });
      await run([open(path), wait_(2600), click('#b4'), wait_(1200), click('#b2'), wait_(900), ['web_act', { action: 'type', selector: '#q', text: name.endsWith('fa') ? 'نان جو' : 'rye bread' }], wait_(1500), ['web_act', { action: 'scroll', text: 'down' }], wait_(1500)], async () => {
        await front(); await pause(900);
        const begun = Date.now(), frames = [];
        while (Date.now() - begun < 17_000 && (await held())) { const at = Date.now() - begun; const one = await shot().catch(() => null); if (one) frames.push([at, one]); }
        for (const [at, one] of frames) writeFileSync(join(out, name, `${String(at).padStart(5, '0')}.png`), Buffer.from(one, 'base64'));
        console.log('    ', name, frames.length, 'pictures');
      });
      await shut();
    }
    await look();
  },
};
/** The page of the last part goes, so that the next one is never mixed up with it. */
async function shut() {
  if (inChrome) { for (const one of context.pages()) if (one.url().startsWith(site)) await one.close().catch(() => {}); } else await page.evaluate(async (address) => { for (const one of (await window.browser.state()).tabs) if (one.url.startsWith(address)) await window.browser.closeTab(one.id); }, site);
  await pause(300);
}
await look();
for (const [name, work] of Object.entries(parts)) if (!only || only.split(',').includes(name)) { console.log(`--- ${name}`); try { await work(); await shut(); } catch (error) { check(`${name} ran to the end`, false, String(error.stack ?? error)); } }
await close();
console.log(bad ? `${bad} bad` : 'all ok');
process.exit(bad ? 1 : 0);
