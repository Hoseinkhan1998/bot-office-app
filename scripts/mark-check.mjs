// Draws on a page like a person, on several screens and on a scrolled page, and looks whether each mark lies where it should.
// Usage: node scripts/mark-check.mjs [folder for the pictures]
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { faults } from './contrast.mjs';
import { start } from './shell.mjs';

const folder = resolve(process.argv[2] ?? 'out/mark-pictures');
mkdirSync(folder, { recursive: true });
let bad = 0;
const site = createServer((request, response) => {
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  response.end(`<!doctype html><title>Tea</title><style>body{margin:0;height:3000px;font:16px sans-serif;background:${request.url === '/dark' ? '#1c1c1c;color:#eee' : '#fff'}}div,button{position:absolute;box-sizing:border-box}
#top{left:40px;top:60px;width:260px;height:120px;background:#cde}#price{left:60px;top:90px;width:90px;height:24px}#buy{left:60px;top:130px;width:110px;height:36px}#low{left:120px;top:1400px;width:200px;height:80px;background:#fdc}</style>
<div id="top"><p style="margin:4px">Green tea</p></div><div id="price">12 euro</div><button id="buy">Buy now</button><div id="low">Far below<span style="display:none">hidden words</span></div>`);
});
await new Promise((done) => site.listen(0, '127.0.0.1', done));
const address = `http://127.0.0.1:${site.address().port}`;

for (const [scale, language, theme] of [[1, 'fa', 'light'], [1.25, 'en', 'dark'], [1.5, 'fa', 'dark']]) {
  const check = (what, fine, seen = '') => { if (!fine) bad++; console.log(fine ? 'ok  ' : 'BAD ', `${scale * 100} %`, what, fine ? '' : JSON.stringify(seen)); };
  const { app, page, problems } = await start({ data: `out/mark-${scale * 100}`, size: [1366, 768], theme, args: [`--force-device-scale-factor=${scale}`, '--disable-features=CalculateNativeWinOcclusion'] });
  try {
    await page.evaluate(async (lang) => { await window.engine.setSettings({ language: lang, welcomed: true }); await window.engine.addProject(); }, language);
    await page.reload();
    await page.waitForFunction(() => window.officeDebug, null, { timeout: 30000 });
    await page.click('.enter');
    await page.locator('.menu button').nth(2).click();
    await page.waitForSelector('.browser .address');
    const open = async (path) => {
      await page.fill('.browser .address', address + path); await page.keyboard.press('Enter');
      await page.waitForFunction(async (wanted) => { const now = await window.browser.state(); const tab = now.tabs.find((one) => one.id === now.active); return tab.url === wanted && !tab.loading; }, address + path, { timeout: 15000 });
      await page.waitForTimeout(400);
    };
    const inside = (code) => app.evaluate(({ BrowserWindow }, script) => { const own = BrowserWindow.getAllWindows()[0].webContents; return BrowserWindow.getAllWindows()[0].contentView.children.find((one) => one.webContents && one.webContents !== own).webContents.executeJavaScript(script); }, code);
    const begin = async () => { await page.locator('.bar.tell button:not(.pick)').first().click(); await page.waitForSelector('.sheet canvas'); await page.waitForTimeout(300); };
    /** Points of the page, wherever its picture lies in the window. */
    const draw = async (points) => {
      const box = await page.locator('.sheet').boundingBox();
      const view = await page.evaluate(() => { const image = document.querySelector('.sheet img'); return image.naturalWidth / devicePixelRatio; });
      const by = box.width / view;
      const at = points.map(([x, y]) => [box.x + x * by, box.y + y * by]);
      await page.mouse.move(...at[0]); await page.mouse.down();
      for (const one of at.slice(1)) await page.mouse.move(...one, { steps: 4 });
      await page.mouse.up();
      await page.waitForTimeout(350);
    };
    const word = async (text) => { await page.waitForSelector('.sheet input'); await page.keyboard.type(text); await page.keyboard.press('Enter'); };
    const tool = (nth) => page.locator('.bar.tell .group button').nth(nth).click();
    const add = async () => { await page.locator('.bar.tell .main').click(); await page.waitForSelector('.page-card.marked'); };
    const card = async () => (await page.locator('.page-card.marked pre').last().textContent());
    /** Whether the pen is seen at a place of the page in the finished picture. */
    const inked = (places) => page.evaluate(async (all) => {
      const image = document.querySelector('.page-card.marked:last-child img'); await image.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight }); const on = canvas.getContext('2d'); on.drawImage(image, 0, 0);
      return { size: [image.naturalWidth, image.naturalHeight], ink: all.map(([x, y]) => { const s = devicePixelRatio; const { data } = on.getImageData(Math.round(x * s) - 2, Math.round(y * s) - 2, 5, 5); for (let i = 0; i < data.length; i += 4) if (data[i] > 185 && data[i + 1] < 110 && data[i + 2] < 80) return true; return false; }) };
    }, places);

    await open('/');
    const view = await inside('[innerWidth, innerHeight]');
    await begin();
    check('the page stands still as a picture', await page.locator('.sheet img').count() === 1);
    await draw([[52, 124], [180, 172]]);
    await word(language === 'fa' ? 'بزرگ‌تر شود' : 'make this larger');
    await tool(3); await draw([[330, 260], [100, 101]]);
    await page.keyboard.press('Escape');
    check('Escape ends only the word', await page.locator('.sheet').count() === 1);
    await tool(1); await draw([[30, 50], [312, 190]]); await page.keyboard.press('Enter');
    await tool(2); await draw([[350, 60], [380, 90], [360, 120], [400, 150]]); await page.keyboard.press('Enter');
    await draw([[230, 160]]);
    check('five marks', await page.evaluate(() => document.querySelectorAll('.sheet input').length) === 1);
    await word('x');
    await page.screenshot({ path: join(folder, `drawing-${scale * 100}.png`) });
    check('contrast of the tools', !(await faults(page)).length, await faults(page));
    await page.locator('.bar.tell > .quiet').first().click();
    await add();
    const text = await card();
    check('the frame means the button', /1\. Frame at 52, 124, size 128 × 48\s+Element: #buy\s+Text: Buy now/.test(text), text);
    check('the arrow means what its tip touches', /2\. Arrow[^\n]*\n\s+Element: #price\n\s+Text: 12 euro/.test(text), text);
    check('the oval means the whole box', /3\. Oval[^\n]*\n\s+Element: #top/.test(text), text);
    check('undo took the last one', !/5\./.test(text) && /4\. Line/.test(text), text);
    const { size, ink } = await inked([[52, 148], [180, 148], [116, 172], [215, 180], [100, 101], [171, 50], [116, 148]]);
    check('the picture has every pixel of the screen', Math.abs(size[0] - view[0] * scale) <= 2 && Math.abs(size[1] - view[1] * scale) <= 2, [size, view]);
    check('the lines lie where they were drawn', ink.slice(0, 6).every(Boolean) && !ink[6], ink);
    await page.screenshot({ path: join(folder, `card-${scale * 100}.png`) });
    check('contrast of the card', !(await faults(page)).length, await faults(page));
    await page.locator('.page-card .zoom').click();
    await page.waitForSelector('dialog .large');
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(folder, `large-${scale * 100}.png`) });
    await page.keyboard.press('Escape');
    await page.locator('.page-card header .quiet').click();

    // ---- far below, and scrolled again while the picture stands
    await open('/dark');
    await inside('scrollTo(0, 1250)'); await page.waitForTimeout(300);
    await begin();
    await inside('scrollTo(0, 1100)'); await page.waitForTimeout(200);
    await draw([[200, 190]]); await page.keyboard.press('Enter');
    await add();
    const far = await card();
    check('a click on a scrolled page takes the thing there', /1\. Clicked element at 120, 150, size 200 × 80\s+Element: #low\s+Text: Far below$/m.test(far) && !far.includes('hidden'), far);
    check('and frames it', (await inked([[120, 190], [320, 190], [220, 230]])).ink.every(Boolean), await inked([[120, 190], [320, 190], [220, 230]]));

    // ---- what is sent
    await page.locator('.composer textarea').fill('please');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !document.querySelector('.page-card') && document.querySelector('.me img'));
    const sent = await page.evaluate(async () => { const { conversations } = await window.engine.state(); return (await window.engine.events({ conversationId: conversations.at(-1).id, types: ['message'] }))[0].data; });
    check('the picture and the words of the card go along', sent.files.length === 2 && sent.files.every((one) => one.page), sent);
    await begin();
    await page.keyboard.press('Escape');
    check('Escape gives the page back', await page.locator('.sheet').count() === 0);
    check('no errors in the window', !problems.length, problems);
  } catch (error) { bad++; console.log('BAD ', scale, String(error).slice(0, 600)); await page.screenshot({ path: join(folder, `stopped-${scale * 100}.png`) }).catch(() => {}); }
  await app.close();
}
site.close();
console.log(bad ? `${bad} faults` : 'all fine');
process.exitCode = bad ? 1 : 0;
