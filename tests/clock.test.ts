import { describe, expect, it } from 'vitest';
import { handAngles } from '../src/shared/clock';

const degrees = (hours: number, minutes: number, seconds: number, milliseconds = 0) => {
  const angles = handAngles(new Date(2026, 0, 5, hours, minutes, seconds, milliseconds));
  return [angles.hour, angles.minute, angles.second].map((a) => (a * 180) / Math.PI);
};

describe('wall clock', () => {
  it.each([
    ['12:00:00', [12, 0, 0], [0, 0, 0]],
    ['midnight', [0, 0, 0], [0, 0, 0]],
    ['3:00:00', [3, 0, 0], [90, 0, 0]],
    ['18:30:15', [18, 30, 15], [195.125, 181.5, 90]],
    ['just before the hour', [4, 59, 59], [149.99166666666667, 359.9, 354]],
    ['just before twelve', [23, 59, 59], [359.9916666666667, 359.9, 354]],
  ] as const)('%s', (_, [h, m, s], expected) => {
    degrees(h, m, s).forEach((value, i) => expect(value).toBeCloseTo(expected[i]!, 9));
  });

  it('ticks once a second', () => {
    expect(degrees(10, 10, 7, 999)[2]).toBeCloseTo(42, 9);
  });
});
