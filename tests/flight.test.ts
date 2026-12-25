import { describe, expect, it } from 'vitest';
import type { EngineEvent } from '../src/shared/engine-types';
import { DemoSource } from '../src/shared/office/demo';
import { along, APART, arcBetween, endOf, flaws, Flights, LANDS, LASTS, passedBy, type Passed } from '../src/shared/office/flight';
import { DESKS } from '../src/shared/office/spots';
import { World } from '../src/shared/office/world';

const event = (type: string, data: Record<string, unknown>, more: Partial<EngineEvent> = {}): EngineEvent =>
  ({ seq: 1, at: 0, type, conversationId: 'c', employeeId: null, taskId: null, data, ...more }) as EngineEvent;

function room({ reduced = false } = {}) {
  const source = new DemoSource(3);
  source.setEnabled(false);
  const world = new World(source, { seed: 3, reduced });
  world.calm = true;
  const clock = { now: 0 };
  const flights = new Flights(world, () => clock.now);
  const run = (seconds: number, each?: () => void): void => {
    for (let t = 0; t < seconds - 1e-9; t += 0.05) { clock.now += 50; source.tick(0.05); world.step(0.05); flights.step(0.05); each?.(); }
  };
  return { source, world, flights, clock, run };
}
const work: Passed = { kind: 'task', from: 'pm', to: 'blue' };

describe('what flies', () => {
  it('is what the engine says passed, with the people it names', () => {
    const passed = (what: string, status?: string) => passedBy(event('handover', { from: 'a', to: 'b', what, status }));
    expect(passed('task')).toEqual({ kind: 'task', from: 'a', to: 'b' });
    expect(passed('return')?.kind).toBe('return');
    expect(passed('report', 'reported')?.kind).toBe('report');
    // work that did not get done never looks finished
    for (const status of ['failed', 'blocked', undefined]) expect(passed('report', status)?.kind).toBe('failed');
    // the user's own wish is no failure
    expect(passed('report', 'stopped')?.kind).toBe('stopped');
  });

  it('includes the words between the CEO and the PM, and nobody else\'s', () => {
    expect(passedBy(event('message', { from: 'ceo', text: 'x' }))).toEqual({ kind: 'message', from: 'ceo', to: 'pm' });
    expect(passedBy(event('message', { from: 'pm', text: 'x' }))).toEqual({ kind: 'answer', from: 'pm', to: 'ceo' });
    expect(passedBy(event('message', { from: 'anna', text: 'x' }))).toBeNull();
    expect(passedBy(event('message', { from: 'pm', text: 'x' }, { taskId: 'T1' }))).toBeNull();
  });

  it('is nothing else', () => {
    for (const type of ['task', 'tool-started', 'turn-ended', 'approval', 'question', 'apart', 'note']) expect(passedBy(event(type, { from: 'a', to: 'b' }))).toBeNull();
    // the answer while it is being written
    expect(passedBy(event('message', { from: 'pm' }, { seq: null }))).toBeNull();
  });
});

describe('a flight', () => {
  it('goes from desk to desk, lands once and is over', () => {
    const o = room();
    o.flights.send(work);
    o.run(0.05);
    const [flight] = o.flights.active;
    const [pm, blue] = ['pm', 'blue'].map((id) => DESKS.find((desk) => desk.id === id)!);
    expect(along(flight!.arc, 0)).toEqual(endOf(pm!, blue!));
    expect(along(flight!.arc, 1)).toEqual(endOf(blue!, pm!));
    o.run(LANDS - 0.1);
    expect(o.world.actors.get('blue')!.got).toBe(-Infinity);
    o.run(0.2);
    expect(o.world.time - o.world.actors.get('blue')!.got).toBeLessThan(0.2);
    o.run(LASTS - LANDS);
    expect(o.flights.active).toEqual([]);
  });

  it('reaches somebody who is busy, and the desk of somebody who is away, and moves nobody', () => {
    const o = room();
    o.source.setActivity('green', 'coding');
    o.world.calm = false;
    o.world.request('blue', 'coffee');
    o.run(15);
    const blue = o.world.actors.get('blue')!;
    expect(blue.where).toBe('floor');
    o.flights.send(work);
    o.flights.send({ ...work, to: 'green' });
    o.run(0.05);
    expect(o.flights.active[0]!.arc[3]).toEqual(endOf(blue.desk, DESKS.find((desk) => desk.id === 'pm')!));
    o.run(2.5, () => expect(['pm', 'green'].map((id) => o.world.actors.get(id)!.where)).toEqual(['desk', 'desk']));
    expect(o.world.actors.get('green')!.got).toBeGreaterThan(0);
    expect(o.world.actors.get('green')!.gesture).toBe('work');
  });

  it('starts after the one before it, in order', () => {
    const o = room();
    const to = ['blue', 'green', 'red', 'pink', 'orange', 'purple'];
    for (const id of to) o.flights.send({ ...work, to: id });
    const starts = new Map<string, number>();
    o.run(6, () => { for (const one of o.flights.active) if (!starts.has(one.to)) starts.set(one.to, o.world.time); });
    expect([...starts.keys()]).toEqual(to);
    const times = [...starts.values()];
    for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeGreaterThan(APART - 0.01);
  });

  it('is not shown later when the office was covered or the window was away', () => {
    const o = room();
    o.run(1);
    o.flights.send(work);
    o.run(0.3);
    o.flights.watch(false);
    expect(o.flights.active).toEqual([]);
    o.flights.send(work);
    o.flights.watch(true);
    o.run(1);
    expect(o.flights.active).toEqual([]);
    // hidden: no pictures, while the engine goes on
    o.flights.send(work);
    o.run(0.3);
    o.flights.send({ ...work, to: 'red' });
    o.clock.now += 60_000;
    o.flights.send({ ...work, to: 'pink' });
    o.run(0.05);
    expect(o.flights.active.map((one) => one.to)).toEqual(['pink']);
  });

  it('is only a glow when motion is reduced', () => {
    const o = room({ reduced: true });
    o.flights.send(work);
    o.run(0.05);
    expect(o.flights.active[0]!.still).toBe(true);
    o.run(LASTS);
    expect(o.world.actors.get('blue')!.got).toBe(-Infinity);
  });

  it('forgets people who are not here', () => {
    const o = room();
    o.flights.send({ ...work, to: 'nobody' });
    o.flights.send({ ...work, to: 'pm' });
    o.run(1);
    expect(o.flights.active).toEqual([]);
  });

  it('passes no wall and hardly a face, between any two desks', () => {
    for (const a of DESKS) for (const b of DESKS) {
      if (a === b) continue;
      const { wall, face, outside } = flaws(arcBetween(a, b));
      expect([a.id, b.id, wall, face < 1.5, outside < 2]).toEqual([a.id, b.id, 0, true, true]);
    }
  });
});

it('the simulated office sends its pretended work the ways of real work', () => {
  const source = new DemoSource(5);
  const seen: Passed[] = [];
  source.onPassed = (one) => seen.push(one);
  for (let t = 0; t < 1800; t++) source.tick(1);
  expect(new Set(seen.map((one) => one.kind))).toEqual(new Set(['task', 'report', 'return', 'failed', 'message', 'answer']));
  for (const { kind, from, to } of seen) {
    expect(from === 'pm' || to === 'pm').toBe(true);
    expect(from === 'ceo' || to === 'ceo').toBe(kind === 'message' || kind === 'answer');
  }
});
