// Adds and removes robots over and over in the built app, moving time on by hand,
// and reports whether memory keeps growing. Usage: node scripts/memory.mjs [cycles]
import { _electron as electron } from '@playwright/test';

const cycles = Number(process.argv[2] ?? 40);
const app = await electron.launch({
  args: ['.', '--force-device-scale-factor=1', '--js-flags=--expose-gc', '--enable-precise-memory-info'],
  env: { ...process.env, BOT_OFFICE_DEBUG: '1', BOT_OFFICE_DEMO: '1' },
});
const page = await app.firstWindow();
await page.waitForFunction(() => window.officeDebug, null, { timeout: 30000 });
await page.waitForTimeout(2000);
await page.evaluate(() => {
  const { source, runtime } = window.officeDebug.office;
  runtime.paused = true;
  source.setEnabled(false);
});

/** One robot walks out and a new one walks in. */
const cycle = () =>
  page.evaluate(async () => {
    const { source, world, runtime } = window.officeDebug.office;
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    const run = async (test) => {
      for (let i = 0; i < 4000 && !test(); i++) {
        runtime.advance(0.1);
        if (i % 5 === 0) await frame();
      }
      if (!test()) throw new Error('never finished');
    };
    const gone = source.list().find((r) => r.role !== 'pm' && r.role !== 'ceo');
    source.remove(gone.id);
    await run(() => !world.actors.has(gone.id));
    const added = source.add('developer');
    await run(() => {
      const actor = world.actors.get(added.id);
      return actor && !actor.arriving;
    });
    await frame();
  });

const sample = async (label) => {
  const data = await page.evaluate(() => {
    globalThis.gc?.();
    const { geometries, textures } = window.officeDebug.stats();
    return { heapMB: Math.round(performance.memory.usedJSHeapSize / 1048576), geometries, textures };
  });
  console.log(label.padEnd(10), JSON.stringify(data));
};

// every desk gets a new owner once before counting starts
for (let i = 0; i < 6; i++) await cycle();
await sample('start');
for (let i = 1; i <= cycles; i++) {
  await cycle();
  if (i % 10 === 0) await sample(`after ${i}`);
}
await app.close();
