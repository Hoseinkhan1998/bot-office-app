import { describe, expect, it } from 'vitest';
import { floorsOf, Ride, RIDE, wayTo } from '../src/shared/office/floors';

const list = (...ids: string[]) => ids.map((id) => ({ id }));

describe('floors', () => {
  it('stand in the order in which projects came, with what happens on each', () => {
    const state = {
      projects: [{ id: 'A', name: 'a' }, { id: 'B', name: 'b' }, { id: 'C', name: 'c' }, { id: 'D', name: 'd' }],
      conversations: [{ id: 'c1', projectId: 'A' }, { id: 'c2', projectId: 'B' }, { id: 'c3', projectId: 'C' }, { id: 'c4', projectId: 'D' }],
      works: [{ projectId: 'B', activity: 'coding' }],
      approvals: [{ status: 'pending', approver: 'ceo', conversationId: 'c3' }, { status: 'approved', approver: 'ceo', conversationId: 'c1' }, { status: 'pending', approver: 'E1', conversationId: 'c1' }],
      questions: [{ answer: null, conversationId: 'c2' }, { answer: 'x', conversationId: 'c1' }],
      proposals: [{ status: 'open', conversationId: 'c4' }, { status: 'hired', conversationId: 'c1' }],
    } as never;
    expect(floorsOf(state)).toEqual([
      { id: 'A', name: 'a', number: 1, works: false, waits: false }, { id: 'B', name: 'b', number: 2, works: true, waits: true }, { id: 'C', name: 'c', number: 3, works: false, waits: true }, { id: 'D', name: 'd', number: 4, works: false, waits: true },
    ]);
  });

  it('keep their sign while work lies between two turns or waits for a place', () => {
    const now = (works: object[]) => floorsOf({ projects: [{ id: 'A', name: 'a' }, { id: 'B', name: 'b' }], conversations: [], works, approvals: [], questions: [], proposals: [] } as never).map((one) => one.works);
    expect(now([{ projectId: 'B', activity: 'idle', waits: null }])).toEqual([false, true]);
    expect(now([{ projectId: 'B', activity: 'idle', waits: 'place' }])).toEqual([false, true]);
    expect(now([])).toEqual([false, false]);
  });

  it('lie above or below, also when the one left is taken off the list', () => {
    expect(wayTo({ id: 'A', index: 0 }, 'C', list('A', 'B', 'C'))).toBe(1);
    expect(wayTo({ id: 'C', index: 2 }, 'A', list('A', 'B', 'C'))).toBe(-1);
    expect(wayTo({ id: 'B', index: 1 }, 'C', list('A', 'C'))).toBe(1);
    expect(wayTo({ id: 'B', index: 1 }, 'A', list('A', 'C'))).toBe(-1);
  });
});

describe('a ride', () => {
  const run = (ride: Ride, seconds: number, seen: number[] = []): number[] => { for (let t = 0; t < seconds - 1e-9; t += 0.01) { ride.step(0.01); seen.push(ride.place); } return seen; };
  it('starts and stops softly and takes its time once', () => {
    for (const way of [1, -1] as const) {
      const ride = new Ride(way), seen = run(ride, RIDE);
      expect(ride.place).toBeCloseTo(way, 6);
      expect(Math.abs(seen[0]!)).toBeLessThan(0.002);
      expect(Math.abs(way - seen.at(-2)!)).toBeLessThan(0.002);
      expect(seen.every((one, i) => i === 0 || one * way >= seen[i - 1]! * way)).toBe(true);
    }
  });

  it('is turned at any moment without a jump, and always ends where it was sent last', () => {
    let seed = 7;
    const random = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let round = 0; round < 300; round++) {
      const ride = new Ride(random() < 0.5 ? 1 : -1), seen = [0];
      for (let click = 0; click < 5; click++) { run(ride, random() * 0.4, seen); ride.turn(([-1, 0, 1] as const)[Math.floor(random() * 3)]!); }
      run(ride, RIDE, seen);
      expect(ride.place).toBeCloseTo(ride.to, 6);
      // no more than twice as fast as a ride ever is by itself
      expect(Math.max(...seen.slice(1).map((one, i) => Math.abs(one - seen[i]!)))).toBeLessThan(0.065);
    }
  });
});
