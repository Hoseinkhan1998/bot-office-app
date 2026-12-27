// What the steps and thoughts cost: ten people thinking at once, and opening a long talk with many full courses.
// Usage: node scripts/course-perf.mjs
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { start, untilState } from './shell.mjs';

const look = { color: '#19b3a3', antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false };
/** Frames, and how much of the time the window's own thread was busy: other programs on this computer change the first, hardly the second. */
async function frames(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const read = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((one) => [one.name, one.value]));
  const from = await read(), seen = await drawn(page), to = await read();
  const share = (name) => +(((to[name] - from[name]) / (to.Timestamp - from.Timestamp)) * 100).toFixed(1);
  await cdp.detach();
  return { ...seen, scriptPercent: share('ScriptDuration'), layoutAndStylePercent: +(share('LayoutDuration') + share('RecalcStyleDuration')).toFixed(1) };
}
const drawn = (page) => page.evaluate(() => new Promise((resolve) => {
  const times = [], long = [];
  const watch = new PerformanceObserver((list) => long.push(...list.getEntries().map((one) => one.duration)));
  watch.observe({ entryTypes: ['longtask'] });
  const tick = (now) => {
    times.push(now);
    if (now - times[0] < 8000) return requestAnimationFrame(tick);
    watch.disconnect();
    const gaps = times.slice(1).map((t, i) => t - times[i]).toSorted((a, b) => a - b);
    resolve({ fps: Math.round((1000 * gaps.length) / (times.at(-1) - times[0])), p99ms: +gaps[Math.floor(gaps.length * 0.99)].toFixed(1), worstMs: +gaps.at(-1).toFixed(1), longTasks: long.length });
  };
  requestAnimationFrame(tick);
}));

for (const [name, args] of [['vsync 1', []], ['vsync 2', []], ['vsync 3', []]]) {
  const { app, page } = await start({ data: 'out/course-perf', args });
  const ids = await page.evaluate(async (look) => {
    const { engine } = window;
    await engine.setSettings({ welcomed: true, maxAgents: 10 });
    // an office has six desks: seven in the talk that is seen, the PM among them, and three of them in another one as well
    const project = await engine.addProject();
    await engine.newConversation(project.id, 'other');
    await engine.newConversation(project.id, 'ten');
    const made = [];
    for (let i = 0; i < 6; i++) made.push((await engine.saveEmployee({ name: `P${i}`, title: `Reader ${i}`, job: '', provider: 'fake', model: '', effort: null, level: 'read', approver: 'ceo', extra: '', role: 'developer', desk: null, projects: null, look })).id);
    return made;
  }, look);
  await page.reload();
  await page.waitForFunction(() => window.officeDebug);
  if (!(await page.locator('.composer').count())) await page.locator('.enter').click();
  await page.waitForTimeout(5000);
  const [chat, other] = await page.evaluate(async () => { const all = (await window.engine.state()).conversations; return ['ten', 'other'].map((title) => all.find((one) => one.title === title).id); });
  await page.waitForTimeout(500);
  const all = [...ids, 'pm'].map((id) => [chat, id]).concat(ids.slice(0, 3).map((id) => [other, id]));
  const go = async (words) => { for (const [c, id] of all) await page.evaluate(([where, to, what]) => window.engine.send(where, to, what), [c, id, words]); await untilState(page, (s) => s.works.filter((one) => !one.waits).length >= 9, 60000); await page.waitForTimeout(4000); };
  await go('yourself slow');
  console.log(name, 'ten at work, nothing thought ', JSON.stringify(await frames(page)));
  await page.evaluate((c) => window.engine.stopAll(), chat);
  await untilState(page, (s) => !s.works.length);
  await go('yourself, long, slow, in steps');
  console.log(name, 'ten thinking, folded         ', JSON.stringify(await frames(page)));
  for (const one of await page.locator('.unfold').all()) await one.click();
  await page.waitForTimeout(1000);
  console.log(name, 'ten thinking, all opened     ', JSON.stringify(await frames(page)), 'open', await page.locator('.lively .course').count());
  await app.close();
}

// ---- a long talk
const data = 'out/course-perf-long';
let { app, page } = await start({ data });
const talk = await page.evaluate(async () => {
  const { engine } = window;
  await engine.setSettings({ welcomed: true });
  const project = await engine.addProject();
  const { id } = await engine.newConversation(project.id, 'long');
  for (let i = 0; i < 150; i++) await engine.sendToPm(id, 'table');
  await engine.newConversation(project.id, 'other');
  return id;
});
await untilState(page, (s) => !s.works.length && !s.queue.length, 240000);
const opening = async (what) => {
  await page.evaluate(() => sessionStorage.setItem('kept', JSON.stringify({ chat: 'full' })));
  await page.reload();
  await page.waitForFunction(() => window.officeDebug);
  await page.waitForTimeout(5000);
  if (!(await page.locator('.chats').count())) { if (await page.locator('.enter').count()) await page.locator('.enter').click(); await page.locator('.chat [data-do=full]').click(); }
  const times = [];
  for (let i = 0; i < 7; i++) {
    await page.locator('.chats button', { hasText: 'other' }).first().click();
    await page.waitForTimeout(500);
    times.push(await page.evaluate(() => new Promise((resolve) => {
      const button = [...document.querySelectorAll('.chats button')].find((one) => one.textContent.includes('long'));
      const begun = performance.now();
      button.click();
      const look = () => (document.querySelectorAll('.flow article').length > 5 ? requestAnimationFrame(() => resolve(performance.now() - begun)) : requestAnimationFrame(look));
      look();
    })));
    await page.waitForTimeout(500);
  }
  console.log(what, 'opening the talk, ms, median of 7:', times.toSorted((a, b) => a - b)[3].toFixed(0), 'lines', await page.locator('.facts-seen').count());
};
await opening('without courses   ');
await app.close();
{
  const db = new DatabaseSync(join(data, 'simulated.sqlite'));
  const parts = Array.from({ length: 160 }, (_, n) => ({ n, what: 'thought', text: 'eine Zeile '.repeat(110) }));
  const answers = db.prepare("SELECT seq FROM events WHERE conversation = ? AND type = 'message' ORDER BY seq").all(talk);
  console.log('messages', answers.length, 'letters in each course', JSON.stringify(parts).length);
  const put = db.prepare('INSERT INTO courses (id, key, conversation, task, ended, simulated, head, parts) VALUES (?, ?, ?, NULL, 1, 1, ?, ?)');
  const last = db.prepare('INSERT INTO events (at, conversation, employee, task, simulated, type, data) VALUES (?, ?, ?, NULL, 1, ?, ?)');
  for (let i = 0; i < 150; i++) {
    const head = { id: `K${i}`, conversationId: talk, employeeId: 'pm', taskId: null, version: 9, startedAt: 1, endedAt: 60000, ended: 'done', steps: Array.from({ length: 10 }, (_, n) => ({ text: `step ${n}`, state: 'done' })), left: 0, files: 2, commands: 3 };
    put.run(head.id, `pm:${talk}`, talk, JSON.stringify(head), JSON.stringify(parts));
    last.run(1, talk, 'pm', 'course', JSON.stringify({ id: head.id }));
  }
  db.close();
}
({ app, page } = await start({ data, fresh: false }));
await opening('with 150 full ones');
await app.close();
