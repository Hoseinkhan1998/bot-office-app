import { describe, expect, it, vi } from 'vitest';
import { DemoSource } from '../src/shared/office/demo';
import { isSolid } from '../src/shared/office/floor';
import { DESKS, SEATS } from '../src/shared/office/spots';
import { World, type Actor, type Scene } from '../src/shared/office/world';

vi.setConfig({ testTimeout: 60_000 });

const DT = 0.05;

function office(seed = 1, demo = true) {
  const source = new DemoSource(seed);
  if (!demo) source.setEnabled(false);
  const world = new World(source, { seed });
  return { source, world };
}

const run = (o: ReturnType<typeof office>, seconds: number, each?: () => void) => {
  for (let t = 0; t < seconds; t += DT) {
    o.source.tick(DT);
    o.world.step(DT);
    each?.();
  }
};

/** Runs until `done`, returning the time it took; fails after `limit` seconds. */
function until(o: ReturnType<typeof office>, done: () => boolean, limit = 120): number {
  for (let t = 0; t < limit; t += DT) {
    if (done()) return t;
    o.source.tick(DT);
    o.world.step(DT);
  }
  throw new Error('never happened');
}

const actor = (o: ReturnType<typeof office>, id: string) => o.world.actors.get(id)!;
const atDesk = (a: Actor) => a.where === 'desk' && !a.away && a.mug === 'desk' && !a.holding;

describe('the office', () => {
  it('starts full, seated and about half busy', () => {
    const o = office();
    expect(o.world.actors.size).toBe(8);
    expect([...o.world.actors.values()].every((a) => a.where === 'desk')).toBe(true);
    expect([...o.world.actors.values()].filter((a) => a.activity !== 'idle').length).toBe(4);
  });

  it('refuses a seventh employee with a reason, and keeps the PM and the CEO', () => {
    const o = office();
    expect(o.source.add('writer')).toEqual({ ok: false, reason: 'full' });
    expect(o.source.remove('pm')).toEqual({ ok: false, reason: 'permanent' });
    expect(o.source.remove('ceo')).toEqual({ ok: false, reason: 'permanent' });
  });

  it('never lets two robots have the same seat, or more than three employees be away', () => {
    const o = office(3, false);
    let most = 0;
    run(o, 900, () => {
      most = Math.max(most, o.world.away);
      const taken = [...o.world.actors.values()].filter((a) => a.seat).map((a) => a.seat!.id);
      expect(new Set(taken).size).toBe(taken.length);
    });
    expect(most).toBeGreaterThan(1);
    expect(most).toBeLessThanOrEqual(3);
  });

  it('plays every idle scene and never the same one twice in a row', () => {
    const o = office(5, false);
    const history = new Map<string, Scene[]>();
    const before = new Map<string, Scene>();
    run(o, 1800, () => {
      for (const a of o.world.actors.values()) {
        if (a.scene !== before.get(a.id) && a.scene !== 'desk') history.set(a.id, [...(history.get(a.id) ?? []), a.scene]);
        before.set(a.id, a.scene);
      }
    });
    const seen = new Set([...history.values()].flat());
    for (const scene of ['coffee', 'sofa', 'phone', 'together', 'stretch', 'spin', 'doze'] as const) expect(seen).toContain(scene);
    for (const [id, scenes] of history) {
      if (id === 'ceo') continue;
      scenes.slice(1).forEach((s, i) => expect(`${id}:${s}`).not.toBe(`${id}:${scenes[i]}`));
    }
  });

  it('brings a robot back to its desk within about ten seconds from any point of any scene', () => {
    let worst = 0;
    const slow: string[] = [];
    for (const scene of ['coffee', 'sofa', 'together', 'phone', 'spin', 'doze', 'stretch'] as const) {
      for (const delay of [0, 0.4, 1.2, 2.5, 4, 6, 9, 12, 16]) {
        const o = office(11 + Math.round(delay * 10), false);
        let who: Actor | undefined;
        until(o, () => Boolean((who = [...o.world.actors.values()].find((a) => a.scene === scene && a.role !== 'pm'))), 900);
        run(o, delay);
        o.source.setActivity(who!.id, 'coding');
        o.world.step(DT);
        expect(who!.activity).toBe('coding'); // the state changes at once
        const took = until(o, () => atDesk(who!) && who!.gesture === 'work', 40);
        worst = Math.max(worst, took);
        if (took > 10) slow.push(`${scene} after ${delay}s: ${took.toFixed(1)}s`);
      }
    }
    expect(slow).toEqual([]);
    expect(worst).toBeLessThanOrEqual(10);
  });

  it('can have a robot removed at any moment of its arrival', () => {
    for (const delay of [0, 0.5, 1, 2, 3.5, 5, 6.5, 8, 10, 12]) {
      const o = office(2, false);
      o.source.remove('green');
      until(o, () => o.world.desks.get('green')!.owner === null);
      const added = o.source.add('writer');
      if (!added.ok) throw new Error(added.reason);
      run(o, delay + DT);
      o.source.remove(added.id);
      until(o, () => !o.world.actors.has(added.id), 90);
      expect(o.world.desks.get('green')).toMatchObject({ owner: null, items: 0, screen: false });
      expect([...o.world.reserved.values()]).not.toContain(added.id);
    }
  });

  it('can have a robot removed from the middle of an idle scene', () => {
    for (const scene of ['coffee', 'sofa', 'together'] as const) {
      const o = office(9, false);
      let who: Actor | undefined;
      until(o, () => Boolean((who = [...o.world.actors.values()].find((a) => a.scene === scene && a.role !== 'pm'))), 900);
      run(o, 3);
      o.source.remove(who!.id);
      until(o, () => !o.world.actors.has(who!.id), 90);
      run(o, 60);
    }
  });

  it('queues newcomers at the door while desks are still being cleared', () => {
    const o = office(4, false);
    const ids = ['green', 'blue', 'pink'];
    for (const id of ids) o.source.remove(id);
    const added = [o.source.add('writer'), o.source.add('writer'), o.source.add('writer')];
    expect(added.every((r) => r.ok)).toBe(true);
    let most = 0;
    until(o, () => {
      const through = [...o.world.actors.values()].filter((a) => a.arriving && a.where === 'floor' && a.x > 6).length;
      most = Math.max(most, through);
      return o.world.actors.size === 8 && [...o.world.actors.values()].every((a) => !a.arriving && !a.leaving);
    }, 240);
    expect(most).toBeLessThanOrEqual(1);
    for (const desk of DESKS) expect(o.world.desks.get(desk.id)!.owner).not.toBeNull();
  });

  it('with motion reduced, stays at its desk and only fades in and out', () => {
    const source = new DemoSource(1);
    const world = new World(source, { reduced: true });
    const o = { source, world };
    run(o, 300, () => expect([...world.actors.values()].every((a) => a.where === 'desk')).toBe(true));
    source.remove('red');
    until(o, () => !world.actors.has('red'));
    const added = source.add('writer');
    if (!added.ok) throw new Error(added.reason);
    world.step(DT);
    expect(actor(o, added.id)).toMatchObject({ where: 'desk' });
    expect(actor(o, added.id).fade).toBeLessThan(0.2);
    run(o, 3);
    expect(actor(o, added.id).fade).toBe(1);
  });
});

describe('a long fast run', () => {
  // 49 once walked through a corner of the sofa
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 49])('half an hour with arrivals and departures, seed %i', (seed) => {
    const o = office(seed);
    const rnd = (n: number) => (seed * 7919 + n * 104729) % 1000;
    let n = 0;
    let next = 20;
    const since = new Map<string, number>();
    const problems = new Set<string>();
    run(o, 1800, () => {
      const world = o.world;
      if (world.time > next) {
        next += 25 + (rnd(++n) % 40);
        const staff = o.source.list().filter((r) => r.role !== 'pm' && r.role !== 'ceo');
        if (staff.length > 3 && rnd(n + 1) % 2) o.source.remove(staff[rnd(n + 2) % staff.length]!.id);
        else o.source.add('developer');
      }
      const walking = [...world.actors.values()].filter((a) => a.where === 'floor');
      for (const a of walking) {
        // nobody inside furniture, walls or a closed door
        if (a.sit === 0 && isSolid(a.x, a.z) && a.x < 6.45) problems.add(`solid ${a.id} at ${a.x.toFixed(2)},${a.z.toFixed(2)}`);
        if (Math.abs(a.x - 6.45) < 0.15 && world.doors.entrance < 0.6) problems.add(`closed entrance ${a.id}`);
        if (Math.abs(a.z + 14.4) < 0.12 && a.x < 0.7 && a.x > -0.5 && world.doors.pm < 0.6) problems.add(`closed PM door ${a.id}`);
        for (const b of world.actors.values()) {
          if (b === a || b.where === 'queued' || b.where === 'seat') continue;
          if (Math.hypot(a.x - b.x, a.z - b.z) < 0.55) problems.add(`overlap ${a.id} ${b.id}`);
        }
      }
      // nobody is stuck: every trip ends
      for (const a of world.actors.values()) {
        const busy = a.where === 'floor' || (a.where === 'queued' && world.reserved.size === 0);
        if (!busy) since.delete(a.id);
        else if (!since.has(a.id)) since.set(a.id, world.time);
        else if (world.time - since.get(a.id)! > 60) problems.add(`stuck ${a.id} (${a.scene})`);
      }
      const seats = [...world.actors.values()].filter((a) => a.seat).map((a) => a.seat!.id);
      if (new Set(seats).size !== seats.length || seats.some((s) => !SEATS.some((x) => x.id === s))) problems.add('shared seat');
    });
    expect([...problems].slice(0, 12)).toEqual([]);
    expect(n).toBeGreaterThan(20);
  });
});


describe('another project comes to the front', () => {
  const people = (ids: string[]) => { const known = new DemoSource(1).list(); return known.filter((one) => one.id === 'ceo' || one.id === 'pm').concat(known.filter((one) => one.role !== 'pm' && one.role !== 'ceo').slice(0, ids.length).map((one, i) => ({ ...one, id: ids[i]!, activity: 'idle' as const }))); };

  it('has its people at their desks at once, whatever the others were doing, and nobody walks out', () => {
    const teams = [people(['a', 'b', 'c', 'd', 'e', 'f']), people(['b', 'g', 'c']), people([])];
    let front = 0;
    const world = new World(Object.assign(new DemoSource(1), { list: () => teams[front]! }), { seed: 9 });
    const step = (seconds: number): void => { for (let t = 0; t < seconds; t += DT) world.step(DT); };
    for (let i = 0; i < 60; i++) {
      step(7 + (i * 13) % 40);
      front = (front + 1 + (i % 2)) % teams.length;
      world.swap();
      const all = [...world.actors.values()];
      expect(all.map((one) => one.id).toSorted()).toEqual(teams[front]!.map((one) => one.id).toSorted());
      expect(all.every((one) => one.where === 'desk' && !one.leaving && !one.arriving)).toBe(true);
      expect(new Set(all.map((one) => one.desk.id)).size).toBe(all.length);
      expect(all.every((one) => world.desks.get(one.desk.id)!.owner === one.id)).toBe(true);
    }
    // and life goes on
    step(200);
    expect(world.actors.size).toBe(teams[front]!.length);
  });
});
