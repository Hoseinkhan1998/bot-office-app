// Long messages of the user: folded from the first moment, by their height on the screen; opening and closing moves nothing one reads;
// copy, export and "send again" take the whole text. In both languages and themes. Usage: npm run build, then node scripts/long-check.mjs [folder for pictures]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { start, untilState } from './shell.mjs';

const out = process.argv[2] ?? 'out/long-check';
mkdirSync(out, { recursive: true });
let bad = 0;
const check = (what, ok, seen = '') => { console.log(ok ? 'ok  ' : 'BAD ', what, ok ? '' : JSON.stringify(seen)?.slice(0, 600)); if (!ok) bad++; };

async function run(lang, theme) {
  const fa = lang === 'fa', name = (what) => `${lang} ${theme}: ${what}`;
  const { app, page, problems, work } = await start({ data: `out/long-check-${lang}`, size: [1280, 800], theme });
  try {
    const line = (i) => (fa ? `${i}. صفحهٔ سفارش باید قیمت را درست نشان بدهد و دکمهٔ خرید همیشه در دید باشد.` : `${i}. The order page shows the right price and the buy button always stays in sight.`);
    const lines = (n) => Array.from({ length: n }, (_, i) => line(i + 1)).join('\n');
    writeFileSync(join(work, 'plan.txt'), 'x');
    await page.evaluate(async ([lang, theme]) => { const { desk } = window; await desk.setSettings({ welcomed: true, language: lang, theme }); await desk.addProject(); }, [lang, theme]);
    const make = (title, words) => page.evaluate(async ([title, words]) => { const { desk } = window, { projects: [one] } = await desk.state(); const { id } = await desk.newConversation(one.id, title); for (const text of words) await desk.sendToPm(id, text); return id; }, [title, words]);
    const idle = () => untilState(page, (now) => !now.works.length && !now.queue.length, 60_000);
    const other = await make(fa ? 'گفت‌وگوی دیگر' : 'Another chat', ['hello']);
    const chat = await make(fa ? 'سفارش' : 'Orders', [lines(6)]);
    await idle();
    for (const text of [lines(40), 'hello', lines(24), 'hello']) { await page.evaluate(([chat, text]) => window.desk.sendToPm(chat, text), [chat, text]); await idle(); }
    await page.reload();
    await page.waitForFunction(() => window.officeDebug);
    if (await page.locator('.doorway .enter').count()) await page.locator('.doorway .enter').click();
    await page.waitForSelector('.chat');
    await page.locator('.chat > header [data-do=full]').click();
    const go = async (id) => { await page.evaluate(() => { if (!document.querySelector('.chats')) document.querySelector('.chat > header button').click(); }); await page.waitForSelector('.chats'); await page.locator('.chats li', { hasText: id === chat ? (fa ? 'سفارش' : 'Orders') : (fa ? 'گفت‌وگوی دیگر' : 'Another chat') }).last().locator('button').first().click(); await page.waitForTimeout(200); };
    // every picture that is painted while an old chat opens: none may show a long message whole
    await go(other);
    await page.evaluate(() => { window.tallest = 0; const look = () => { for (const one of document.querySelectorAll('.me > p')) { const { height } = one.getBoundingClientRect(); window.tallest = Math.max(window.tallest, height / parseFloat(getComputedStyle(one).lineHeight)); } window.watching = requestAnimationFrame(look); }; look(); });
    await go(chat);
    await page.waitForSelector('.me .unfold');
    await page.waitForTimeout(800);
    const tallest = () => page.evaluate(() => window.tallest);
    check(name('folded from the first picture on'), (await tallest()) <= 12.1 && (await tallest()) > 5, await tallest());
    const read = () => page.evaluate(() => [...document.querySelectorAll('.me')].map((one) => { const p = one.querySelector(':scope > p'), at = one.getBoundingClientRect(), button = one.querySelector('.unfold'); return { top: at.top, bottom: at.bottom, lines: Math.round(p.getBoundingClientRect().height / parseFloat(getComputedStyle(p).lineHeight)), whole: Math.round(p.scrollHeight / parseFloat(getComputedStyle(p).lineHeight)), button: button && { says: button.innerText, open: button.getAttribute('aria-expanded'), y: button.getBoundingClientRect().top } }; }));
    const first = await read();
    check(name('only the long ones are folded, to ten lines'), JSON.stringify(first.map((one) => [one.lines, one.button?.open ?? null])) === JSON.stringify([[6, null], [10, 'false'], [1, null], [10, 'false'], [1, null]]), first);
    check(name('answers stay whole'), (await page.locator('.pm .unfold').count()) === 0);
    const box = () => page.evaluate(() => { const one = document.querySelector('.timeline'); return { top: one.getBoundingClientRect().top, bottom: one.getBoundingClientRect().bottom, scroll: one.scrollTop, end: one.scrollHeight - one.clientHeight }; });

    const long = page.locator('.me').nth(1), later = page.locator('.me').nth(3);
    // at the end of the chat, where new words would pull along
    const [a] = [(await read())[3]];
    await later.locator('.unfold').scrollIntoViewIfNeeded();
    const before = (await read())[3];
    await page.screenshot({ path: join(out, `3-folded-${lang}-${theme}.png`) });
    await later.locator('.unfold').click();
    await page.waitForTimeout(250);
    const opened = (await read())[3];
    check(name('open it stays where it began, whole'), Math.abs(opened.top - before.top) < 1.5 && opened.lines === 24 && opened.button.open === 'true', { a, before, opened });
    await page.screenshot({ path: join(out, `3-open-${lang}-${theme}.png`) });
    // others write meanwhile
    await page.evaluate((chat) => window.desk.sendToPm(chat, 'hello'), chat);
    await idle(); await page.waitForTimeout(300);
    const during = (await read())[3];
    check(name('it stays open and in place while others write'), during.button.open === 'true' && Math.abs(during.top - before.top) < 1.5, { before, during });
    // its beginning is out of sight: what stands below stays
    await page.evaluate(() => { const one = document.querySelectorAll('.me')[3], box = document.querySelector('.timeline'); box.scrollTop += one.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom + 90; });
    await page.waitForTimeout(200);
    const under = (await read())[3], edge = await box();
    await later.locator('.unfold').press('Enter');
    await page.waitForTimeout(250);
    const closed = (await read())[3], after = await box();
    check(name('closed by keyboard it stays in sight'), closed.lines === 10 && closed.top >= edge.top - 1 && closed.bottom <= edge.bottom + 1, { under, closed, edge, after });
    check(name('and what stands below it does not move'), under.top >= edge.top || Math.abs(closed.bottom - under.bottom) < 1.5, { under, closed });
    check(name('the button keeps the keyboard'), await page.evaluate(() => document.activeElement?.matches('.unfold') && document.activeElement.getAttribute('aria-expanded') === 'false'));
    // the longest one, closed from its middle
    await long.locator('.unfold').scrollIntoViewIfNeeded(); await long.locator('.unfold').click(); await page.waitForTimeout(200);
    await long.locator('.unfold').scrollIntoViewIfNeeded(); await page.waitForTimeout(200);
    const tall = (await read())[1];
    await long.locator('.unfold').click(); await page.waitForTimeout(250);
    const small = (await read())[1], view = await box();
    check(name('one higher than the window comes back into sight'), tall.top < view.top && small.top >= view.top - 1 && small.bottom <= view.bottom + 1, { tall, small, view });

    // what counts is the height: a narrow window folds what had room before
    check(name('six lines are not folded in a wide window'), !(await read())[0].button);
    await page.locator('.chat > header [data-do=full]').click();
    await page.evaluate(() => { document.querySelector('.chat').style.setProperty('width', '330px'); });
    await page.waitForTimeout(500);
    const narrow = (await read())[0];
    check(name('in a narrow one they are, when they need the room'), narrow.whole >= 13 ? narrow.lines === 10 && narrow.button?.open === 'false' : !narrow.button, narrow);
    await page.addStyleTag({ content: '.me p { font-size: 24px; line-height: 1.75; }' });
    await page.waitForTimeout(300);
    const big = (await read())[0];
    check(name('and with a larger font'), big.whole >= 13 && big.lines === 10 && big.button?.open === 'false', big);
    await page.evaluate(() => { document.head.lastElementChild.remove(); document.querySelector('.chat').style.removeProperty('width'); });
    await page.waitForTimeout(200);

    // the whole text goes along; the clipboard of the user is left alone
    await page.evaluate(() => { window.copied = null; document.execCommand = () => { window.copied = document.activeElement.value; return true; }; });
    await long.hover(); await long.locator('.acts button').first().click(); await page.waitForTimeout(100);
    check(name('copy takes all of it'), (await page.evaluate(() => window.copied)) === lines(40), await page.evaluate(() => window.copied?.length ?? null));
    await long.locator('.acts button').last().click(); await page.waitForTimeout(200);
    check(name('so does sending it again'), (await page.locator('.composer textarea').inputValue()) === lines(40));
    // one just sent, from the box
    await page.evaluate(() => { window.tallest = 0; const box = document.querySelector('.timeline'); box.scrollTop = box.scrollHeight; });
    await page.waitForTimeout(200);
    const count = await page.locator('.me').count();
    await page.locator('.composer textarea').press('Enter');
    await page.waitForFunction((count) => document.querySelectorAll('.me').length > count, count);
    await page.waitForTimeout(500);
    check(name('one just sent is folded at once'), (await tallest()) <= 13 && (await read()).at(-1).button?.open === 'false', [await tallest(), (await read()).at(-1)]);
    check(name('the page follows to it'), (await read()).at(-1).bottom <= (await box()).bottom + 1);
    await idle();
    // another chat and back
    await long.locator('.unfold').scrollIntoViewIfNeeded(); await long.locator('.unfold').click();
    await page.locator('.chat > header [data-do=full]').click(); await page.waitForTimeout(300);
    await go(other); await go(chat); await page.waitForTimeout(400);
    check(name('after another chat everything is folded again'), (await read()).every((one) => one.button?.open !== 'true'));
    check(name('no error in the window'), !problems.length, problems);
  } catch (error) { check(name('ran to the end'), false, error.stack); await page.screenshot({ path: `out/long-${lang}.png` }).catch(() => {}); }
  await app.close();
}
await Promise.all([run('fa', 'light'), run('en', 'dark')]);
console.log(bad ? `${bad} BAD` : 'all ok');
process.exit(bad ? 1 : 0);
