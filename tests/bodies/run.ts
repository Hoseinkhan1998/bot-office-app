// Many random half hours, looked at body by body. Used through scripts/motion-check.mjs.
import { DemoSource } from '../../src/shared/office/demo';
import { World } from '../../src/shared/office/world';
import { Bodies, type Fault } from './check';

export interface Outcome {
  seed: number;
  faults: Fault[];
  stuck: string[];
  /** Longest way back to the desk after a call to work, in seconds. */
  slowest: number;
  slowestAt: string;
  scenes: Record<string, number>;
}

/** Half an hour with work, idle life, arrivals and departures. */
export function halfHour(seed: number, seconds = 1800, dt = 1 / 30): Outcome {
  const source = new DemoSource(seed);
  const world = new World(source, { seed });
  const bodies = new Bodies(world);
  const rnd = (n: number) => (seed * 7919 + n * 104729) % 1000;
  const since = new Map<string, number>();
  const called = new Map<string, number>();
  const before = new Map<string, string>();
  const scenes: Record<string, number> = {};
  const stuck: string[] = [];
  let slowest = 0;
  let slowestAt = '';
  const where = new Map<string, string>();
  let n = 0;
  let next = 20;
  while (world.time < seconds) {
    if (world.time > next) {
      next += 25 + (rnd(++n) % 40);
      const staff = source.list().filter((r) => r.role !== 'pm' && r.role !== 'ceo');
      if (staff.length > 3 && rnd(n + 1) % 2) source.remove(staff[rnd(n + 2) % staff.length]!.id);
      else source.add('developer');
    }
    source.tick(dt);
    world.step(dt);
    bodies.look();
    for (const a of world.actors.values()) {
      if (before.get(a.id) !== a.scene) scenes[a.scene] = (scenes[a.scene] ?? 0) + 1;
      before.set(a.id, a.scene);
      if (a.where !== 'floor') since.delete(a.id);
      else if (!since.has(a.id) || where.get(a.id) !== `${a.x},${a.z}`) since.set(a.id, world.time);
      else if (world.time - since.get(a.id)! > 40) {
        stuck.push(`${a.id} (${a.scene}) at ${a.x.toFixed(2)},${a.z.toFixed(2)} t=${world.time.toFixed(1)} seed ${seed}`);
        since.set(a.id, world.time);
      }
      where.set(a.id, `${a.x},${a.z}`);
      const away = a.activity !== 'idle' && !a.arriving && !a.leaving && a.where !== 'queued' && !(a.where === 'desk' && a.gesture === 'work');
      if (!away) called.delete(a.id);
      else if (!called.has(a.id)) called.set(a.id, world.time);
      else if (world.time - called.get(a.id)! > slowest) {
        slowest = world.time - called.get(a.id)!;
        slowestAt = `${a.id} ${a.scene}/${a.where}/${a.gesture} t=${called.get(a.id)!.toFixed(1)} seed ${seed}`;
      }
    }
  }
  return { seed, faults: bodies.faults, stuck, slowest, slowestAt, scenes };
}

if (process.argv[2] === 'seeds') {
  for (const seed of process.argv.slice(3).map(Number)) process.stdout.write(`${JSON.stringify(halfHour(seed))}\n`);
}
