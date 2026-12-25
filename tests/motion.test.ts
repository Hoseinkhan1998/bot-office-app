// Nobody walks through anything: the same check as scripts/motion-check.mjs, over every
// transition one by one.
import { describe, expect, it } from 'vitest';
import { findPath } from '../src/shared/office/floor';
import { chairOn, comingOut, DESKS, DRINK, EMPLOYEE_DESKS, SEATS } from '../src/shared/office/spots';
import type { Scene } from '../src/shared/office/world';
import { summary } from './bodies/check';
import { called, changeOfDesk, only, stage, trip, type Seen } from './bodies/transitions';

const LONG = 300_000;
const clean = (seen: Seen) => {
  expect(summary(seen.faults), seen.name).toEqual([]);
  expect(seen.done, `${seen.name} came about`).toBe(true);
};

describe('every desk has a way of its own', () => {
  it.each(DESKS.map((d) => d.id))('%s: rolls out, gets up in front of the chair, sits down again', (id) => {
    const desk = DESKS.find((d) => d.id === id)!;
    // it stands where its chair is not, and the way from there is open
    const chair = chairOn(desk, comingOut(desk, 1)) as { x: number; z: number; front: number };
    expect(Math.hypot(desk.stand[0] - chair.x, desk.stand[1] - chair.z)).toBeGreaterThan(chair.front + 0.04);
    expect(findPath(desk.approach, DRINK[0]!.at)).not.toBeNull();
  }, LONG);

  const places = [...SEATS.map((s) => ['sofa', s.id]), ...DRINK.map((d) => ['coffee', d.id])] as [Scene, string][];
  it.each(EMPLOYEE_DESKS.map((d) => d.id))('%s: to every seat and stand and back', (id) => {
    for (const [scene, place] of places) clean(trip(id, scene, place));
  }, LONG);

  it('the PM gets coffee', () => {
    for (const { id } of DRINK) clean(trip('pm', 'coffee', id));
  }, LONG);

  it.each(EMPLOYEE_DESKS.map((d) => d.id))('%s: leaves with the box, and somebody new comes', (id) => clean(changeOfDesk(id)), LONG);
});

describe('called to work in the middle of anything', () => {
  const scenes: [Scene, number, string?][] = [
    ['coffee', 40, 'drink-near'], ['coffee', 40, 'sofa-right'], ['sofa', 30, 'sofa-left'], ['sofa', 30, 'armchair-left'], ['sofa', 30, 'armchair-right'],
    ['together', 30], ['phone', 10], ['stretch', 5], ['spin', 5], ['doze', 12],
  ];
  it.each(scenes)('%s for %s s %s', (scene, seconds, place) => {
    for (let after = 0.4, n = 0; after < seconds; after += 1.7, n++) {
      const seen = called(EMPLOYEE_DESKS[n % EMPLOYEE_DESKS.length]!.id, scene, after, place);
      clean(seen);
      expect(seen.back, seen.name).toBeLessThan(11);
    }
  }, LONG);
});

describe('two in a narrow place', () => {
  it('one waits or goes round, and both get where they are going', () => {
    for (const lead of [0, 1, 2, 3, 4, 5, 6]) {
      const { source, world, bodies, run } = stage(lead + 1);
      only(world, ['armchair-left', 'sofa-left']);
      // red comes home past the armchairs while green and blue come the other way
      world.request('red', 'sofa');
      run(20, () => world.actors.get('red')!.where === 'seat');
      run(2);
      world.request('green', 'coffee');
      run(lead);
      source.setActivity('red', 'coding');
      world.request('blue', 'phone');
      const back = run(40, () => world.actors.get('red')!.gesture === 'work');
      expect(summary(bodies.faults), `lead ${lead}`).toEqual([]);
      expect(back, `lead ${lead}`).toBeLessThan(15);
      run(90, () => world.actors.get('green')!.scene === 'desk');
      expect(world.actors.get('green')!.scene, `lead ${lead}`).toBe('desk');
      expect(summary(bodies.faults), `lead ${lead}`).toEqual([]);
    }
  }, LONG);
});
