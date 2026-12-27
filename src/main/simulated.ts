import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FakeAdapter, type FakeAgent } from '../engine/adapters/fake';

const wait = (agent: FakeAgent, ms: number): Promise<void> => Promise.race([new Promise<void>((done) => setTimeout(done, ms)), agent.stopped]);

/**
 * A scripted team for tests of the screens. Only a developer switch starts it, and everything it does is labelled as simulated.
 * Words in the message choose what happens: "table", "ask", "fail", "offline", "limit", "slow", "three", "flow" (no commands), "loop" (the reviewer finds a fault the first time),
 * "always" (the PM writes down a wish of the CEO), "learn" (a fact about the project), "outdated" (removes its newest note about the project),
 * "beside" (everyone who writes works at once; with "until the crash" they wait until they are let go on), "clash" (the same, and all change the same line),
 * To someone directly: "change" (writes a file and runs a command), "slow" (takes its time and tells what was said meanwhile), anything else is only answered.
 * "steps" (whoever works shows a list of four steps, thinks, says something on the way and ticks as it goes; "steps slow" stays at the second one),
 * "yourself" (the PM writes a file and runs a command itself), "both of you" (it hands out a note and then does the same).
 * "eyes [...]" (the employee uses the tools for pages as listed: [tool, input], ["write", file, text] or ["wait", ms], and reports the answers).
 */
const BESIDE = /beside|clash|کنار|تداخل/;

/** Work of four steps with everything the CEO can see of it. True when it came to its end. */
async function stepped(agent: FakeAgent, folder: string, fa: boolean, name: string): Promise<boolean> {
  const steps = fa ? ['خواندن فایل‌های فروشگاه', 'نوشتن یادداشت', 'امتحان کردن آن', 'جمع‌بندی'] : ['Read the files of the shop', 'Write the note', 'Try it', 'Sum it up'];
  const long = /long|بلند/.test(agent.text) ? 60 : 1;
  let over = false;
  void agent.stopped.then(() => { over = true; });
  const think = async (words: string): Promise<void> => { for (const word of words.split(/(?<= )/)) { if (over) return; agent.think(word); await wait(agent, 25); } agent.think('\n\n'); };
  await agent.steps(steps, 0);
  // for a moment there is only the list
  await wait(agent, 500);
  await think(fa ? 'اول باید بدانم **فروشگاه** چه فایل‌هایی دارد و قیمت‌ها کجا نوشته شده‌اند. بعد یادداشت را کنار همان‌ها می‌گذارم تا کسی دنبالش نگردد.' : 'First I need to know which files the **shop** has and where the prices are. Then the note goes beside them, so that nobody has to look for it.');
  for (const file of ['shop.js', 'teas.js', 'index.html']) { agent.read(join(folder, file)); await wait(agent, 200); }
  agent.remark(fa ? 'فایل‌ها را دیدم. حالا یادداشت را می‌نویسم.' : 'I have seen the files. Now I write the note.');
  await agent.steps(steps, 1);
  for (let i = 0; i < long; i++) await think(fa ? 'یادداشت باید کوتاه باشد و بگوید قیمت‌ها در `teas.js` هستند. چای بدون قیمت هم هست؛ آن را جدا می‌نویسم.' : 'The note should be short and say that the prices are in `teas.js`. There is also a tea without a price; I write that down apart.');
  if (/slow|آهسته/.test(agent.text)) await wait(agent, 60_000);
  if (over) return false;
  await wait(agent, 2500);
  await agent.edit(join(folder, `${name}.md`), () => writeFileSync(join(folder, `${name}.md`), '# Note\n\nsimulated\n'));
  await agent.steps(steps, 2);
  await wait(agent, 900);
  await agent.command('node --test --test-name-pattern "prices"', { exitCode: 1 });
  await think(fa ? 'یک تست رد شد، چون نامش عوض شده است. با نام درست دوباره امتحان می‌کنم.' : 'One test failed because its name has changed. I try again with the right one.');
  await agent.command('node --test');
  await agent.steps(steps, 3);
  await wait(agent, 900);
  await agent.steps(steps, 4);
  return !over;
}

/** The PM's newest note about the project. */
let noted = '';

export const simulatedTeam = (): FakeAdapter => new FakeAdapter(async (agent, { folder }) => {
  const fa = /[\u0600-\u06ff]/.test(agent.text);
  if (/a new employee/.test(agent.instructions)) return agent.say(fa ? 'سلام، من آماده‌ام.' : 'Hello, I am ready.');

  if (/only a plan now/.test(agent.text)) {
    return agent.say(fa ? '**نقشه**\n\n1. عنوان در `title.txt` عوض می‌شود.\n2. نسخهٔ Node بررسی می‌شود.\n\nچیز نامعلومی نمانده است.' : '**Plan**\n\n1. The title in `title.txt` changes.\n2. The version of Node is looked at.\n\nNothing is unclear.');
  }
  if (/writes to you directly/.test(agent.instructions)) {
    if (/before|قبل/.test(agent.text)) return agent.say(fa ? `قبلاً نوشتید: ${agent.history.at(-2) ?? 'هیچ'}` : `Before this you wrote: ${agent.history.at(-2) ?? 'nothing'}`);
    if (/steps|قدم/.test(agent.text)) { if (await stepped(agent, folder, fa, 'note')) agent.say(fa ? 'یادداشت در `note.md` است و تست‌ها درست‌اند.' : 'The note is in `note.md`, and the tests pass.'); return; }
    if (/slow|آهسته/.test(agent.text)) {
      for (let i = 0; i < 300 && !agent.heard.length; i++) { await wait(agent, 100); if (await Promise.race([agent.stopped.then(() => true), Promise.resolve(false)])) return; }
      return agent.say(fa ? `در میان کار شنیدم: ${agent.heard.join()}` : `Heard meanwhile: ${agent.heard.join()}`);
    }
    if (!/change|عوض|as planned|طبق نقشه/.test(agent.text.replace(/From the office:.*|Attached file[\s\S]*|The CEO chose the skill[\s\S]*/g, ''))) return agent.say(fa ? 'سلام! مستقیم در خدمتم. بگویید چه کاری لازم دارید.' : 'Hello! I am here directly. Tell me what you need.');
    await wait(agent, 1500);
    await agent.edit(join(folder, 'title.txt'), () => writeFileSync(join(folder, 'title.txt'), `Tea shop ${agent.history.length}\n`));
    await agent.command('node --version');
    return agent.say(fa ? 'عنوان را در `title.txt` عوض کردم و نسخهٔ Node را بررسی کردم.' : 'I changed the title in `title.txt` and looked at the version of Node.');
  }

  if (/project manager/.test(agent.instructions)) {
    const reported = [...agent.text.matchAll(/^(T\d+) ".*: (reported|failed|blocked|stopped)/gm)];
    if (reported.length) {
      for (const [, id, status] of reported) if (status === 'reported') await agent.tool('review_result', { task_id: id, decision: 'accept' });
      const good = reported.every((match) => match[2] === 'reported');
      return agent.say(good ? (fa || /فارسی/.test(agent.history[0] ?? '') ? 'کار تمام شد و بررسی شد.' : 'The work is done and checked.') : 'The work was not finished. The report says why.');
    }
    if (/^The CEO answers/.test(agent.text)) return agent.say('Thank you, that is clear now.');
    if (/always|همیشه/.test(agent.text)) {
      await agent.tool('save_note', { about: 'ceo', text: fa ? 'گزارش آخر کار را کوتاه و در چند خط می‌خواهد.' : 'Wants the final report short, in a few lines.' });
      return agent.say(fa ? 'باشد، از این به بعد همین‌طور.' : 'All right, from now on.');
    }
    if (/learn|یاد بگیر/.test(agent.text)) {
      const { data } = await agent.tool('save_note', { about: 'project', text: fa ? 'تست‌ها با `node tests/run.js` اجرا می‌شوند، نه با npm test.' : 'The checks run with `node tests/run.js`, not with npm test.' });
      noted = String(data['note_id'] ?? '');
      return agent.say(fa ? 'این را برای تیم نوشتم.' : 'I wrote that down for the team.');
    }
    if (/outdated|قدیمی/.test(agent.text)) {
      await agent.tool('remove_note', { note_id: noted || 'none' });
      return agent.say(fa ? 'آن یادداشت را برداشتم.' : 'I removed that note.');
    }
    if (/offline/.test(agent.text)) return agent.end('network', 'connect ECONNREFUSED');
    if (/limit/.test(agent.text)) return agent.end('limit', '', Date.now() + 3_600_000);
    if (/links/.test(agent.text)) return agent.say('See [the docs](https://docs.example.com/a/long/way/to/the/page), or [github.com](https://github.com.evil.example/login) and [github.com](https://github.com/x).\n\n```js\ncopied();\n```');
    if (/yourself|خودت/.test(agent.text) && /steps|قدم/.test(agent.text)) { if (await stepped(agent, folder, fa, 'note')) agent.say(fa ? 'خودم انجام دادم: یادداشت در `note.md` است و تست‌ها درست‌اند.' : 'I did it myself: the note is in `note.md`, and the tests pass.'); return; }
    if (/yourself|خودت|both of you|هر دو/.test(agent.text)) {
      // the second time it comes from the office, when the PM got its own copy
      const again = /now you can change files/.test(agent.text);
      if (/both of you|هر دو/.test(agent.text) && !again) {
        const { people: team } = (await agent.tool('team_list')).data as { people: { id: string; may_edit_files: string }[] };
        await agent.tool('assign_task', { to: team.find((one) => one.may_edit_files === 'yes')!.id, title: fa ? 'نوشتن یادداشت' : 'Write a note', brief: agent.text, acceptance_criteria: ['note.md exists'], kind: 'writing', why: fa ? 'نوشتن کار اوست.' : 'Writing is their job.' });
        await wait(agent, 1200);
      } else await wait(agent, 1500);
      if (!(await agent.edit(join(folder, 'title.txt'), () => writeFileSync(join(folder, 'title.txt'), 'Tea shop\n')))) return agent.say(fa ? 'یادداشت را سپردم. سهم خودم را هم الان انجام می‌دهم.' : 'The note is handed out. I do my own part now.');
      await wait(agent, 1500);
      await agent.command('node --version');
      return agent.say(fa ? 'خودم انجام دادم: عنوان را در `title.txt` نوشتم و نسخهٔ Node را بررسی کردم.' : 'I did it myself: the title stands in `title.txt`, and I looked at the version of Node.');
    }
    if (/table/.test(agent.text)) {
      return agent.say('**Result**\n\n| File | State |\n|---|---|\n| `price.js` | done |\n\n```js\nexport const add = (a, b) => a + b;\n```');
    }
    if (/ask/.test(agent.text) && !/^eyes /m.test(agent.text)) {
      await agent.tool('ask_ceo', { question: 'Which colour?', options: ['Teal', 'Yellow'] });
      return agent.say('I have one question.');
    }
    const people = (await agent.tool('team_list')).data['people'] as { id: string; may_edit_files: string }[];
    const first = people.find((one) => one.may_edit_files === 'yes');
    if (!first || /hello|سلام/i.test(agent.text)) return agent.say(fa ? 'سلام! چه کاری انجام بدهیم؟' : 'Hello! What shall we do?');
    // people who only read can work at the same time as someone who writes
    const team = BESIDE.test(agent.text) ? people.filter((one) => one.may_edit_files === 'yes').slice(0, 2) : /three|سه/.test(agent.text) ? [first, ...people.filter((one) => one.may_edit_files !== 'yes').slice(0, 2)] : [first];
    for (const one of team) {
      await agent.tool('assign_task', { to: one.id, title: fa ? 'نوشتن یادداشت' : 'Write a note', brief: agent.text, acceptance_criteria: ['note.md exists'], kind: one === first || BESIDE.test(agent.text) ? 'writing' : 'research', why: fa ? 'این کار به تخصص او می‌خورد.' : 'This is what they are good at.' });
    }
    return agent.say(fa ? 'کار را سپردم.' : 'I handed it out.');
  }

  if (BESIDE.test(agent.history[0] ?? '')) {
    const clash = /clash|تداخل/.test(agent.history[0]!);
    const name = /You are ([^,]+),/.exec(agent.instructions)?.[1] ?? '';
    const file = clash ? 'note.md' : `note-${agent.history.length}-${name}.md`;
    // the second one ends later, so that the clash is always theirs
    const later = /\bT\d*[02468]\b/.test(agent.text) || /T\d*[02468]$/.test(folder);
    // a check that ends the app in the middle needs them to be in the middle, however slow or quick the computer is
    if (/until the crash/.test(agent.text) && !/interrupted/.test(agent.text)) await wait(agent, 600_000);
    await wait(agent, later ? 5200 : 3200);
    await agent.edit(join(folder, file), () => writeFileSync(join(folder, file), agent.history.length > 1 ? '# Note\n\nboth\n' : `# Note\n\n${name}\n`));
    await wait(agent, 800);
    return void (await agent.tool('submit_report', { status: 'done', summary: fa ? 'یادداشت نوشته شد.' : 'The note is written.', changes: [file] }));
  }

  const eyes = /eyes (\[[\s\S]*\]) end/.exec(agent.history[0] ?? '')?.[1];
  if (eyes) {
    const said: string[] = [];
    for (const [what, one, two] of JSON.parse(eyes) as [string, never, string][]) {
      if (what === 'wait') await wait(agent, one);
      else if (what === 'write') await agent.edit(join(folder, one), () => writeFileSync(join(folder, one), two));
      else { const { ok, text, picture } = await agent.tool(what, one); said.push(`${ok ? 'ok' : 'no'}${picture ? ' picture' : ''} ${text.replace(/\nThe rest comes from the website[^\n]*/, '')}`); }
    }
    return void (await agent.tool('submit_report', { status: 'done', verdict: 'pass', summary: JSON.stringify(said).slice(0, 10_000) }));
  }

  if (/steps|قدم/.test(agent.text)) {
    const name = /You are ([^,]+),/.exec(agent.instructions)?.[1] ?? '';
    if (/may not change any file|is a reading task/.test(agent.instructions)) {
      const steps = fa ? ['خواندن فایل‌ها', 'مقایسه با خواسته‌ها', 'نوشتن گزارش'] : ['Read the files', 'Compare with what was asked', 'Write the report'];
      await agent.steps(steps, 0);
      agent.read(join(folder, 'shop.js'));
      await wait(agent, 1500);
      await agent.steps(steps, 1);
      agent.think(fa ? 'قیمت‌ها درست خوانده می‌شوند، ولی چای بدون قیمت را هم باید دید.' : 'The prices are read correctly, but a tea without a price needs a look too.');
      await wait(agent, /slow|آهسته/.test(agent.text) ? 60_000 : 2500);
      await agent.steps(steps, 3);
      return void (await agent.tool('submit_report', { status: 'done', verdict: 'pass', summary: fa ? 'همه‌چیز درست است.' : 'Everything is right.' }));
    }
    if (!(await stepped(agent, folder, fa, `note-${name}`))) return;
    return void (await agent.tool('submit_report', { status: 'done', summary: fa ? 'یادداشت نوشته شد.' : 'The note is written.', changes: [`note-${name}.md`], checks: [{ command: 'node --test', result: 'ok' }] }));
  }

  const flow = /flow|loop|خط/.test(agent.text) || /flow|loop|خط/.test(agent.history[0] ?? '');
  if (flow) {
    const checks = /, (?:Reviewer|بازبین),/.test(agent.instructions);
    await wait(agent, 1800);
    if (!checks) {
      await agent.edit(join(folder, 'note.md'), () => writeFileSync(join(folder, 'note.md'), `# Note\n\nsimulated ${agent.history.length}\n`));
      await wait(agent, 1200);
      return void (await agent.tool('submit_report', { status: 'done', summary: fa ? 'یادداشت نوشته شد.' : 'The note is written.', changes: ['note.md'] }));
    }
    const bad = /loop/.test(agent.history[0] ?? '') && agent.history.length === 1;
    return void (await agent.tool('submit_report', { status: 'done', verdict: bad ? 'fail' : 'pass', summary: bad ? (fa ? 'عنوان یادداشت کم است.' : 'The note lacks a date.') : (fa ? 'همه‌چیز درست است.' : 'Everything is right.'), ...(bad && { problems: [fa ? 'تاریخ ندارد.' : 'There is no date.'] }) }));
  }

  const ends = /slow/.test(agent.text) ? 60_000 : 400;
  await wait(agent, ends);
  await agent.edit(join(folder, 'note.md'), () => writeFileSync(join(folder, 'note.md'), '# Note\n\nsimulated\n'));
  const ran = await agent.command('"C:\\\\WINDOWS\\\\powershell.exe" -Command \'node --version\'');
  if (/fail/.test(agent.text)) return agent.end('crashed', 'code 1');
  await agent.tool('submit_report', {
    status: ran ? 'done' : 'blocked', summary: fa ? 'یادداشت نوشته شد.' : 'The note is written.', changes: ['note.md'],
    checks: [{ command: 'node --version', result: ran ? 'ok' : 'refused' }, { command: 'npm test', result: 'passed' }],
  });
});
