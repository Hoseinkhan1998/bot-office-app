// The card of a tool that is too old, or only not the newest: what it says, the command, and the update with everything that can go
// wrong. In a made-up home with a tool of our own that plays `agy`; no real one is started or renewed, and the clipboard is not used.
// Usage: npm run build, then node scripts/old-tools-check.mjs [folder for pictures]. With OLD_AGY=<path of a real old agy.exe> that one is
// looked at too, but never renewed.
import { execFileSync } from 'node:child_process';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { start } from './shell.mjs';

const base = resolve('out/old-tools-check'), home = join(base, 'home'), play = join(base, 'play'), pictures = process.argv[2] ?? join(base, 'pictures');
rmSync(base, { recursive: true, force: true });
for (const one of [play, pictures, join(home, 'AppData/Local/Programs/Antigravity'), join(home, 'AppData/Roaming')]) mkdirSync(one, { recursive: true });
const tool = join(base, 'pretend.exe');
execFileSync('C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe', ['/nologo', `/out:${tool}`, resolve('scripts/tools/Pretend.cs')]);
const maker = join(home, 'AppData/Local/agy/bin/agy.exe'), winget = join(home, 'AppData/Local/Microsoft/WinGet/Packages/Google.AntigravityCLI_x/agy.exe');
const put = (from, to) => { mkdirSync(dirname(to), { recursive: true }); copyFileSync(from, to); };
// what WinGet would have written into the registry; that of this computer is not read
const record = join(base, 'winget.json');
const wrote = (hash) => writeFileSync(record, JSON.stringify([{ type: 'portable', hash, target: winget, link: '' }]));
const file = (name, words) => (words === null ? rmSync(join(play, `agy.${name}`), { force: true }) : writeFileSync(join(play, `agy.${name}`), words));
let bad = 0;
const check = (what, ok, seen = '') => { console.log(ok ? 'ok  ' : 'FAIL', what, ok ? '' : JSON.stringify(seen)?.slice(0, 600)); if (!ok) bad++; };
const shop = createServer((_, response) => response.end(JSON.stringify({ version: '1.6.4' }))).listen(0, '127.0.0.1');
await new Promise((done) => shop.once('listening', done));
const env = {
  USERPROFILE: home, HOME: home, LOCALAPPDATA: join(home, 'AppData/Local'), APPDATA: join(home, 'AppData/Roaming'), ProgramFiles: join(home, 'Program Files'),
  PATH: 'C:\\Windows\\System32;C:\\Windows', PRETEND_FOLDER: play, BOT_OFFICE_MADE_UP: '1', BOT_OFFICE_WINGET: record, BOT_OFFICE_SHOP: `http://127.0.0.1:${shop.address().port}`,
};

for (const language of ['en', 'fa']) {
  const say = (en, fa) => (language === 'fa' ? fa : en);
  for (const one of [maker, winget]) rmSync(dirname(one), { recursive: true, force: true });
  rmSync(record, { force: true });
  for (const one of ['ver', 'txt', 'update']) file(one, null);
  const { app, page, problems } = await start({ data: `out/old-tools-check/data-${language}`, simulated: false, env, size: [1366, 768], theme: language === 'fa' ? 'dark' : 'light' });
  page.setDefaultTimeout(9000);
  await page.evaluate((l) => window.desk.setSettings({ welcomed: true, language: l }), language);
  // what is copied is only looked at; the clipboard belongs to the user
  await page.addInitScript(() => { document.execCommand = () => { window.__copied = document.activeElement.value; return true; }; });
  await page.reload();
  await page.getByRole('button', { name: say('Accounts', 'حساب‌ها'), exact: true }).first().click();
  const card = page.locator('section.account[aria-label="Antigravity"]');
  const says = async (words, ms = 15000) => { try { await card.getByText(words).first().waitFor({ timeout: ms }); return true; } catch { return false; } };
  const text = () => card.innerText().catch(() => 'no card');
  const press = (en, fa) => card.getByRole('button', { name: say(en, fa), exact: true }).first().click();
  const anew = async () => { await page.getByRole('dialog').getByRole('button', { name: say('Check again', 'بررسی دوباره') }).last().click(); };
  const shot = (name) => page.screenshot({ path: join(pictures, `${name}-${language}.png`) });
  try {
    const two = say(/two programs/, /دو برنامهٔ جدا/);
    check(`${language}: only the app is here`, await says(two), await text());
    await shot('only-app');

    // ---- too old, brought by the maker's own installer
    file('ver', '1.4.2'); file('txt', 'old'); put(tool, maker);
    await anew();
    check(`${language}: too old, with both versions and the two programs`, await says(/1\.6\.4/) && /1\.4\.2/.test(await text()) && await says(two), await text());
    check(`${language}: the copy of the office is offered first`, await card.evaluate((node) => { const main = node.querySelector('button.main'), newer = node.querySelector('.newer'); return Boolean(main && newer && !newer.contains(main) && main.compareDocumentPosition(newer) & Node.DOCUMENT_POSITION_FOLLOWING); }));
    await shot('too-old');
    await press('Update…', 'به‌روزرسانی…');
    check(`${language}: the command of the tool itself`, (await card.locator('.newer pre').innerText()) === 'agy update');
    await card.locator('.newer .row button').last().click();
    check(`${language}: and it can be copied`, (await page.evaluate(() => window.__copied)) === 'agy update');
    await shot('command');

    const tries = [
      ['net', 'Error: Get "https://storage.example.com/agy.exe": dial tcp: lookup storage.example.com: no such host', say(/does not reach/, /نمی‌رسد/)],
      ['rights', 'Error: open C:\\Program Files\\agy\\agy.exe: Access is denied.', say(/did not allow/, /اجازه نداد/)],
      ['inuse', 'Error: rename agy.exe: The process cannot access the file because it is being used by another process.', say(/is in use/, /الان باز است/)],
      ['space', 'Error: write agy.exe.new: There is not enough space on the disk.', say(/not enough room/, /جای کافی نیست/)],
    ];
    await press('Update now', 'به‌روز کن');
    file('update', tries[0][1]);
    check(`${language}: it is said that it runs`, await says(say(/Updating\. This/, /در حال به‌روزرسانی/)), await text());
    await shot('runs');
    for (const [i, [name, , words]] of tries.entries()) {
      check(`${language}: a failure and its reason: ${name}`, (await says(say(/did not succeed/, /به‌روزرسانی انجام نشد/))) && await says(words), await text());
      check(`${language}: and the state is still told: ${name}`, /1\.4\.2/.test(await text()));
      if (i === 1) await shot('failed');
      file('update', tries[i + 1]?.[1] ?? null);
      await press('Try again', 'دوباره امتحان کن');
      await says(say(/Updating\. This/, /در حال به‌روزرسانی/));
    }
    check(`${language}: at last it is new and used`, await card.locator('.chip').waitFor({ timeout: 15000 }).then(() => true, () => false) && /1\.6\.4/.test(await text()) && !(await card.locator('.newer').count()), await text());
    await shot('new');

    // ---- the same, but WinGet brought it
    rmSync(dirname(maker), { recursive: true }); file('ver', '1.4.2'); file('txt', 'old'); put(tool, winget);
    await anew();
    await says(/1\.6\.4/);
    await press('Update…', 'به‌روزرسانی…');
    check(`${language}: WinGet has its own command, and no button that runs another`, /^winget upgrade --id \S+ --exact$/.test(await card.locator('.newer pre').innerText()) && !(await card.locator('.newer button.main').count()), await text());
    const why = say(/changed its own file/, /فایل خودش را عوض کرده/), open = say(/program that is open/, /برنامهٔ باز را/);
    check(`${language}: without a record nothing is claimed, only that it must not be open`, (await says(open)) && !why.test(await text()), await text());
    await shot('winget');

    // ---- old, but it works
    file('ver', '1.6.0'); file('txt', 'ok');
    await anew();
    check(`${language}: one that works is told of the newer one, and of the two programs`, (await card.locator('.chip').waitFor().then(() => true, () => false)) && await says(say(/Version .1\.6\.4. is out/, /1\.6\.4/)) && await says(two), await text());
    await shot('newer');

    // ---- the same file as WinGet's, then one the tool changed by itself, then the command was run in a terminal
    const plain = 'winget upgrade --id Google.AntigravityCLI --exact', back = () => page.evaluate(() => window.dispatchEvent(new Event('focus')));
    const command = async (wanted) => { for (let i = 0; i < 50; i++) { if ((await card.locator('.newer pre').innerText().catch(() => '')) === wanted) return true; await page.waitForTimeout(200); } return false; };
    wrote(createHash('sha256').update(readFileSync(winget)).digest('hex').toUpperCase());
    await press('Update…', 'به‌روزرسانی…');
    await back();
    await page.waitForTimeout(1000);
    check(`${language}: the file of WinGet itself needs nothing more`, (await command(plain)) && !why.test(await text()), await text());
    appendFileSync(winget, ' ');
    await back();
    check(`${language}: a tool that changed its file gets --force, and the reason`, (await command(`${plain} --force`)) && await says(why) && await says(open), await text());
    await card.locator('.newer .row button').last().click();
    check(`${language}: and this is what is copied`, (await page.evaluate(() => window.__copied)) === `${plain} --force`);
    await card.locator('.newer').scrollIntoViewIfNeeded();
    await shot('changed');
    appendFileSync(winget, ' '); file('ver', '1.6.4');
    wrote(createHash('sha256').update(readFileSync(winget)).digest('hex'));
    await back();
    check(`${language}: back from the terminal the new version is there, without a press`, (await card.locator('.newer').waitFor({ state: 'detached', timeout: 15000 }).then(() => true, () => false)) && /1\.6\.4/.test(await text()), await text());
    await shot('updated');

    if (process.env.OLD_AGY && existsSync(process.env.OLD_AGY)) {
      rmSync(dirname(winget), { recursive: true }); put(process.env.OLD_AGY, maker);
      const real = execFileSync(maker, ['--version'], { env: { ...process.env, ...env, AGY_CLI_DISABLE_AUTO_UPDATE: 'true' } }).toString().trim();
      await anew();
      check(`${language}: a real old one, ${real}`, (await says(/1\.6\.4/, 40000)) && (await text()).includes(real) && (await press('Update…', 'به‌روزرسانی…'), (await card.locator('.newer pre').innerText()) === 'agy update'), await text());
      await shot('real');
    }
    check(`${language}: no error in the window`, !problems.length, problems);
  } catch (error) { check(`${language}: ran to the end`, false, `${error.message}\n${await text()}`); await shot('stopped').catch(() => {}); }
  await app.close();
}
shop.close();
process.exit(bad ? 1 : 0);
