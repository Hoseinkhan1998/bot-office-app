import { describe, expect, it } from 'vitest';
import layout from '../assets/layout.json';
import {
  axes,
  clampView,
  DEFAULT_VIEW,
  frustum,
  LIMITS,
  pointUnder,
  REF,
  TARGET_HEIGHT,
  TOP_VIEW,
  unproject,
  visibleSize,
  type View,
} from '../src/shared/camera';
import { HEAD_HEIGHT, ROBOTS } from '../src/shared/robots';

const VIEWPORTS: [number, number][] = [
  [1536, 1024],
  [1920, 1080],
  [3440, 1440],
  [900, 1200],
];

/** Where a world point lands on screen, as 0..1 from the left and from the top. */
function project(point: [number, number, number], view: View, width: number, height: number): [number, number] {
  const f = frustum(view, width, height, 1);
  const { right, up, back } = axes(f.yaw, f.pitch);
  const d = point.map((value, i) => value - f.position[i]!);
  const along = (axis: readonly number[]) => d.reduce((sum, value, i) => sum + value * axis[i]!, 0);
  const depth = -along(back);
  return [(along(right) / depth - f.left) / (f.right - f.left), (f.top - along(up) / depth) / (f.top - f.bottom)];
}

const turns = Array.from({ length: 73 }, (_, i) => (i * Math.PI) / 36);
const tilts = [LIMITS.elevationMin, 0.2, DEFAULT_VIEW.elevation, 0.5, 0.9, 1.2, LIMITS.elevationMax];

describe('default view', () => {
  it('puts a point back on the reference pixel it came from', () => {
    for (const [u, v, depth] of [[0, 0, 5], [1536, 1024, 3], [937, 106, 14]] as const) {
      const [sx, sy] = project(unproject(u, v, depth), DEFAULT_VIEW, REF.width, REF.height);
      expect(sx * REF.width).toBeCloseTo(u, 6);
      expect(sy * REF.height).toBeCloseTo(v, 6);
    }
  });

  it('is a level camera at eye height', () => {
    const f = frustum(DEFAULT_VIEW, REF.width, REF.height, 1);
    expect(f.pitch).toBeCloseTo(0, 9);
    expect(f.position[0]).toBeCloseTo(0, 9);
    expect(f.position[1]).toBeCloseTo(REF.eyeHeight, 9);
    expect(f.position[2]).toBeCloseTo(0, 9);
  });

  it('does not jump when the view starts to move', () => {
    for (const change of [{ azimuth: 0.002 }, { elevation: DEFAULT_VIEW.elevation + 0.002 }, { zoom: 0.999 }, { x: 0.002 }]) {
      const point = unproject(937, 300, 12);
      const before = project(point, DEFAULT_VIEW, 1536, 1024);
      const after = project(point, { ...DEFAULT_VIEW, ...change }, 1536, 1024);
      expect(Math.hypot(after[0] - before[0], after[1] - before[1])).toBeLessThan(0.01);
    }
  });
});

describe('camera limits', () => {
  it('turns all the way round without a stop, smoothly', () => {
    expect(clampView({ ...DEFAULT_VIEW, azimuth: 40 }).azimuth).toBe(40);
    for (const elevation of tilts) {
      let previous = frustum({ ...DEFAULT_VIEW, elevation }, 1536, 1024, 1).position;
      for (const azimuth of turns) {
        const position = frustum({ ...DEFAULT_VIEW, elevation, azimuth }, 1536, 1024, 1).position;
        expect(Math.hypot(...position.map((v, i) => v - previous[i]!))).toBeLessThan(1.6);
        previous = position;
      }
      const full = frustum({ ...DEFAULT_VIEW, elevation, azimuth: Math.PI * 2 }, 1536, 1024, 1);
      frustum({ ...DEFAULT_VIEW, elevation }, 1536, 1024, 1).position.forEach((v, i) => expect(full.position[i]).toBeCloseTo(v, 6));
    }
  });

  it('tilts from near eye level to almost straight down, and keeps the zoom bounded', () => {
    const low = clampView({ ...DEFAULT_VIEW, elevation: -5, zoom: 0 });
    const high = clampView({ ...DEFAULT_VIEW, elevation: 5, zoom: 99 });
    expect(low.elevation).toBe(LIMITS.elevationMin);
    expect(low.zoom).toBe(LIMITS.zoomMin);
    expect(high.elevation).toBe(LIMITS.elevationMax);
    expect(high.zoom).toBe(LIMITS.zoomMax);
    expect(LIMITS.elevationMax).toBeGreaterThan((85 * Math.PI) / 180);
    expect(clampView(TOP_VIEW)).toEqual(TOP_VIEW);
  });

  it('never goes under the floor or in among the furniture', () => {
    const house = layout.footprint;
    const xs = house.map((p) => p[0]!);
    const zs = house.map((p) => p[1]!);
    for (const elevation of tilts) {
      for (const azimuth of turns) {
        for (const x of [LIMITS.xMin, 0, LIMITS.xMax]) {
          for (const z of [LIMITS.zMin, -9, LIMITS.zMax]) {
            const [px, py, pz] = frustum({ azimuth, elevation, zoom: 1, x, z }, 1536, 1024, 1).position;
            expect(py).toBeGreaterThan(0.8);
            const inside = px > Math.min(...xs) && px < Math.max(...xs) && pz > Math.min(...zs) && pz < Math.max(...zs);
            if (inside) expect(py).toBeGreaterThan(2.79);
          }
        }
      }
    }
  });

  it('cannot pan the office out of sight', () => {
    const view = clampView({ ...DEFAULT_VIEW, x: 1e6, z: -1e6 });
    expect([view.x, view.z]).toEqual([LIMITS.xMax, LIMITS.zMin]);
    for (const x of [LIMITS.xMin, LIMITS.xMax]) {
      for (const z of [LIMITS.zMin, LIMITS.zMax]) {
        for (const azimuth of turns) {
          // the middle of the picture is always a spot inside the office
          const [sx, sy] = project([x, TARGET_HEIGHT, z], { azimuth, elevation: 0.5, zoom: 1, x, z }, 1536, 1024);
          expect(sx).toBeCloseTo(0.5, 6);
          expect(sy).toBeCloseTo(0.5, 6);
        }
      }
    }
  });

  it('finds the point under the cursor', () => {
    const view = { azimuth: 2.1, elevation: 0.7, zoom: 2, x: 1, z: -7 };
    const point = pointUnder(view, 1536, 1024, 0.2, 0.8);
    const [sx, sy] = project(point, view, 1536, 1024);
    expect(sx).toBeCloseTo(0.2, 6);
    expect(sy).toBeCloseTo(0.8, 6);
  });

  it('keeps the window shape of every viewport', () => {
    for (const [width, height] of VIEWPORTS) {
      const size = visibleSize(width, height, 1);
      expect(size.width / size.height).toBeCloseTo(width / height, 6);
    }
  });
});

describe('seating', () => {
  it('places all eight robots on the floor with their heads inside the default view', () => {
    expect(ROBOTS.map((robot) => robot.id).sort()).toEqual(['blue', 'ceo', 'green', 'orange', 'pink', 'pm', 'purple', 'red']);
    for (const robot of ROBOTS) {
      expect(robot.position[1]).toBe(0);
      const head: [number, number, number] = [robot.position[0], HEAD_HEIGHT * robot.scale, robot.position[2]];
      const [x, y] = project(head, DEFAULT_VIEW, 1536, 1024);
      expect(x).toBeGreaterThan(0.05);
      expect(x).toBeLessThan(0.95);
      expect(y).toBeGreaterThan(0.1);
      expect(y).toBeLessThan(0.9);
    }
  });

  it('uses at most two robot sizes', () => {
    expect(new Set(ROBOTS.map((robot) => robot.scale)).size).toBe(2);
  });
});
