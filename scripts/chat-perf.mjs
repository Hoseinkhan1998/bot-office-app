// Frame rate and typing with the chat open at 1920x1080 while three simulated people work, first uncapped, then with vsync.
// Usage: node scripts/chat-perf.mjs
import { start, untilState } from './shell.mjs';

for (const [name, args] of [['uncapped', ['--disable-gpu-vsync', '--disable-frame-rate-limit']], ['vsync', []]]) {
  const { app, page } = await start({ data: 'out/chat-perf', args });
  await page.evaluate(async () => {
    await window.engine.setSettings({ welcomed: true, maxAgents: 6 });
    const { id } = await window.engine.addProject();
    const look = { color: '#19b3a3', antenna: 'ball', headphones: 'cups', face: 'happy', glasses: false, star: false, bowtie: false };
    for (const [i, desk] of ['green', 'blue', 'pink', 'purple', 'orange', 'red'].entries()) {
      const { id: to } = await window.engine.saveEmployee({ name: `P${i}`, title: `Developer ${i}`, job: '', provider: 'fake', model: '', effort: null, level: i ? 'read' : 'ask', approver: 'ceo', extra: '', look, desk, role: 'developer' });
      const { routes } = await window.engine.state();
      await window.engine.setRoutes([...routes, { from: 'pm', to }]);
    }
    // a long conversation above
    const { id: chat } = await window.engine.newConversation(id, 'perf');
    for (let i = 0; i < 25; i++) { await window.engine.sendToPm(chat, 'table'); await new Promise((done) => setTimeout(done, 60)); }
  });
  await page.reload();
  await page.waitForFunction(() => window.officeDebug);
  await page.locator('.enter').click();
  await page.locator('.composer textarea').fill('three slow notes');
  await page.keyboard.press('Enter');
  await untilState(page, (s) => s.tasks.filter((one) => one.status === 'running').length === 3);
  await page.waitForTimeout(3000);
  const measure = (typing) => page.evaluate((write) => new Promise((resolve) => {
    const area = document.querySelector('.composer textarea');
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    const times = [];
    const keys = [];
    let last = 0;
    const tick = (now) => {
      times.push(now);
      if (now - times[0] > 8000) {
        const sort = (list) => list.toSorted((a, b) => a - b);
        const deltas = sort(times.slice(1).map((t, i) => t - times[i]));
        const cost = sort(keys);
        return resolve({ fps: Math.round((1000 * deltas.length) / (times.at(-1) - times[0])), p99ms: +deltas[Math.floor(deltas.length * 0.99)].toFixed(1), worstMs: +deltas.at(-1).toFixed(1), ...(cost.length && { keyMedianMs: +cost[cost.length >> 1].toFixed(1), keyWorstMs: +cost.at(-1).toFixed(1) }) });
      }
      if (write && now - last > 70) {
        // one key: from the input event to the frame after it
        last = now;
        const begun = performance.now();
        setter.call(area, `${area.value.slice(-200)}ن`);
        area.dispatchEvent(new Event('input', { bubbles: true }));
        requestAnimationFrame(() => keys.push(performance.now() - begun));
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }), typing);
  console.log(name, 'resting', JSON.stringify(await measure(false)));
  console.log(name, 'typing ', JSON.stringify(await measure(true)), 'working', await page.evaluate(() => window.engine.state().then((s) => s.tasks.filter((one) => one.status === 'running').length)));
  await app.close();
}
