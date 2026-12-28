// Destroyed letters: worked out from the lost text, sent back once, and never passed on as finished work.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { brokenForms, damageIn } from '../src/engine/letters';
import { damageOf, difference, knownBefore, readTexts, snapshot, unproven } from '../src/engine/watch';
import { lineOf } from '../src/shared/flow';
import type { Report } from '../src/shared/engine-types';
import { done, give, office, quiet, root, simplePm, task, until, type Office, type Role } from './office';

const LINE = "document.title = '<h2>منو</h2>';";
const FILE = `const items = [{ name: 'چای', price: 25000 }];\n${LINE}\nlet n = 1;\n`;
const short = (before: string, after: string) => damageIn('a.js', before, after).map((one) => [one.line, one.right, one.broken]);
/** What a wrong reading and a wrong printing really give, by the tool of the system. */
const shell = (command: string): string => execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { cwd: root, encoding: 'buffer' }).toString('utf8').replaceAll('\r\n', '\n').replace(/\n$/, '');

describe('broken forms of lost letters', () => {
  it('are those that Windows itself makes', () => {
    writeFileSync(join(root, 'x.js'), FILE);
    const read = shell('[Console]::OutputEncoding=[Text.Encoding]::GetEncoding(437); Get-Content x.js');
    expect(read).toContain('U.U+U^');
    expect(short(FILE, read)).toEqual([[1, 'چای', expect.any(String)], [2, 'منو', 'U.U+U^']]);
    const marks = shell('[Console]::OutputEncoding=[Text.Encoding]::GetEncoding(437); Get-Content -Encoding utf8 x.js');
    expect(marks).toContain('<h2>???</h2>');
    expect(short(FILE, marks)).toEqual([[1, 'چای', '???'], [2, 'منو', '???']]);
    // read wrongly, but written as real UTF-8
    shell("[IO.File]::WriteAllText((Join-Path (Get-Location) 'y.js'), ((Get-Content x.js) -join [char]10))");
    expect(short(FILE, readFileSync(join(root, 'y.js'), 'utf8')).map((one) => one[1])).toEqual(['چای', 'منو']);
  });
  it.each([
    ['ANSI 1252', '<h2>Ù…Ù†Ùˆ</h2>'], ['ANSI 1256', `<h2>${new TextDecoder('windows-1256').decode(Buffer.from('منو'))}</h2>`], ['console 437', '<h2>┘à┘å┘ê</h2>'],
    ['question marks', '<h2>???</h2>'], ['question marks for bytes', '<h2>??????</h2>'], ['replacement marks', '<h2>\ufffd\ufffd\ufffd</h2>'],
  ])('are found: %s', (_name, broken) => {
    // the same line was changed on purpose too
    expect(short(FILE, FILE.replace(LINE, `document.title = '${broken}' + n;`))).toEqual([[2, 'منو', broken.slice(4, -5)]]);
  });
  it('tells words of one line together, and finds a wrong reading of other languages', () => {
    expect(short("a = 'نان سنگک تازه'", "a = '??? ???? ????'")).toEqual([[1, 'نان سنگک تازه', '??? ???? ????']]);
    for (const form of brokenForms('میوه‌ها')) expect(short("a = 'میوه‌ها'", `a = '${form}'`)).toEqual([[1, 'میوه‌ها', form]]);
    expect(short('café à la crème', 'cafÃ© Ã  la crÃ¨me').length).toBeGreaterThan(0);
    expect(short('Привет мир', 'РџСЂРёРІРµС‚ РјРёСЂ')).toHaveLength(1);
  });
  it.each([
    ['deleted', FILE.replace('منو', '')], ['the line deleted', FILE.replace(`${LINE}\n`, '')], ['translated', FILE.replace('منو', 'Menu').replace('چای', 'coffee')], ['reworded', FILE.replace('منو', 'فهرست')],
    ['another sign', FILE.replace("'چای'", "'چای؟'")], ['code with question marks', FILE.replace(LINE, 'document.title = n ?? (n ? 1 : 2); // ???')], ['an example of broken letters beside the right ones', `${FILE}// not U.U+U^\n`],
    ['moved', `${LINE}\n${FILE.replace(`${LINE}\n`, '')}`], ['other line ends', FILE.replaceAll('\n', '\r\n')], ['a mark at the start', `\ufeff${FILE}`],
  ])('are not seen in a change on purpose: %s', (_name, after) => { expect(short(FILE, after)).toEqual([]); });
  it('are not seen in what was broken before, not even when it is edited or repaired', () => {
    const old = FILE.replace('منو', 'U.U+U^').replace('چای', 'Ù…Ù†');
    expect(short(old, old.replace('25000', '30000'))).toEqual([]);
    expect(short(old, FILE)).toEqual([]);
    expect(short("t('؟')", "t('?')")).toEqual([]);
  });
  // measures speed: left out where the computer is shared with others
  it.skipIf(process.env['BOT_OFFICE_SLOW_COMPUTER'] === '1')('are found in a large file in a short time', () => {
    const big = Array.from({ length: 40_000 }, (_, i) => `row ${i}: کالای شمارهٔ ${i} از انبار تهران`).join('\n');
    const start = Date.now();
    expect(damageIn('big.txt', big, big.replace('شمارهٔ 777 ', '?????? 777 '))).toMatchObject([{ line: 778, right: 'شمارهٔ' }]);
    expect(damageIn('big.txt', big, big.replace(/[^\x00-\x7f]/g, '?')).length).toBeGreaterThan(5);
    expect(Date.now() - start).toBeLessThan(6000);
    // every word another one
    const many = Array.from({ length: 40_000 }, (_, i) => `کالا${String.fromCharCode(0x628 + (i % 20), 0x628 + (Math.floor(i / 20) % 20), 0x628 + (Math.floor(i / 400) % 20))} ${i}`).join('\n');

    expect(damageIn('many.txt', many, many.replace(/[^\x00-\x7f]/g, '?')).length).toBeGreaterThan(5);
  });
});

describe('files of a round', () => {
  const round = (work: () => void) => {
    const before = snapshot(root), texts = readTexts(root, before);
    work();
    const now = snapshot(root);
    return damageOf(difference(before, now), texts, readTexts(root, now, texts));
  };
  const put = (name: string, data: string | Buffer): void => writeFileSync(join(root, name), data);
  it('sees a file that is no longer UTF-8, but not a binary file or a new file', () => {
    put('a.txt', 'سلام'); put('b.txt', 'سلام'); put('c.bin', Buffer.from([1, 0, 200, 3])); put('d.txt', Buffer.from([0xe9, 0x20, 0x41]));
    expect(round(() => {
      put('a.txt', Buffer.from([0xd3, 0xe1, 0xc7, 0xe3]));
      put('b.txt', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('سلام', 'utf16le')]));
      put('c.bin', Buffer.from([1, 0, 201, 3, 9])); put('d.txt', Buffer.from([0xe9, 0x20, 0x41, 0x42])); put('new.txt', 'what is ??? and U.U+U^');
    })).toEqual([{ path: 'a.txt', line: 0, right: '', broken: '' }, { path: 'b.txt', line: 0, right: '', broken: '' }]);
  });
  it('sees text that broke on its way into a new file', () => {
    put('a.js', FILE);
    expect(round(() => { put('a.js', 'let n = 1;\n'); put('b.js', FILE.replace('منو', 'U.U+U^').replace('چای', '???')); }).map((one) => [one.path, one.line, one.right])).toEqual([['b.js', 1, 'چای'], ['b.js', 2, 'منو']]);
  });
  it('compares files over the size that is shown', () => {
    put('big.txt', `${'x'.repeat(99)}\n`.repeat(5000) + LINE);
    expect(round(() => put('big.txt', `${'x'.repeat(99)}\n`.repeat(5000) + LINE.replace('منو', '???')))).toMatchObject([{ line: 5001, right: 'منو' }]);
  });
  it('says what was there before', () => {
    put('menu.js', FILE); put('old.js', "h = 'U.U+U^';\n");
    const before = snapshot(root), texts = readTexts(root, before);
    put('menu.js', FILE.replace('منو', 'U.U+U^')); put('old.js', "h = 'U.U+U^'; let b;\n"); utimesSync(join(root, 'menu.js'), new Date(), new Date(Date.now() + 1000)); // as many bytes as before, and a test is faster than the clock of the files
    const now = snapshot(root), after = readTexts(root, now, texts);
    const files = difference(before, now);
    const report = (text: string): Report => ({ status: 'done', summary: 'x', changes: [], checks: [], problems: [text], next: '' });
    expect(knownBefore(report('The heading "U.U+U^" in the existing file is unreadable.'), files.slice(0, 1), texts, after)).toEqual(['"U.U+U^" was NOT in menu.js before this round, it came with this work', 'the letters in menu.js were readable before this round, for example "چای"']);
    expect(knownBefore(report('عنوان «U.U+U^» از قبل در فایل بود.'), files.slice(1), texts, after)).toEqual(['"U.U+U^" was already in old.js before this round']);
    expect(knownBefore(report('Everything is new.'), files, texts, after)).toEqual([]);
  });
  it('believes a check in words only when the page was really seen like that', () => {
    const looked = { tools: new Set(['page_open']), sizes: new Set([1024, 800, 1009]), paths: new Set(['/index.html']) };
    const told = (command: string) => unproven({ status: 'done', summary: '', changes: [], problems: [], next: '', checks: [{ command, result: 'fine' }] }, { files: [], commands: [] }, false, undefined, looked).length === 0;
    for (const one of ['opened the page with the inner browser, width 1024', 'بازکردن صفحه در مرورگر داخلی با عرض ۱۰۲۴', 'Screenshot of index.html at 1024x800', 'page_open {"path":"/index.html","width":1024}']) expect([one, told(one)]).toEqual([one, true]);
    for (const one of ['opened the page, width 375', 'نمای صفحه در پهنای ۳۷۵', 'opened the page and clicked the button', 'opened other.html in the browser', 'node check-page.js', 'npx playwright test page', 'npm test', 'page_act click', 'read the code']) expect([one, told(one)]).toEqual([one, false]);
  });
});

describe('a claimed reading', () => {
  const told = (command: string, paths = ['menu.js', 'src/a.ts'], files: { path: string; change: 'changed' }[] = []): boolean => unproven({ status: 'done', summary: '', changes: [], problems: [], next: '', checks: [{ command, result: 'fine' }] }, { files, commands: [] }, false, undefined, null, { paths: new Set(paths), folders: ['D:\\shop'] }).length === 0;
  it('counts when the office saw it, however it is told', () => {
    for (const one of ['Read menu.js (پس از ویرایش)', 'read `src/a.ts`', 'Re-read menu.js and a.ts after the edit', 'خواندن menu.js', 'Read D:\\shop\\src\\a.ts']) expect([one, told(one)]).toEqual([one, true]);
  });
  it('proves nothing else', () => {
    for (const one of ['Read other.js', 'Read menu.js and other.js', 'Read the code', 'menu.js', 'Read menu.js and ran npm test', 'node menu.js', 'Read C:\\else\\menu.js', 'npm test', 'خواندن menu.js و اجرای تست']) expect([one, told(one)]).toEqual([one, false]);
    // which of the two is meant?
    expect(told('Read a.ts', ['src/a.ts'], [{ path: 'lib/a.ts', change: 'changed' }])).toBe(false);
  });
});

describe('the office', () => {
  const at = (o: Office): string => o.adapter.opened.findLast((one) => one.instructions.includes('You are Sara,'))!.folder;
  const team = async (sara: (o: Office) => Role, git = false): Promise<{ o: Office; heard: string[] }> => {
    const heard: string[] = [];
    let o!: Office;
    const pm = simplePm(async (agent) => { await give(agent, 'Sara'); });
    o = await office({ PM: async (agent) => { heard.push(agent.text); await pm(agent); }, Sara: (agent) => sara(o)(agent) }, { Sara: 'trusted' });
    writeFileSync(join(o.folder, 'menu.js'), FILE);
    if (git) { execFileSync('git', ['init', '-q'], { cwd: o.folder }); o.engine.setRoutes(o.home, [lineOf({ from: 'pm', to: o.ids['Sara']!, together: true })]); }
    return { o, heard };
  };
  const write = async (o: Office, agent: Parameters<Role>[0], text: string): Promise<void> => { const file = join(at(o), 'menu.js'); await agent.edit(file, () => writeFileSync(file, text)); };

  it.each([false, true])('sends destroyed letters back once, and the repaired work goes on (separate copy: %s)', async (git) => {
    const told: string[] = [];
    let between = '';
    const { o, heard } = await team((o) => async (agent) => {
      told.push(agent.text);
      if (told.length === 2) between = readFileSync(join(o.folder, 'menu.js'), 'utf8');
      await write(o, agent, (told.length === 1 ? FILE.replace('منو', 'U.U+U^') : FILE).replace('25000', '30000'));
      await done(agent, { changes: ['menu.js'] });
    }, git);
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o)?.status === 'accepted' && (!git || task(o).apart?.state === 'joined'), 120_000);
    expect(told).toHaveLength(2);
    expect(told[1]).toContain('menu.js, line 2: right is «منو», now it says «U.U+U^»');
    if (git) expect(between).toBe(FILE);
    expect(readFileSync(join(o.folder, 'menu.js'), 'utf8')).toBe(FILE.replace('25000', '30000'));
    expect(task(o).evidence!.damaged).toBeUndefined();
    expect(task(o).returns).toBe(0);
    expect(o.log.filter((one) => one.type === 'damaged').map((one) => one.data['again'])).toEqual([true]);
    expect(heard).toHaveLength(2);
  }, 120_000);

  it('does not count it as done when it stays broken, and still knows the right text when the PM returns it', async () => {
    let round = 0;
    const { o, heard } = await team((o) => async (agent) => {
      round++;
      await write(o, agent, round < 4 ? FILE.replace('منو', `U.U+U^`) + '//'.repeat(round) : FILE);
      await done(agent, { changes: ['menu.js'], problems: ['The heading "U.U+U^" in the existing file is unreadable.'] });
    });
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o)?.status === 'failed');
    await quiet(o);
    expect(round).toBe(2);
    expect(task(o)).toMatchObject({ cause: { code: 'damaged' }, evidence: { damaged: [{ path: 'menu.js', line: 2, right: 'منو', broken: 'U.U+U^' }] } });
    expect(o.log.some((one) => one.type === 'needs-ceo' && one.data['why'] === 'damaged')).toBe(true);
    expect(heard[1]).toContain('DESTROYED TEXT, seen by the office: menu.js line 2 had "منو"');
    expect(heard[1]).toContain('was NOT in menu.js before this round');
    // a new round starts from the broken file, but the office remembers
    o.engine.continueTask('T1');
    await until(() => task(o).status === 'accepted');
    expect(round).toBe(4);
    expect(task(o).evidence!.damaged).toBeUndefined();
  });

  it('notices a guess in the place of letters that were broken in between, asks once, and lets the PM hear both', async () => {
    const told: string[] = [];
    const { o, heard } = await team((o) => async (agent) => {
      told.push(agent.text);
      if (told.length === 1) await write(o, agent, FILE.replace('چای', '???').replace('منو', '???'));
      await write(o, agent, FILE.replace('چای', 'غذا').replace('25000', '30000'));
      await done(agent, { changes: ['menu.js'] });
    });
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o)?.status === 'accepted');
    expect(told).toHaveLength(2);
    expect(told[1]).toContain('menu.js, line 1: right is «چای». It stood there broken during your work, and now «غذا» stands there.');
    // the other word came back by itself
    expect(told[1]).not.toContain('منو');
    expect(heard[1]).toContain('"چای" in menu.js was destroyed during this work, and now "غذا" stands there');
    expect(task(o).evidence!.damaged).toBeUndefined();
  });

  it.each([
    ['a right repair', FILE, 'go'], ['a word that was asked for', FILE.replace('چای', 'غذا'), 'چای را به غذا تغییر بده'], ['letters written as codes', FILE.replace('چای', '\\u0686\\u0627\\u06cc'), 'go'],
  ])('takes %s for no guess', async (_what, last, said) => {
      let rounds = 0;
      const { o } = await team((o) => async (agent) => { rounds++; await write(o, agent, FILE.replace('چای', '???')); await write(o, agent, last); await agent.command('node -v'); await done(agent); });
      o.engine.sendToPm(o.chat, said);
      await until(() => task(o)?.status === 'accepted');
      expect(rounds).toBe(1);
  });

  it('sees letters that a command broke, and looks only for a moment', async () => {
    let rounds = 0;
    const { o } = await team((o) => async (agent) => {
      rounds++;
      if (rounds === 1) { writeFileSync(join(at(o), 'menu.js'), FILE.replace('چای', '???')); await agent.command('powershell write.ps1'); }
      await write(o, agent, rounds === 1 ? FILE.replace('چای', 'غذا') : FILE);
      await done(agent);
    });
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o)?.status === 'accepted');
    expect(rounds).toBe(2);
  });

  it('never joins a separate copy with destroyed letters', async () => {
    const { o } = await team((o) => async (agent) => { await write(o, agent, FILE.replace('منو', '???')); await done(agent); }, true);
    o.engine.sendToPm(o.chat, 'go');
    await until(() => task(o)?.status === 'failed', 120_000);
    await quiet(o);
    expect(readFileSync(join(o.folder, 'menu.js'), 'utf8')).toBe(FILE);
    expect(existsSync(join(at(o), 'menu.js'))).toBe(true);
  }, 120_000);
});
