import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { usageOf } from '../src/engine/adapters/claude';
import { Engine } from '../src/engine/engine';
import { isNewer } from '../src/shared/version';
import { office, root, until, who } from './office';

test('the usage of Claude Code reads like that of the others', () => {
  const resets = '2026-12-25T12:20:00.000Z';
  expect(usageOf({ rate_limits_available: true, rate_limits: { five_hour: { utilization: 13.4, resets_at: resets }, seven_day: { utilization: 2, resets_at: null }, seven_day_opus: null } }))
    .toEqual([{ name: '5 hours', usedPercent: 13, resetsAt: Date.parse(resets) }, { name: 'Weekly', usedPercent: 2, resetsAt: null }]);
  expect(usageOf({ rate_limits_available: false, rate_limits: { five_hour: { utilization: 1 } } })).toEqual([]);
  expect(usageOf({})).toEqual([]);
});

test('versions are compared as numbers', () => {
  expect(isNewer('2.1.358', '2.1.311')).toBe(true);
  expect(isNewer('0.180.0', '0.99.9')).toBe(true);
  expect(isNewer('1.6.4', '1.6.4')).toBe(false);
  expect(isNewer('1.6.3', '1.6.4')).toBe(false);
});

test('the address of an account goes to the window and into no file', async () => {
  const o = await office({ PM: (agent) => agent.say('hello') });
  o.adapter.account = { address: 'ceo.private@example.com', plan: 'pro' };
  expect((await o.engine.identity('fake')).address).toBe('ceo.private@example.com');
  o.engine.sendToPm(o.chat, 'hi');
  await until(() => o.log.some((event) => event.type === 'turn-ended'));
  expect(JSON.stringify(o.log)).not.toContain('ceo.private');
  expect(JSON.stringify(o.adapter.opened)).not.toContain('ceo.private');
  await o.engine.close();
  for (const name of readdirSync(root, { recursive: true, withFileTypes: true }).filter((one) => one.isFile())) {
    expect(readFileSync(join(name.parentPath, name.name)).includes('ceo.private')).toBe(false);
  }
});

test('the newest version is asked for once a day, and silence is no news', async () => {
  const o = await office({ PM: () => {} });
  let asked = 0;
  o.adapter.newest = async () => { asked++; return asked === 1 ? '1.0.0' : null; };
  expect(await o.engine.newest('fake')).toEqual({ version: '1.0.0', command: 'fake update', byHand: false });
  await o.engine.newest('fake');
  expect(asked).toBe(1);
  o.clock.now += 86_400_000;
  expect((await o.engine.newest('fake'))?.version).toBe('1.0.0');
  expect(asked).toBe(2);
});

test('nothing is updated under the hands of someone who works, and nobody starts during an update', async () => {
  let go = (): void => {};
  const o = await office({ PM: (agent) => new Promise<void>((done) => { go = done; void agent.stopped.then(done); }) });
  o.engine.sendToPm(o.chat, 'hi');
  await until(() => o.adapter.live === 1);
  await expect(o.engine.update('fake')).rejects.toMatchObject({ code: 'tool-busy' });
  go();
  await until(() => !o.engine.busy(who(o, 'pm')));
  let end = (): void => {};
  o.adapter.latest = '1.0.0';
  o.adapter.update = async () => { expect(o.adapter.live).toBe(0); await new Promise<void>((done) => { end = done; }); o.adapter.version = '1.0.0'; };
  const updating = o.engine.update('fake');
  o.engine.sendToPm(o.chat, 'again');
  await new Promise((done) => setTimeout(done, 60));
  expect(o.adapter.live).toBe(0);
  end();
  expect((await updating).version).toBe('1.0.0');
  await until(() => o.adapter.live === 1);
  go();
});

test('an office with the old limit of three gets six, another choice stays', async () => {
  for (const [old, now] of [[3, 6], [2, 2]] as const) {
    const file = join(root, `old-${old}.sqlite`);
    const first = await Engine.start({ file, adapters: {} });
    first.setSettings({ maxAgents: old });
    await first.close();
    // as 1.0.0 left it
    const db = new DatabaseSync(file);
    db.exec(`DROP TABLE kept; DROP TABLE courses; DROP TABLE people; DROP TABLE lines; DROP TABLE away; DROP TABLE proposals; CREATE TABLE employees (id TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE routes ("from" TEXT NOT NULL, "to" TEXT NOT NULL, data TEXT NOT NULL DEFAULT '{}', PRIMARY KEY ("from", "to")); PRAGMA user_version = 6;`);
    db.close();
    const next = await Engine.start({ file, adapters: {} });
    expect(next.settings().maxAgents).toBe(now);
    await next.close();
  }
});
