import { describe, expect, it } from 'vitest';
import { clampView, DEFAULT_VIEW, frustum, LIMITS, PIVOT_DEPTH, REF, unproject, visibleSize, type View } from '../src/shared/camera';
import { HEAD_HEIGHT, ROBOTS } from '../src/shared/robots';

const VIEWPORTS: [number, number][] = [
  [1536, 1024],
  [1920, 1080],
  [3440, 1440],
  [900, 1200],
];

/** Where a world point lands on screen, as 0..1 from the left and from the top. */
function project(point: [number, number, number], view: View, width: number, height: number): [number, number] {
  const near = 1;
  const f = frustum(view, width, height, near);
  const dx = point[0] - f.position[0];
  const dy = point[1] - f.position[1];
  const dz = point[2] - f.position[2];
  const x = dx * Math.cos(f.yaw) - dz * Math.sin(f.yaw);
  const depth = -(dx * Math.sin(f.yaw) + dz * Math.cos(f.yaw));
  return [((x * near) / depth - f.left) / (f.right - f.left), (f.top - (dy * near) / depth) / (f.top - f.bottom)];
}

describe('default view', () => {
  it('puts a point back on the reference pixel it came from', () => {
    for (const [u, v, depth] of [[0, 0, 5], [1536, 1024, 3], [937, 106, 14]] as const) {
      const [sx, sy] = project(unproject(u, v, depth), DEFAULT_VIEW, REF.width, REF.height);
      expect(sx * REF.width).toBeCloseTo(u, 6);
      expect(sy * REF.height).toBeCloseTo(v, 6);
    }
  });

  it('keeps the pivot still while orbiting and lifting', () => {
    const pivot: [number, number, number] = [0, 0.5, -PIVOT_DEPTH];
    const before = project(pivot, DEFAULT_VIEW, 1536, 1024);
    const after = project(pivot, { ...DEFAULT_VIEW, azimuth: 0.1, lift: 0.5 }, 1536, 1024);
    expect(after[0]).toBeCloseTo(before[0], 6);
    // Lifting looks further down on the floor; the eye-level line stays with the pivot.
    expect(Math.abs(after[1] - before[1])).toBeLessThan(0.07);
  });
});

describe('camera limits', () => {
  it('clamps every parameter at both extremes', () => {
    for (const sign of [-1, 1]) {
      const view = clampView({ azimuth: 9 * sign, lift: 9 * sign, zoom: sign > 0 ? 99 : 0, centerU: 1e6 * sign, centerV: 1e6 * sign }, 1536, 1024);
      expect(view.azimuth).toBe(LIMITS.azimuth * sign);
      expect(view.lift).toBe(sign > 0 ? LIMITS.liftMax : LIMITS.liftMin);
      expect(view.zoom).toBe(sign > 0 ? LIMITS.zoomMax : LIMITS.zoomMin);
    }
  });

  it('never pans outside the frame shown by default', () => {
    for (const [width, height] of VIEWPORTS) {
      const full = visibleSize(width, height, 1);
      for (const zoom of [1, 2, LIMITS.zoomMax]) {
        for (const sign of [-1, 1]) {
          const view = clampView({ ...DEFAULT_VIEW, zoom, centerU: 1e6 * sign, centerV: 1e6 * sign }, width, height);
          const size = visibleSize(width, height, view.zoom);
          expect(Math.abs(view.centerU - REF.width / 2) + size.width / 2).toBeLessThanOrEqual(full.width / 2 + 1e-6);
          expect(Math.abs(view.centerV - REF.height / 2) + size.height / 2).toBeLessThanOrEqual(full.height / 2 + 1e-6);
        }
      }
    }
  });

  it('keeps the window shape of every viewport', () => {
    for (const [width, height] of VIEWPORTS) {
      const size = visibleSize(width, height, 1);
      expect(size.width / size.height).toBeCloseTo(width / height, 6);
    }
  });
});

describe('seating', () => {
  it('places all eight robots with their heads inside the default view', () => {
    expect(ROBOTS.map((robot) => robot.id).sort()).toEqual(['blue', 'ceo', 'green', 'orange', 'pink', 'pm', 'purple', 'red']);
    for (const robot of ROBOTS) {
      const head: [number, number, number] = [robot.position[0], robot.position[1] + HEAD_HEIGHT * robot.scale, robot.position[2]];
      const [x, y] = project(head, DEFAULT_VIEW, 1536, 1024);
      expect(x).toBeGreaterThan(0.05);
      expect(x).toBeLessThan(0.95);
      expect(y).toBeGreaterThan(0.1);
      expect(y).toBeLessThan(0.9);
    }
  });
});
