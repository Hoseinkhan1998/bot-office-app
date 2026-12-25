import { describe, expect, it } from 'vitest';
import { daylight, placeOf, sunAt } from '../src/shared/daylight';
import { ambience, blindAt, blindsFor, BLIND_SECONDS } from '../src/shared/office/ambience';

const MINUTE = 60_000;
const at = (iso: string): number => Date.parse(iso);
const tehran = placeOf('Asia/Tehran')!;

describe('sunrise and sunset', () => {
  // from published almanacs, as local time with its offset
  it.each([
    ['Tehran in summer', 'Asia/Tehran', '2026-06-21T12:00+03:30', '2026-06-21T04:49+03:30', '2026-06-21T19:24+03:30'],
    ['Tehran in winter', 'Asia/Tehran', '2026-12-21T12:00+03:30', '2026-12-21T07:10+03:30', '2026-12-21T16:55+03:30'],
    ['Oslo in June', 'Europe/Oslo', '2026-06-21T13:00+02:00', '2026-06-21T03:54+02:00', '2026-06-21T22:44+02:00'],
    ['Sydney at Christmas', 'Australia/Sydney', '2026-12-25T13:00+11:00', '2026-12-25T05:44+11:00', '2026-12-25T20:07+11:00'],
  ])('is right within ten minutes for %s', (_name, zone, noon, rise, set) => {
    const sun = sunAt(at(noon), placeOf(zone)!);
    if (typeof sun === 'string') throw new Error(sun);
    expect(Math.abs(sun.rise - at(rise))).toBeLessThan(10 * MINUTE);
    expect(Math.abs(sun.set - at(set))).toBeLessThan(10 * MINUTE);
  });

  it('is right for Quito, whose zone is named after another city', () => {
    const sun = sunAt(at('2026-03-20T12:00-05:00'), { north: -0.2, east: -78.5 });
    if (typeof sun === 'string') throw new Error(sun);
    expect(Math.abs(sun.rise - at('2026-03-20T06:18-05:00'))).toBeLessThan(10 * MINUTE);
    expect(Math.abs(sun.set - at('2026-03-20T18:25-05:00'))).toBeLessThan(10 * MINUTE);
  });

  it('knows the names that Chromium still uses', () => {
    for (const zone of ['Asia/Calcutta', 'Europe/Kiev', 'Asia/Saigon', 'America/Buenos_Aires', 'Asia/Katmandu']) expect(placeOf(zone), zone).not.toBeNull();
    expect(placeOf('UTC')).toBeNull();
  });
});

describe('day and night', () => {
  it('goes over dusk smoothly in half an hour', () => {
    const start = at('2026-12-21T16:35+03:30');
    const values = Array.from({ length: 61 }, (_, i) => daylight(start + i * MINUTE, tehran));
    expect(values[0]).toBe(1);
    expect(values.at(-1)).toBe(0);
    for (let i = 1; i < values.length; i++) { expect(values[i]).toBeLessThanOrEqual(values[i - 1]!); expect(values[i - 1]! - values[i]!).toBeLessThan(0.04); }
    expect(values.filter((one) => one > 0 && one < 1).length).toBeGreaterThanOrEqual(28);
  });

  it('stays night over midnight and in every hour of it', () => {
    for (let minute = 0; minute < 8 * 60; minute += 7) expect(daylight(at('2026-12-21T19:30+03:30') + minute * MINUTE, tehran)).toBe(0);
  });

  it('is day all day in the polar summer and night in the polar winter', () => {
    const north = placeOf('Arctic/Longyearbyen')!;
    for (let hour = 0; hour < 24; hour++) {
      expect(daylight(at('2026-06-21T00:00Z') + hour * 60 * MINUTE, north)).toBe(1);
      expect(daylight(at('2026-12-21T00:00Z') + hour * 60 * MINUTE, north)).toBe(0);
    }
  });

  it('takes 6 and 18:30 where the zone says no place', () => {
    const local = (hour: number, minute = 0): number => new Date(2026, 4, 5, hour, minute).getTime();
    expect([local(12), local(5), local(18, 10), local(19), local(0), local(6, 30)].map((time) => daylight(time, null))).toEqual([1, 0, 1, 0, 0, 1]);
  });

  it('needs nothing but the moment, so a jump of the clock is right at once', () => {
    const noon = at('2026-12-21T12:00+03:30');
    const night = at('2026-12-21T23:00+03:30');
    expect([noon, night, noon].map((time) => daylight(time, tehran))).toEqual([1, 0, 1]);
  });
});

describe('the four lights of the office', () => {
  const light = (outside: number, dark: boolean) => ambience(outside, blindsFor(outside, dark));

  it('is as always by day in the light theme', () => {
    expect(light(1, false)).toEqual({ outside: 1, blinds: 0, day: 1, sun: 1, lamps: 0 });
  });

  it('lets the blinds down by day in the dark theme, without the sun and with lamps', () => {
    const now = light(1, true);
    expect(now).toMatchObject({ blinds: 1, sun: 0 });
    expect(now.day).toBeLessThan(0.5);
    expect(now.lamps).toBeGreaterThan(0.5);
  });

  it('is the same night in both themes, with the blinds up', () => {
    expect(light(0, true)).toEqual(light(0, false));
    expect(light(0, true)).toEqual({ outside: 0, blinds: 0, day: 0, sun: 0, lamps: 1 });
  });

  it('raises the blinds once when the sun sets and lowers them once when it rises', () => {
    const steps = Array.from({ length: 101 }, (_, i) => blindsFor(1 - i / 100, true));
    expect(steps[0]).toBe(1);
    expect(steps.at(-1)).toBe(0);
    expect(steps.filter((one, i) => i > 0 && one !== steps[i - 1])).toHaveLength(1);
    expect(steps.toReversed().filter((one, i, all) => i > 0 && one !== all[i - 1])).toHaveLength(1);
  });

  it('never jumps while the light changes', () => {
    for (const blinds of [0, 1]) for (let i = 1; i <= 200; i++) {
      const [a, b] = [ambience((i - 1) / 200, blinds), ambience(i / 200, blinds)];
      for (const key of ['day', 'sun', 'lamps'] as const) expect(Math.abs(a[key] - b[key])).toBeLessThan(0.03);
    }
  });

  it('moves each blind a little after the other, and all are there after two seconds', () => {
    const half = Array.from({ length: 7 }, (_, i) => blindAt(i, 7, 1));
    for (let i = 1; i < 7; i++) expect(half[i]).toBeLessThan(half[i - 1]!);
    for (let i = 0; i < 7; i++) { expect(blindAt(i, 7, 0)).toBe(0); expect(blindAt(i, 7, BLIND_SECONDS)).toBe(1); }
  });
});
