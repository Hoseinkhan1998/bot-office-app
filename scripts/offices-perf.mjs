// Eight projects of seven people each: how long opening, changing the project and typing take. Runs in the folder of any
// version, so that two can be compared. Usage: node scripts/offices-perf.mjs
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { desk } from './desk.mjs';
import { start, untilState } from './shell.mjs';

const data = 'out/offices-perf', size = [1500, 860];
const middle = (all) => all.toSorted((a, b) => a - b)[Math.floor(all.length / 2)], high = (all) => all.toSorted((a, b) => a - b)[Math.floor(all.length * 0.95)];
let { app, page, folder } = await start({ data, size });
await desk(page);
await page.evaluate(() => window.engine.setSettings({ welcomed: true, language: 'en' }));
for (let i = 0; i < 8; i++) {
  const path = join(folder, `project-${i}`);
  mkdirSync(path, { recursive: true });
  await app.evaluate(({ dialog }, picked) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] }); }, path);
  await page.evaluate(async (n) => {
    const { desk: engine } = window, { id } = await engine.addProject();
    if (n === 0) for (const [at, color] of ['#19b3a3', '#2f7fe0', '#8fd12b', '#f5871f', '#e0506a', '#8a5bd6'].entries()) await engine.saveEmployee({ name: `P${at}`, title: `Developer ${at}`, job: '', provider: 'fake', model: 'fake', effort: null, level: 'read', approver: 'ceo', extra: '', role: 'developer', desk: null, look: { color, antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false } });
    if (n === 0) await engine.setRoutes((await engine.state()).employees.filter((one) => one.id !== 'pm').map((one) => ({ from: 'pm', to: one.id })));
    for (let k = 0; k < 4; k++) { const chat = await engine.newConversation(id, `talk ${n}-${k}`); await engine.sendToPm(chat.id, 'table'); }
  }, i);
  await untilState(page, (now) => !now.works.length);
}
await app.close();

const opening = [];
for (let i = 0; i < 3; i++) {
  const began = performance.now();
  ({ app, page } = await start({ data, fresh: false, size }));
  opening.push(performance.now() - began);
  if (i < 2) await app.close();
}
await page.waitForTimeout(2500);
await page.locator('.enter').click();
await page.locator('.chat [data-do=full]').click();
await page.waitForSelector('.side-list .chats section');
await page.waitForTimeout(800);
/** From the press to the second picture after what it brings is there. */
const switching = await page.evaluate(async () => {
  const took = [], frame = () => new Promise((done) => requestAnimationFrame(done));
  for (let i = 0; i < 40; i++) {
    const sections = [...document.querySelectorAll('.side-list .chats section')], one = sections[i % sections.length];
    const name = one.querySelector('button.open').textContent, before = performance.now();
    one.querySelector('button.open').click();
    while (!name.includes(document.querySelector('.chat header h2').textContent) || !document.querySelector('.timeline table')) { await frame(); if (performance.now() - before > 5000) throw new Error(`stuck at ${name}`); }
    await frame();
    took.push(performance.now() - before);
    await new Promise((done) => setTimeout(done, 60));
  }
  return took;
});
await page.evaluate(() => { window.took = []; document.querySelector('.composer textarea').addEventListener('keydown', () => { const at = performance.now(); requestAnimationFrame(() => setTimeout(() => window.took.push(performance.now() - at))); }); });
await page.locator('.composer textarea').click();
await page.keyboard.type('The quick brown fox jumps over the lazy dog, twice in a row.', { delay: 40 });
const typing = await page.evaluate(() => window.took);
for (const [name, all] of Object.entries({ opening, switching, typing })) console.log(name.padEnd(10), `middle ${middle(all).toFixed(1)} ms, 95% ${high(all).toFixed(1)} ms, ${all.length} times`);
await app.close();
