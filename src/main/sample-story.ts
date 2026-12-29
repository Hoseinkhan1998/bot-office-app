// The sample day: a prepared team that goes through one small job in a throwaway shop. It runs in the real engine with the
// scripted adapter, so routes, approvals, reports and the comparison with the files are the real ones; only the people are played.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FakeAdapter, type FakeAgent } from '../engine/adapters/fake';
import type { Engine } from '../engine/engine';
import { draw } from '../shared/flow';
import type { EmployeeInput, ModelInfo } from '../shared/engine-types';
import { founders } from '../shared/office/demo';
import type { Role } from '../shared/office/types';
import { firstName } from '../shared/naming';
import { SAMPLE_MESSAGE, SAMPLE_WAIT, type Language } from '../shared/sample';

const TEST = 'node --test';

interface Words {
  people: [role: Exclude<Role, 'pm' | 'ceo'>, name: string, title: string, job: string][];
  shop: { title: string; sort: string; usual: string; cheap: string; dear: string; ask: string; teas: [string, number | null][]; currency: string };
  pm: { /** Of the chat. */ name: string; build: string; buildBrief: string; buildCriteria: string[]; buildWhy: string; look: string; lookBrief: string; lookCriteria: string[]; lookWhy: string; next: string; handed: string; advice: string; final: string; open: string; free: string };
  look: { summary: string; next: string };
  build: { why: string; summary: string; refused: string; again: string; changes: string[]; passed: string };
  review: { fault: string; problem: string; good: string; failed: string; passed: string };
  hello: string;
  /** What each of them shows of their work while it goes on. */
  course: { build: string[]; buildThinks: [string, string]; found: string; mend: string[]; mendThinks: string; check: string[]; checkThinks: string; compare: string[]; compareThinks: string };
}

const WORDS: Record<Language, Words> = {
  en: {
    people: [
      ['developer', 'Omid', 'Developer', 'Writes and changes code and its tests.'], ['reviewer', 'Lena', 'Reviewer', 'Tries what the tests of others do not cover.'],
      ['researcher', 'Nora', 'Researcher', 'Finds facts and compares options.'], ['designer', 'Sara', 'Designer', 'Designs screens and their styles.'], ['writer', 'Sam', 'Writer', 'Writes clear texts.'],
    ],
    shop: { title: 'Tea shop', sort: 'Sort by', usual: 'Our order', cheap: 'Price: low to high', dear: 'Price: high to low', ask: 'price on request', currency: '€', teas: [['Assam', 6.9], ['Jasmine pearls', 14.5], ['Old tree Pu-erh', null], ['Peppermint', 3.2], ['Sencha', 8.4], ['Rooibos', 4.1]] },
    pm: {
      build: 'Sort the list by price', buildBrief: 'Customers want to see the cheaper teas first. Add a choice above the list in `index.html` that sorts it by price, up and down. The order we have now stays the first choice.',
      buildCriteria: ['The list can be sorted by price in both directions', 'The usual order is still there', 'A test covers the sorting'], buildWhy: 'Omid knows the code of the shop.',
      look: 'What do shops call this choice?', lookBrief: 'Find out how well-known shops word the choice of sorting by price, and recommend one wording that every customer understands.',
      lookCriteria: ['One wording is recommended, with a reason'], lookWhy: 'Nora is quick at comparing, and it does not hold up the code.',
      next: 'Try the sorting with unusual teas too.',
      name: 'Sort teas by price', handed: 'With pleasure. Omid builds the sorting, and Nora checks at the same time how other shops word it. Lena reviews the result before you hear from me.',
      advice: 'Nora is done: “Price: low to high” is what customers know. The code is still on its way.',
      final: 'Your customers can now sort the list by price.\n\n- **New:** a choice above the list: our order, low to high, high to low.\n- **Found on the way:** the first version put teas without a price at the very top. Lena noticed it, Omid repaired it, and they now come last.\n- **Checked:** Lena ran the tests after the repair, and they pass.\n- **Changed:** `index.html`, `shop.js` and a new test.\n\nNothing is open. The full reports are under “Report”.',
      open: 'This job did not get to its end. The reports say how far it came.',
      free: 'This is the sample office, and I only know my prepared day, so I cannot do real work here. Look around as long as you like: open the reports, the workflow or somebody’s card, or hire someone. For real work, leave the sample and connect one of your tools.',
    },
    look: { summary: 'Most shops write **“Price: low to high”** and **“Price: high to low”**. Short words such as “cheapest” were less clear, because they sound like an offer.', next: 'Use these two wordings in the shop.' },
    build: {
      why: 'I want to be sure that the sorting works before I hand it on.', summary: 'The list has a choice for sorting by price in both directions. The usual order stays the first choice.', refused: 'I was not allowed to run the test, so the sorting is not tested by me.',
      again: 'Teas without a price now always come last, in both directions. A new test covers it.', changes: ['shop.js: sorts by price', 'index.html: the choice above the list', 'shop.test.js: tests'], passed: 'passed',
    },
    review: { fault: 'The sorting works, but “Old tree Pu-erh” has no price and lands at the very top as if it were free.', problem: 'Teas without a price must come last.', good: 'Both directions are right, and teas without a price come last. The tests pass.', failed: 'one case missing', passed: 'passed' },
    hello: 'Hello! I am part of the sample, so I only play my role.',
    course: {
      build: ['Read how the list is made', 'Write the sorting', 'Put the choice above the list', 'Write and run a test'],
      buildThinks: ['The list comes from `teas.js`, and `shop.js` only knows how a price is written. So the sorting belongs into `shop.js`, and the page just asks for it.', 'The usual order has to stay. I sort a copy, or the first choice would change the list for good.'],
      found: 'The sorting stands. Now the page gets its choice.',
      mend: ['Find why it comes first', 'Put teas without a price last', 'Add a test for it'], mendThinks: 'A missing price counts as zero when two are subtracted. It has to be looked at before anything is compared.',
      check: ['Read the change', 'Run the tests', 'Try unusual teas'], checkThinks: 'The tests only know teas with a price. The shop also has one that is sold on request.',
      compare: ['Look at how known shops say it', 'Compare the wordings', 'Propose one'], compareThinks: 'Short words such as "cheapest" sound like a filter. A direction, from low to high, says what happens to the list.',
    },
  },
  fa: {
    people: [
      ['developer', 'امید', 'برنامه‌نویس', 'کد و تست‌هایش را می‌نویسد.'], ['reviewer', 'لنا', 'بازبین', 'چیزهایی را امتحان می‌کند که تست‌های بقیه نمی‌بینند.'],
      ['researcher', 'نورا', 'پژوهشگر', 'اطلاعات پیدا می‌کند و گزینه‌ها را می‌سنجد.'], ['designer', 'سارا', 'طراح', 'صفحه‌ها و ظاهرشان را طراحی می‌کند.'], ['writer', 'رضا', 'نویسنده', 'متن‌های روان می‌نویسد.'],
    ],
    shop: { title: 'چای‌فروشی', sort: 'مرتب‌سازی', usual: 'چیدمان خودمان', cheap: 'از ارزان به گران', dear: 'از گران به ارزان', ask: 'قیمت: تماس بگیرید', currency: 'هزار تومان', teas: [['چای لاهیجان', 180], ['دمنوش گل‌گاوزبان', 240], ['چای کهنهٔ درختی', null], ['نعناع خشک', 65], ['چای سبز', 210], ['به‌لیمو', 95]] },
    pm: {
      build: 'مرتب‌سازی فهرست بر اساس قیمت', buildBrief: 'مشتری می‌خواهد چای‌های ارزان‌تر را زودتر ببیند. بالای فهرست در `index.html` یک انتخاب بگذار که فهرست را بر اساس قیمت، از هر دو طرف، بچیند. چیدمان فعلی همان انتخاب اول بماند.',
      buildCriteria: ['فهرست از هر دو طرف بر اساس قیمت چیده می‌شود', 'چیدمان فعلی سر جایش است', 'مرتب‌سازی تست دارد'], buildWhy: 'امید کد فروشگاه را خوب می‌شناسد.',
      look: 'فروشگاه‌های دیگر به این انتخاب چه می‌گویند؟', lookBrief: 'ببین فروشگاه‌های معروف برای مرتب‌سازی قیمت چه عبارتی می‌نویسند و یک عبارت پیشنهاد کن که هر مشتری بفهمد.',
      lookCriteria: ['یک عبارت با دلیل پیشنهاد شده است'], lookWhy: 'نورا در مقایسه سریع است و کار کدنویسی هم معطل نمی‌ماند.',
      next: 'مرتب‌سازی را با چای‌های غیرعادی هم امتحان کن.',
      name: 'مرتب‌سازی چای‌ها با قیمت', handed: 'حتماً. امید مرتب‌سازی را می‌سازد و هم‌زمان نورا نگاه می‌کند بقیهٔ فروشگاه‌ها چه می‌نویسند. قبل از اینکه خبرش به شما برسد، لنا نتیجه را بازبینی می‌کند.',
      advice: 'کار نورا تمام شد: مشتری‌ها با «از ارزان به گران» راحت‌ترند. کدنویسی هنوز ادامه دارد.',
      final: 'حالا مشتری‌ها می‌توانند فهرست را بر اساس قیمت بچینند.\n\n- **تازه:** یک انتخاب بالای فهرست: چیدمان خودمان، از ارزان به گران، از گران به ارزان.\n- **ایرادی که پیدا شد:** در نسخهٔ اول، چای بدون قیمت بالای همه می‌آمد. لنا متوجه شد و امید درستش کرد؛ حالا آخر فهرست است.\n- **بررسی:** لنا بعد از اصلاح تست‌ها را اجرا کرد و همه قبول شدند.\n- **فایل‌ها:** `index.html`، `shop.js` و یک تست تازه.\n\nچیزی باز نمانده. گزارش کامل هر کار با دکمهٔ «گزارش» باز می‌شود.',
      open: 'این کار به آخر نرسید. در گزارش‌ها می‌بینید تا کجا پیش رفته است.',
      free: 'اینجا دفتر نمونه است و من فقط همین یک روزِ آماده را بلدم؛ پس کار واقعی از من برنمی‌آید. هرچقدر خواستید بگردید: گزارش‌ها، گردش کار یا کارت آدم‌ها را باز کنید، یا کسی را استخدام کنید. برای کار واقعی از نمونه بیرون بروید و یکی از ابزارهایتان را وصل کنید.',
    },
    look: { summary: 'بیشتر فروشگاه‌ها می‌نویسند **«از ارزان به گران»** و **«از گران به ارزان»**. عبارت‌های کوتاه مثل «ارزان‌ترین» گمراه‌کننده‌اند، چون شبیه تخفیف به نظر می‌رسند.', next: 'همین دو عبارت در فروشگاه بیاید.' },
    build: {
      why: 'می‌خواهم قبل از تحویل مطمئن شوم مرتب‌سازی درست کار می‌کند.', summary: 'فهرست حالا از هر دو طرف بر اساس قیمت چیده می‌شود. چیدمان فعلی همان انتخاب اول مانده است.', refused: 'اجازهٔ اجرای تست را نگرفتم، پس مرتب‌سازی را خودم تست نکرده‌ام.',
      again: 'چای بدون قیمت حالا از هر دو طرف آخر فهرست می‌آید. یک تست تازه هم برایش نوشتم.', changes: ['shop.js: مرتب‌سازی قیمت', 'index.html: انتخاب بالای فهرست', 'shop.test.js: تست‌ها'], passed: 'قبول',
    },
    review: { fault: 'مرتب‌سازی کار می‌کند، ولی «چای کهنهٔ درختی» قیمت ندارد و مثل چای مجانی بالای همه آمده است.', problem: 'چای بدون قیمت باید آخر فهرست بیاید.', good: 'هر دو طرف درست است و چای بدون قیمت آخر می‌آید. تست‌ها قبول‌اند.', failed: 'یک حالت جا مانده', passed: 'قبول' },
    hello: 'سلام! من هم جزئی از نمونه‌ام و فقط نقش بازی می‌کنم.',
    course: {
      build: ['دیدن اینکه فهرست چطور ساخته می‌شود', 'نوشتن مرتب‌سازی', 'گذاشتن انتخاب بالای فهرست', 'نوشتن و اجرای تست'],
      buildThinks: ['فهرست از `teas.js` می‌آید و `shop.js` فقط بلد است قیمت را بنویسد. پس جای مرتب‌سازی در `shop.js` است و صفحه فقط آن را صدا می‌زند.', 'چیدمان فعلی باید بماند. یک رونوشت را مرتب می‌کنم، وگرنه همان انتخاب اول فهرست را برای همیشه عوض می‌کند.'],
      found: 'مرتب‌سازی آماده است. حالا انتخابش را در صفحه می‌گذارم.',
      mend: ['پیدا کردن علت اول آمدنش', 'بردن چای بدون قیمت به آخر', 'نوشتن تست برایش'], mendThinks: 'قیمت خالی وقت کم کردن، صفر حساب می‌شود. باید قبل از هر مقایسه جدا دیده شود.',
      check: ['خواندن تغییر', 'اجرای تست‌ها', 'امتحان چای‌های غیرعادی'], checkThinks: 'تست‌ها فقط چای قیمت‌دار را می‌شناسند. فروشگاه یکی هم دارد که قیمتش را باید پرسید.',
      compare: ['دیدن عبارت فروشگاه‌های معروف', 'مقایسهٔ عبارت‌ها', 'پیشنهاد یکی'], compareThinks: 'عبارت کوتاهی مثل «ارزان‌ترین» شبیه فیلتر است. وقتی جهت گفته شود، معلوم است چه بر سر فهرست می‌آید.',
    },
  },
};

// ------------------------------------------------------------- the shop

const page = ({ shop }: Words, fa: boolean, sorts: boolean): string => `<!doctype html>
<html lang="${fa ? 'fa' : 'en'}" dir="${fa ? 'rtl' : 'ltr'}">
  <head>
    <meta charset="utf-8">
    <title>${shop.title}</title>
    <link rel="stylesheet" href="style.css">
  </head>
  <body>
    <h1>${shop.title}</h1>
${sorts ? `    <label>${shop.sort}
      <select id="order">
        <option value="">${shop.usual}</option>
        <option value="up">${shop.cheap}</option>
        <option value="down">${shop.dear}</option>
      </select>
    </label>
` : ''}    <ul id="teas"></ul>
    <script type="module" src="page.js"></script>
  </body>
</html>
`;
const STYLE = `body { max-width: 860px; margin: 48px auto; padding: 0 24px; background: #f7f3ea; color: #26352c; font: 18px/1.7 system-ui, sans-serif; }
h1 { font-size: 44px; }
ul { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; padding: 0; list-style: none; }
li { display: grid; gap: 6px; padding: 26px 22px; border-radius: 18px; background: #fff; box-shadow: 0 4px 18px rgb(38 53 44 / 10%); }
li b { font-size: 21px; }
select { margin-inline-start: 10px; padding: 8px 14px; border: 1px solid #b9c7bb; border-radius: 10px; background: #fff; font: inherit; }
`;
const teas = ({ shop }: Words): string => `export const teas = [\n${shop.teas.map(([name, price]) => `  { name: '${name}', price: ${price} },`).join('\n')}\n];\n`;
const pageScript = ({ shop }: Words): string => `import { teas } from './teas.js';
import * as shop from './shop.js';

const order = document.querySelector('#order');
const show = () => {
  const list = order && shop.byPrice ? shop.byPrice(teas, order.value) : teas;
  document.querySelector('#teas').replaceChildren(...list.map((tea) => {
    const card = document.createElement('li');
    const name = document.createElement('b');
    name.textContent = tea.name;
    card.append(name, tea.price === null ? '${shop.ask}' : shop.priceText(tea.price));
    return card;
  }));
};
order?.addEventListener('change', show);
show();
`;
const price = ({ shop }: Words): string => `/** The price as customers read it. */
export const priceText = (price) => \`\${price${shop.currency === '€' ? '.toFixed(2)' : ''}} ${shop.currency}\`;
`;
const FIRST = `
/** The teas by price: 'up', 'down', or as they stand. */
export function byPrice(teas, order) {
  if (!order) return teas;
  const sign = order === 'up' ? 1 : -1;
  return [...teas].sort((a, b) => sign * (a.price - b.price));
}
`;
const REPAIRED = `
/** The teas by price: 'up', 'down', or as they stand. Teas without a price come last. */
export function byPrice(teas, order) {
  if (!order) return teas;
  const sign = order === 'up' ? 1 : -1;
  return [...teas].sort((a, b) => {
    if (a.price === null || b.price === null) return (a.price === null) - (b.price === null);
    return sign * (a.price - b.price);
  });
}
`;
const TESTS = `import assert from 'node:assert/strict';
import { test } from 'node:test';
import { byPrice } from './shop.js';

const prices = (list) => list.map((tea) => tea.price);
const teas = [{ price: 8 }, { price: 3 }, { price: 5 }];

test('sorts by price in both directions', () => {
  assert.deepEqual(prices(byPrice(teas, 'up')), [3, 5, 8]);
  assert.deepEqual(prices(byPrice(teas, 'down')), [8, 5, 3]);
});
test('keeps the usual order', () => {
  assert.deepEqual(prices(byPrice(teas, '')), [8, 3, 5]);
});
`;
const MORE_TESTS = `test('puts teas without a price last', () => {
  const some = [{ price: null }, ...teas];
  assert.deepEqual(prices(byPrice(some, 'up')), [3, 5, 8, null]);
  assert.deepEqual(prices(byPrice(some, 'down')), [8, 5, 3, null]);
});
`;

/** Makes the small shop the day happens in. */
export function openShop(folder: string, language: Language): void {
  const words = WORDS[language];
  mkdirSync(folder, { recursive: true });
  const files = { 'index.html': page(words, language === 'fa', false), 'style.css': STYLE, 'teas.js': teas(words), 'page.js': pageScript(words), 'shop.js': price(words), 'package.json': `${JSON.stringify({ name: 'tea-shop', type: 'module', private: true }, null, 2)}\n` };
  for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, name), text);
}

// ------------------------------------------------------------- the people

const MODELS: ModelInfo[] = [['sample', 'Sample'], ['pm', 'Sample: project manager'], ['developer', 'Sample: developer'], ['reviewer', 'Sample: reviewer'], ['researcher', 'Sample: researcher']]
  .map(([id, name], i) => ({ id: id!, name: name!, efforts: [], defaultEffort: null, isDefault: i === 0, images: true }));

class SampleAdapter extends FakeAdapter {
  override async models(): Promise<ModelInfo[]> { return MODELS; }
}

/** `pace` 1 is the day as visitors see it; tests let it run faster. */
export function sampleTeam(language: Language, pace = 1): FakeAdapter {
  const words = WORDS[language];
  const wait = (agent: FakeAgent, seconds: number): Promise<void> => Promise.race([new Promise<void>((done) => setTimeout(done, seconds * 1000 * pace)), agent.stopped]);

  /** A thought that is written word by word over so many seconds. */
  const think = async (agent: FakeAgent, thought: string, seconds: number): Promise<void> => {
    const pieces = thought.split(/(?<= )/);
    for (const piece of pieces) { agent.think(piece); await wait(agent, seconds / pieces.length); }
  };

  const manager = async (agent: FakeAgent): Promise<void> => {
    const ended = [...agent.text.matchAll(/^(T\d+) ".*: (reported|failed|blocked|stopped)/gm)];
    if (ended.length) {
      await wait(agent, 2.5);
      const reported = ended.filter(([, , status]) => status === 'reported').map(([, id]) => id!);
      for (const id of reported) await agent.tool('review_result', { task_id: id, decision: 'accept' });
      if (reported.length < ended.length) return agent.say(words.pm.open);
      return agent.say(agent.text.includes(words.pm.build) ? words.pm.final : words.pm.advice);
    }
    // the prepared day happens once; everything else gets an honest answer
    if (agent.text.trim() !== SAMPLE_MESSAGE[language] || agent.history.length > 1) { await wait(agent, 1); return agent.say(words.pm.free); }
    await wait(agent, 3);
    const people = (await agent.tool('team_list')).data['people'] as { id: string; name: string }[] | undefined;
    const idOf = (role: string): string => people?.find((one) => one.name === words.people.find(([it]) => it === role)![1])?.id ?? '';
    const { pm } = words;
    const built = await agent.tool('assign_task', { to: idOf('developer'), title: pm.build, brief: pm.buildBrief, acceptance_criteria: pm.buildCriteria, kind: 'code', why: pm.buildWhy, for_next: pm.next });
    if (!built.ok) return agent.say(pm.open);
    await wait(agent, 1.5);
    await agent.tool('assign_task', { to: idOf('researcher'), title: pm.look, brief: pm.lookBrief, acceptance_criteria: pm.lookCriteria, kind: 'research', why: pm.lookWhy });
    agent.say(`${agent.nameless ? `<chat-name>${pm.name}</chat-name>\n` : ''}${pm.handed}`);
  };

  const developer = async (agent: FakeAgent, folder: string): Promise<void> => {
    const path = (name: string): string => join(folder, name);
    const write = (name: string, text: string): Promise<boolean> => agent.edit(path(name), () => writeFileSync(path(name), text));
    const first = !readFileSync(path('shop.js'), 'utf8').includes('byPrice');
    const { course } = words;
    const steps = first ? course.build : course.mend;
    await wait(agent, 1);
    await agent.steps(steps, 0);
    await wait(agent, 1);
    agent.read(path('shop.js'));
    if (first) agent.read(path('teas.js'));
    await think(agent, first ? course.buildThinks[0] : course.mendThinks, first ? 5 : 3);
    await agent.steps(steps, 1);
    await write('shop.js', price(words) + (first ? FIRST : REPAIRED));
    await wait(agent, first ? 4 : 3);
    if (first) {
      await think(agent, course.buildThinks[1], 1);
      agent.remark(course.found);
      await agent.steps(steps, 2);
      await write('index.html', page(words, language === 'fa', true));
      await wait(agent, 3);
    }
    await agent.steps(steps, first ? 3 : 2);
    await write('shop.test.js', TESTS + (first ? '' : MORE_TESTS));
    await wait(agent, 2);
    if (!first) await agent.steps(steps, 3);
    if (!first) return void (await agent.tool('submit_report', { status: 'done', summary: words.build.again, changes: [words.build.changes[0], words.build.changes[2]] }));
    const ran = await agent.command(TEST, { why: words.build.why });
    await wait(agent, 2.5);
    if (ran) await agent.steps(steps, 4);
    await agent.tool('submit_report', { status: 'done', summary: words.build.summary, changes: words.build.changes, ...(ran ? { checks: [{ command: TEST, result: words.build.passed }] } : { problems: [words.build.refused] }) });
  };

  const reviewer = async (agent: FakeAgent, folder: string): Promise<void> => {
    const { course } = words;
    await wait(agent, 1);
    await agent.steps(course.check, 0);
    await wait(agent, 1);
    agent.read(join(folder, 'shop.js'));
    await wait(agent, 4);
    await agent.steps(course.check, 1);
    await agent.command(TEST);
    await agent.steps(course.check, 2);
    await think(agent, course.checkThinks, 3);
    await agent.steps(course.check, 3);
    const good = readFileSync(join(folder, 'shop.js'), 'utf8').includes('a.price === null');
    const { review } = words;
    await agent.tool('submit_report', { status: 'done', verdict: good ? 'pass' : 'fail', summary: good ? review.good : review.fault, checks: [{ command: TEST, result: good ? review.passed : review.failed }], ...(!good && { problems: [review.problem] }) });
  };

  return new SampleAdapter(async (agent, { model, folder }) => {
    if (/a new employee/.test(agent.instructions)) return agent.say(words.hello);
    if (/project manager/.test(agent.instructions)) return manager(agent);
    if (model === 'developer') return developer(agent, folder);
    if (model === 'reviewer') return reviewer(agent, folder);
    const { course } = words;
    await agent.steps(course.compare, 0);
    await wait(agent, 6);
    await agent.steps(course.compare, 1);
    await think(agent, course.compareThinks, 6);
    await agent.steps(course.compare, 2);
    await wait(agent, 2);
    await agent.steps(course.compare, 3);
    await agent.tool('submit_report', { status: 'done', summary: words.look.summary, next: words.look.next });
  });
}

/** Puts the team and its shop into an empty office, and lets the day go on when nobody answers. */
export function furnish(engine: Engine, folder: string, language: Language, patience = SAMPLE_WAIT): void {
  const words = WORDS[language];
  const looks = founders();
  const project = engine.addProject(folder);
  const pm = engine.state().teams[project.id]!.employees.find((one) => one.id === 'pm')!;
  const { activity: _a, taskId: _t, removed: _r, projectId: _i, ...rest } = pm;
  engine.saveEmployee(project.id, { ...rest, provider: 'fake', model: 'pm' });
  for (const [role, name, title, job] of words.people) {
    const { look, desk } = looks.find((one) => one.role === role)!;
    const person: EmployeeInput = { name, title, job, role, look, desk: desk ?? null, provider: 'fake', model: MODELS.some((one) => one.id === role) ? role : 'sample', effort: null, level: role === 'developer' ? 'ask' : role === 'reviewer' ? 'trusted' : 'read', approver: 'ceo', extra: '' };
    engine.saveEmployee(project.id, person);
  }
  engine.setRoutes(project.id, draw('review', engine.state().teams[project.id]!.employees)!);
  engine.setSettings({ language, welcomed: true, notifyDone: false, notifyNeeds: false });
  engine.newConversation(project.id, firstName(SAMPLE_MESSAGE[language]));
  engine.subscribe((event) => {
    if (event.type !== 'approval') return;
    const id = String(event.data['id']);
    setTimeout(() => { if (engine.state().approvals.some((one) => one.id === id && one.status === 'pending')) engine.answerApproval(id, 'once'); }, patience).unref();
  });
}
