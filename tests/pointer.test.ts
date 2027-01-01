import { describe, expect, it } from 'vitest';
import { officeScript } from '../src/main/browser/hands-page';
import { paths } from '../src/main/browser/pointer';

const { timeOf, wayOf, labelAt } = paths();

describe('the way of the mouse', () => {
  const ways = [[{ x: 10, y: 20 }, { x: 733.25, y: 401.5 }], [{ x: 900, y: 600 }, { x: 3, y: 4 }], [{ x: 5, y: 5 }, { x: 5, y: 500 }], [{ x: 40, y: 40 }, { x: 40, y: 40 }]] as const;

  it('starts and ends exactly', () => {
    for (const [from, to] of ways) {
      expect(wayOf(from, to, 0)).toEqual(from);
      expect(wayOf(from, to, 1)).toEqual(to);
      expect(wayOf(from, to, 1.4)).toEqual(to);
      expect(wayOf(from, to, -1)).toEqual(from);
    }
  });

  it('bends a little, is soft at the start and softer at the end', () => {
    const [from, to] = ways[0];
    const far = Math.hypot(to.x - from.x, to.y - from.y);
    const off = Array.from({ length: 99 }, (_, i) => wayOf(from, to, (i + 1) / 100)).map(({ x, y }) => Math.abs((x - from.x) * (to.y - from.y) - (y - from.y) * (to.x - from.x)) / far);
    expect(Math.max(...off)).toBeGreaterThan(10);
    expect(Math.max(...off)).toBeLessThan(40);
    const left = (part: number): number => { const at = wayOf(from, to, part); return Math.hypot(to.x - at.x, to.y - at.y) / far; };
    expect(left(0.5)).toBeLessThan(0.3);
    expect(left(0.9)).toBeLessThan(0.02);
    expect(left(0.05)).toBeGreaterThan(0.95);
    for (let i = 1; i <= 50; i++) expect(left(i / 50)).toBeLessThan(left((i - 1) / 50));
  });

  it('takes as long as it is far, within its limits, and nothing where it is already', () => {
    expect(timeOf(0)).toBe(0);
    expect(timeOf(1)).toBe(0);
    expect(timeOf(20)).toBe(500);
    expect(timeOf(600)).toBeGreaterThan(timeOf(300));
    expect(timeOf(5000)).toBe(1000);
  });
});

describe('the name beside it', () => {
  const at = (x: number, y: number, width = 90): { x: number; y: number } => labelAt({ x, y }, width, 24, 800, 600);

  it('stands below to the right, and on the other side at an edge', () => {
    expect(at(100, 100)).toEqual({ x: 16, y: 24 });
    expect(at(780, 100).x).toBe(-98);
    expect(at(100, 590).y).toBe(-32);
    expect(at(799, 599)).toEqual({ x: -98, y: -32 });
  });

  it('is never cut by the window', () => {
    for (const x of [-20, 0, 1, 400, 799, 830]) for (const y of [-20, 0, 300, 599, 640]) for (const width of [30, 90, 180]) {
      const by = at(x, y, width);
      expect(x + by.x).toBeGreaterThanOrEqual(4);
      expect(x + by.x + width).toBeLessThanOrEqual(796);
      expect(y + by.y).toBeGreaterThanOrEqual(4);
      expect(y + by.y + 24).toBeLessThanOrEqual(596);
    }
  });
});

it('the script for the page stands alone', () => { expect(() => new Function(officeScript(false))).not.toThrow(); });
