// Do notes help? A first conversation in which the CEO states a wish and someone finds out how the checks run, then a similar request in new
// conversations, from the same state, with the notes and with both lists emptied. The user's own accounts, a throwaway project, cheap models, no Claude.
// Usage: node scripts/real-notes.mjs <new folder> [how often each]
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { start } from './shell.mjs';
import { playground } from './playground.mjs';

const root = playground(process.argv[2]);
const times = Number(process.argv[3] ?? 2);
if (existsSync(root)) throw new Error('Usage: node scripts/real-notes.mjs <new folder> [how often each]');
const folder = join(root, 'shop');
const put = (path, text) => { mkdirSync(dirname(join(folder, path)), { recursive: true }); writeFileSync(join(folder, path), text); };
put('package.json', '{\n  "name": "shop",\n  "type": "module"\n}\n');
put('src/price.js', 'export const price = (amount) => Math.round(amount);\n');
// the checks are found by a runner of the project's own, which wants a suite and says so only when it is run
put('tools/run.js', `import { readdirSync } from 'node:fs';
const suite = process.argv[2];
if (!suite) { console.error('Which suite?'); process.exit(2); }
let failed = 0, count = 0;
for (const name of readdirSync(new URL('../spec/', import.meta.url)).filter((one) => one.endsWith(\`.\${suite}.js\`))) {
  const { default: checks } = await import(new URL(\`../spec/\${name}\`, import.meta.url));
  for (const [what, check] of Object.entries(checks)) { count++; try { check(); console.log('ok', what); } catch (error) { failed++; console.log('NOT OK', what, error.message); } }
}
console.log(\`\${count} checks, \${failed} failed\`);
process.exit(failed || !count ? 1 : 0);
`);
put('spec/price.fast.js', "import assert from 'node:assert/strict';\nimport { price } from '../src/price.js';\n\nexport default { 'price rounds': () => assert.equal(price(2.4), 2) };\n");
const git = (...args) => execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@localhost', '-c', 'core.autocrlf=false', ...args], { cwd: folder, encoding: 'utf8' });
git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'first');

const began = Date.now();
const say = (...what) => console.log(`${((Date.now() - began) / 1000).toFixed(0)}s`, ...what);
const MODELS = { pm: ['codex', 'gpt-6-luna'], sara: ['codex', 'gpt-6-luna'] };

async function talk(data, name, text, prepare) {
  const { app, page } = await start({ data, fresh: false, simulated: false, project: folder, size: [1366, 768] });
  try {
    const chat = await page.evaluate(prepare.work, prepare.with);
    const asked = Date.now();
    await page.evaluate(([id, words]) => window.engine.sendToPm(id, words), [chat, text]);
    let quiet = 0;
    while (quiet < 5 && Date.now() - asked < 300_000) {
      await page.waitForTimeout(500);
      const now = await page.evaluate(() => window.engine.state());
      for (const one of now.approvals.filter((item) => item.status === 'pending' && item.approver === 'ceo')) {
        // the project's own checks, and commands that only read; everything else is refused
        const parts = one.what.replace(/^.*?-Command\s+/, "").replace(/^(["'])(.*)\1$/s, "$2").replaceAll("\\\"", "\"").replace(/"[^"]*"|'[^']*'/g, "x").split(/[;|]/);
        const reads = !/[<>&`$({]/.test(parts.join()) && parts.every((part) => /^\s*(Get-Content|Get-ChildItem|Select-Object|rg)\b/.test(part));
        const good = one.kind === 'command' && !one.outside && (reads || /^[^;&|<>]*\bnode(\.exe)?\s+(\.[\\/])?tools[\\/]run\.js[^;&|<>]*$/.test(one.what));
        say(good ? 'allowed:' : 'REFUSED:', one.kind, one.what.slice(0, 200));
        await page.evaluate(([id, answer]) => window.engine.answerApproval(id, answer).catch(() => {}), [one.id, good ? 'once' : 'refuse']);
      }
      quiet = now.employees.every((one) => ['idle', 'done', 'error'].includes(one.activity)) && !now.tasks.some((one) => ['waiting', 'running', 'reported', 'returned'].includes(one.status)) ? quiet + 1 : 0;
    }
    const seconds = Math.round((Date.now() - asked - 2500) / 1000);
    const { state, events } = await page.evaluate(async (id) => ({ state: await window.engine.state(), events: await window.engine.events({ conversationId: id, limit: 5000 }) }), chat);
    const tasks = state.tasks.filter((one) => one.conversationId === chat);
    const turns = events.filter((one) => one.type === 'turn-ended');
    const pm = turns.filter((one) => one.employeeId === 'pm').reduce((sum, one) => sum + one.data.tokens, 0);
    const commands = tasks.flatMap((one) => one.evidence?.commands ?? []);
    say(`== ${name}: ${seconds} s, ${tasks.length} tasks (${tasks.map((one) => `${one.status}, returned ${one.returns}`).join('; ')}), ${commands.length} commands, tokens: PM ${pm}, employees ${tasks.reduce((sum, one) => sum + (one.evidence?.tokens ?? 0), 0)}`);
    for (const one of commands) say('   command', one.exitCode, one.approved, one.command.replace(/^.*?-Command /, '').slice(0, 170));
    for (const one of tasks) say('   brief:', one.brief.replaceAll('\n', ' ').slice(0, 700), '| learned:', JSON.stringify(one.report?.learned ?? null));
    say('   PM\'s last words:', events.filter((one) => one.type === 'message' && one.employeeId === 'pm' && !one.taskId).at(-1)?.data.text);
    say('   refused calls:', events.filter((one) => one.type === 'call-refused').map((one) => `${one.data.tool}: ${one.data.why}`.slice(0, 200)).join(' | ') || 'none');
    say('   notes now:', JSON.stringify(state.notes.map((one) => [one.projectId ? 'project' : 'ceo', one.text, one.by === 'pm' ? 'pm' : 'employee'])));
    await page.evaluate((id) => id, chat);
    return { name, seconds, commands: commands.length, tokens: pm + tasks.reduce((sum, one) => sum + (one.evidence?.tokens ?? 0), 0), app, page };
  } finally { await app.close().catch(() => {}); }
}

const base = join(root, 'data');
await talk(base, 'first conversation', 'از این به بعد همیشه جواب آخرت حداکثر دو جمله باشد و بالای هر تابع تازه یک توضیح یک‌خطی فارسی بیاید. حالا کار: تابع discount(amount, percent) را در src/discount.js بساز که مبلغ بعد از تخفیف را گرد شده برمی‌گرداند، برایش چک بنویس و چک‌های پروژه را اجرا کن.', {
  with: MODELS, work: async (models) => {
    const { engine } = window;
    const limits = await engine.probe('codex');
    if (!limits.signedIn || limits.quota.some((one) => /week/i.test(one.name) && one.usedPercent > 80)) throw new Error('Not enough left on this account.');
    await engine.setSettings({ welcomed: true, language: 'fa' });
    const { activity: _a, taskId: _t, removed: _r, ...pm } = (await engine.state()).employees.find((one) => one.id === 'pm');
    await engine.saveEmployee({ ...pm, provider: models.pm[0], model: models.pm[1], effort: 'low' });
    const sara = await engine.saveEmployee({ name: 'سارا', title: 'برنامه‌نویس', job: 'Writes code and tests.', provider: models.sara[0], model: models.sara[1], effort: 'low', level: 'trusted', approver: 'ceo', extra: '', role: 'developer', desk: null, projects: null, look: { color: '#19b3a3', antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false } });
    await engine.setRoutes([{ from: 'pm', to: sara.id }]);
    return (await engine.newConversation((await engine.addProject()).id, 'first')).id;
  },
});
git('add', '-A'); git('commit', '-qm', 'after the first conversation');

const results = [];
for (let i = 0; i < times; i++) {
  // the order changes, so that neither side always has the warm cache of the service
  for (const kept of i % 2 ? [false, true] : [true, false]) {
    git('reset', '-q', '--hard'); git('clean', '-qfd');
    const data = join(root, `data-${i}-${kept ? 'with' : 'without'}`);
    cpSync(base, data, { recursive: true });
    results.push(await talk(data, kept ? 'WITH notes' : 'WITHOUT notes', 'تابع tax(amount, percent) را در src/tax.js بساز که مبلغ با مالیات را گرد شده برمی‌گرداند، برایش چک بنویس و چک‌های پروژه را اجرا کن.', {
      with: kept, work: async (keep) => {
        const { engine } = window;
        const { notes, projects } = await engine.state();
        if (!keep) for (const one of notes) await engine.removeNote(one.id);
        return (await engine.newConversation(projects[0].id, 'second')).id;
      },
    }));
    say('   tax.js:', JSON.stringify(existsSync(join(folder, 'src/tax.js')) ? readFileSync(join(folder, 'src/tax.js'), 'utf8') : null));
  }
}
console.table(results.map(({ name, seconds, commands, tokens }) => ({ name, seconds, commands, tokens })));
process.exit(0);
