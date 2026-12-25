// What the CEO sees of the pages employees look at, with the simulated team in both languages: the question before a script
// starts, the small picture in the finished task, and the pictures in the report. Usage: node scripts/eyes-shots.mjs [folder]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { start, untilState } from './shell.mjs';

const out = process.argv[2] ?? 'out/eyes-shots';
mkdirSync(out, { recursive: true });
let failed = 0;
const PAGE = (fixed) => `<!doctype html><html lang=fa dir=rtl><meta charset=utf-8><meta name=viewport content="width=device-width"><title>نانوایی گندم</title><style>body{margin:0;font:18px Tahoma;background:#fffaf2;color:#2f2a25}header{background:#0d7570;color:#fff;padding:28px}main{padding:24px;display:grid;gap:16px}article{border:1px solid #eadfce;border-radius:12px;padding:16px;background:#fff}h2{margin:0 0 6px;${fixed ? '' : 'white-space:nowrap;width:640px;'}}button{justify-self:start;padding:12px 24px;border:0;border-radius:10px;background:#f7bd1c;font:inherit}</style><header><h1>نانوایی گندم</h1></header><main><article><h2>نان سنگک تازه با کنجد فراوان، هر روز صبح ساعت شش</h2>۲۵٬۰۰۰ تومان</article><article><h2>نان بربری</h2>۱۵٬۰۰۰ تومان</article><button>سفارش</button></main>`;
async function run(language) {
  const { app, page, problems, work } = await start({ data: `out/eyes-${language}`, size: [1366, 768] });
  const check = (name, good, more = '') => { console.log(good ? 'ok  ' : 'BAD ', language, name, good ? '' : JSON.stringify(more)); if (!good) failed++; };
  const shot = (name) => page.screenshot({ path: join(out, `${name}-${language}.jpg`), type: 'jpeg', quality: 84 });
  writeFileSync(join(work, 'index.html'), PAGE(false));
  writeFileSync(join(work, 'package.json'), JSON.stringify({ scripts: { dev: 'node server.cjs' } }));
  writeFileSync(join(work, 'server.cjs'), "require('http').createServer((q,r)=>require('fs').createReadStream('index.html').pipe(r.setHeader('content-type','text/html')&&r)).listen(process.env.PORT)");
  await page.evaluate(async (chosen) => {
    const { engine } = window;
    await engine.setSettings({ welcomed: true, language: chosen });
    const project = await engine.addProject();
    const fa = chosen === 'fa';
    const { id } = await engine.saveEmployee({ name: fa ? 'سارا' : 'Sara', title: fa ? 'برنامه‌نویس' : 'Developer', job: '', provider: 'fake', model: 'dev', effort: null, level: 'ask', approver: 'ceo', extra: '', role: 'developer' });
    await engine.setRoutes([{ from: 'pm', to: id }]);
    await engine.newConversation(project.id, 'x');
    window.old = true; location.reload();
  }, language).catch(() => {});
  await page.waitForFunction(() => window.officeDebug && !window.old, null, { timeout: 30000 });
  await page.click('.enter');
  const steps = [['page_open', { path: '/', width: 375 }], ['page_look', { width: 1280 }], ['write', 'index.html', PAGE(true)], ['page_open', { path: '/', width: 375 }], ['page_open', { path: '/', script: 'dev' }], ['wait', 2500]];
  await page.evaluate(async (text) => window.engine.sendToPm((await window.engine.state()).conversations[0].id, text), `eyes ${JSON.stringify(steps)} end`);
  await untilState(page, (now) => now.approvals.some((one) => one.status === 'pending'));
  await page.waitForTimeout(700);
  await shot('1-may-the-script-start');
  await page.evaluate(async () => window.engine.answerApproval((await window.engine.state()).approvals[0].id, 'once'));
  await page.waitForTimeout(3300);
  await shot('2-looking');
  await untilState(page, (now) => now.tasks[0]?.status === 'accepted');
  await page.waitForSelector('.glance img');
  await page.waitForTimeout(700);
  await shot('3-picture-in-the-chat');
  await page.click('.glance');
  await page.waitForSelector('.pages img');
  check('two widths, one with a picture from before', (await page.locator('.pages figure').count()) === 3, await page.locator('.pages').innerText());
  check('an old picture is marked', (await page.locator('.pages .old').count()) === 1, await page.locator('.pages').innerText());
  await page.locator('.pages').scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await shot('4-pictures-in-the-report');
  await page.locator('.pages button').last().click();
  await page.waitForTimeout(400);
  await shot('5-one-picture-large');
  const wide = await page.evaluate(() => { const one = document.querySelector('.report'); return one.scrollWidth - one.clientWidth; });
  check('nothing runs out of the report', wide <= 1, wide);
  check('no errors in the window', problems.length === 0, problems);
  await app.close();
}
for (const language of ['fa', 'en']) await run(language);
console.log(failed ? `${failed} faults` : 'the pictures are shown');
process.exit(failed ? 1 : 0);
