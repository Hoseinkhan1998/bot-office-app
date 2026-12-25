// Every way of getting from one thing to the next, one at a time and looked at body by
// body: each desk to each place and back, coming, leaving, and being called to work in
// the middle of anything.
import { DemoSource } from '../../src/shared/office/demo';
import { DRINK, SEATS } from '../../src/shared/office/spots';
import { World, type Scene } from '../../src/shared/office/world';
import { Bodies, type Fault } from './check';

const DT = 1 / 30;

export interface Stage {
  source: DemoSource;
  world: World;
  bodies: Bodies;
  /** Runs on for so many seconds, or until something is true; how long that took. */
  run(seconds: number, until?: () => boolean): number;
}

/** A quiet office in which only what is asked for happens. */
export function stage(seed = 1): Stage {
  const source = new DemoSource(seed);
  source.setEnabled(false);
  const world = new World(source, { seed });
  world.calm = true;
  const bodies = new Bodies(world);
  const run = (seconds: number, until?: () => boolean) => {
    let t = 0;
    for (; t < seconds; t += DT) {
      if (until?.()) return t;
      world.step(DT);
      bodies.look();
    }
    return t;
  };
  run(1);
  return { source, world, bodies, run };
}

/** Leaves only these places free, so chance has no say in where someone goes. */
export function only(world: World, places: string[]): void {
  for (const { id } of [...SEATS, ...DRINK]) if (!places.includes(id)) world.reserved.set(id, 'nobody');
}

export interface Seen {
  name: string;
  faults: Fault[];
  /** Whether it really came about and ended where it should. */
  done: boolean;
  /** Seconds back to the desk, when it was called. */
  back?: number;
}

const home = (world: World, id: string) => {
  const a = world.actors.get(id)!;
  return a.where === 'desk' && a.sit === 1 && (a.gesture === 'work' || a.scene === 'desk');
};

/** From this desk to that place and back again. */
export function trip(id: string, scene: Scene, place: string): Seen {
  const { world, bodies, run } = stage();
  only(world, [place]);
  world.request(id, scene);
  let there = false;
  const a = world.actors.get(id)!;
  run(90, () => {
    there ||= a.seat?.id === place || (a.where === 'floor' && a.scene === 'coffee' && a.gesture === 'sip');
    return there && home(world, id);
  });
  return { name: `${id} ${scene} ${place}`, faults: bodies.faults, done: there && home(world, id) };
}

/** Someone leaves with the box, and somebody new takes the desk. */
export function changeOfDesk(id: string): Seen {
  const { source, world, bodies, run } = stage();
  source.remove(id);
  run(60, () => !world.actors.has(id));
  const gone = !world.actors.has(id);
  const added = source.add('developer');
  run(60, () => added.ok && world.actors.has(added.id) && !world.actors.get(added.id)!.arriving);
  run(2);
  return { name: `${id} leaves, another comes`, faults: bodies.faults, done: gone && added.ok && home(world, added.id) };
}

/** Called to work so many seconds into a scene. */
export function called(id: string, scene: Scene, after: number, place?: string): Seen {
  const { source, world, bodies, run } = stage(1 + Math.round(after * 10));
  if (place) only(world, [place]);
  world.request(id, scene);
  run(after);
  source.setActivity(id, 'coding');
  const back = run(60, () => home(world, id) && world.actors.get(id)!.gesture === 'work');
  run(1);
  return { name: `${id} called ${after} s into ${scene}${place ? ` ${place}` : ''}`, faults: bodies.faults, done: home(world, id), back };
}
