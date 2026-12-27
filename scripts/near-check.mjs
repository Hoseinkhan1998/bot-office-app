// With full access an employee opens pages of this computer in the real browser; a page elsewhere may not send it there, and the doors of the office stay shut.
// Usage: node scripts/near-check.mjs
import { createServer } from 'node:http';
import { start, untilState } from './shell.mjs';

const api = createServer((_request, response) => response.writeHead(200, { 'access-control-allow-origin': '*' }).end('API ANSWERS')).listen(0, '127.0.0.1');
await new Promise((done) => api.once('listening', done));
const hits = [];
const own = createServer((request, response) => {
  hits.push(request.url);
  if (request.url === '/bounce') return void response.writeHead(302, { location: `http://127.0.0.1:${api.address().port}/` }).end();
  response.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><title>Mine</title><h1>Shop ${request.url}</h1><p id=a>-</p><p id=b>-</p><a href="/two">Second page</a><script>fetch('http://localhost:${api.address().port}/').then(r=>r.text()).then(t=>a.textContent=t,()=>a.textContent='api refused');fetch('http://localhost:47631/').then(()=>b.textContent='door open',()=>b.textContent='door shut')</script>`);
}).listen(0, '127.0.0.1');
await new Promise((done) => own.once('listening', done));
const { port } = own.address();
let failed = 0;
const check = (name, good, more = '') => { console.log(good ? 'ok  ' : 'BAD ', name, good ? '' : JSON.stringify(more)); if (!good) failed++; };
for (const level of ['full', 'trusted']) {
  const { app, page, problems } = await start({ data: `out/near-${level}`, size: [1366, 768] });
  try {
    await page.evaluate(async (chosen) => {
      const { engine } = window;
      await engine.setSettings({ welcomed: true, language: 'en' });
      const project = await engine.addProject();
      const { id } = await engine.saveEmployee({ name: 'Sara', title: 'Dev', job: '', provider: 'fake', model: 'dev', effort: null, level: chosen, agreed: chosen === 'full', approver: 'ceo', extra: '', role: 'developer', desk: null, projects: null, look: { antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false, color: '#19b3a3' } });
      await engine.setRoutes([{ from: 'pm', to: id }]);
      await engine.newConversation(project.id, 'x');
    }, level);
    const web = (address) => ['web_open', { address, why: 'x', use: true }];
    const steps = [web(`localhost:${port}`), ['wait', 1200], ['web_look', {}], ['web_act', { action: 'click', selector: 'a', why: 'x' }], web(`http://localhost:${port}/bounce`), web('http://127.0.0.1:47631/')];
    await page.evaluate(async (text) => window.engine.sendToPm((await window.engine.state()).conversations[0].id, text), `eyes ${JSON.stringify(steps)} end`);
    const now = await untilState(page, (it) => ['accepted', 'failed', 'reported'].includes(it.tasks[0]?.status));
    const said = JSON.stringify((now ?? await page.evaluate(() => window.engine.state())).tasks[0]);
    if (level === 'full') {
      check('the page opens, with its own server', said.includes('Shop /') && said.includes('API ANSWERS'), said);
      check('the door of the office stays shut for the page', said.includes('door shut') && !said.includes('door open'), said);
      check('a link inside it works', hits.includes('/two'), hits);
      check('a redirect to another program is refused', !/Address: http:..127/.test(said) && hits.includes('/bounce'), said);
      check('and the door for the employee', said.includes('office itself listens'), said);
    } else check('nothing changed for other levels', said.includes('cannot be opened here') && !said.includes('Shop /'), said);
    check('no errors in the window', problems.length === 0, problems);
  } catch (error) { check('ran', false, error.message); } finally { await app.close().catch(() => {}); }
}
own.close(); api.close();
console.log(failed ? `${failed} faults` : 'near pages open only for full access');
process.exit(failed ? 1 : 0);
