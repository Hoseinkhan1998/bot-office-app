// What the CEO sees when an employee destroys letters and does not repair them, with the simulated team in both languages.
// Usage: node scripts/letters-shots.mjs [folder]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { start, untilState } from './shell.mjs';

const out = process.argv[2] ?? 'out/letters-shots';
mkdirSync(out, { recursive: true });
let failed = 0;
for (const language of ['fa', 'en']) {
  const { app, page, problems, work } = await start({ data: `out/letters-${language}`, size: [1366, 768] });
  const check = (name, good, more = '') => { console.log(good ? 'ok  ' : 'BAD ', language, name, good ? '' : JSON.stringify(more)); if (!good) failed++; };
  try {
    writeFileSync(join(work, 'menu.js'), "h = '<h2>منو</h2>';\n");
    await page.evaluate(async (chosen) => {
      const { engine } = window;
      await engine.setSettings({ welcomed: true, language: chosen });
      const project = await engine.addProject();
      const { id } = await engine.saveEmployee({ name: chosen === 'fa' ? 'سارا' : 'Sara', title: 'Dev', job: '', provider: 'fake', model: 'dev', effort: null, level: 'trusted', approver: 'ceo', extra: '', role: 'developer' });
      await engine.setRoutes([{ from: 'pm', to: id }]);
      await engine.newConversation(project.id, 'x');
      window.old = true; location.reload();
    }, language).catch(() => {});
    await page.waitForFunction(() => window.officeDebug && !window.old, null, { timeout: 30000 });
    await page.click('.enter');
    await page.evaluate(async (text) => window.engine.sendToPm((await window.engine.state()).conversations[0].id, text), `eyes ${JSON.stringify([['write', 'menu.js', "h = '<h2>U.U+U^</h2>'; n = 1;\n"]])} end`);
    await untilState(page, (now) => now.tasks[0]?.status === 'failed');
    const events = await page.evaluate(() => window.engine.events({ types: ['damaged'] }));
    check('sent back once', JSON.stringify(events.map((one) => one.data.again)) === '[true,false]', events);
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(out, `1-chat-${language}.jpg`), type: 'jpeg', quality: 84 });
    await page.locator('.step button', { hasText: language === 'fa' ? 'گزارش' : 'Report' }).last().click();
    await page.waitForSelector('.report .trouble');
    await page.locator('.report details').last().evaluate((one) => { one.open = true; });
    await page.waitForTimeout(500);
    const text = await page.locator('.report').innerText();
    check('the report shows the right and the broken text', text.includes('menu.js') && text.includes('منو') && text.includes('U.U+U^'), text);
    await page.screenshot({ path: join(out, `2-report-${language}.jpg`), type: 'jpeg', quality: 84 });
    check('no errors in the window', problems.length === 0, problems);
  } finally { await app.close().catch(() => {}); }
}
console.log(failed ? `${failed} faults` : 'destroyed letters are shown');
process.exit(failed ? 1 : 0);
