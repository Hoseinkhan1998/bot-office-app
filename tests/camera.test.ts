import { describe, expect, it } from 'vitest';
import {
  clampView,
  DEFAULT_ELEVATION,
  DEFAULT_VIEW,
  ease,
  frustum,
  LIMITS,
  orbit,
  pan,
  panLimit,
  pose,
  REF,
  screenOf,
  softAdd,
  TARGET,
  unproject,
  visibleSize,
  wheelSteps,
  zoomAt,
  type View,
} from '../src/shared/camera';
import { HEAD_HEIGHT, ROBOTS } from '../src/shared/robots';

type Point = [number, number, number];

const W = 1536;
const H = 1024;
const RAD = Math.PI / 180;

/** Screen position of a world point, in CSS pixels. */
function pixel(view: View, point: Point, width = W, height = H): [number, number] {
  const at = screenOf(view, width, height, point);
  return [at.x * width, at.y * height];
}

const ZOOMS = [1, 2.3, 6];
const ANGLES = [
  { azimuth: 0, elevation: DEFAULT_ELEVATION },
  { azimuth: -30 * RAD, elevation: 27 * RAD },
  { azimuth: 36 * RAD, elevation: 12 * RAD },
];
/** Points at very different depths: a near robot, the coffee table, the back wall. */
const POINTS: Point[] = [[-1, 1, -3.3], [0, 0.5, -7.3], [2, 2, -17]];

/** A view in which the given point is well inside the pan limits and near the middle. */
function looking(angle: (typeof ANGLES)[number], zoom: number, point: Point): View {
  const view = { ...angle, zoom, u: 0, v: 0 };
  const at = screenOf(view, W, H, point);
  const size = visibleSize(W, H, zoom);
  const limit = panLimit(W, H, zoom);
  const inside = (value: number, max: number) => Math.min(max - 50 / zoom, Math.max(50 / zoom - max, value));
  return {
    ...view,
    u: inside((at.x - 0.5) * size.width, limit.u),
    v: inside((at.y - 0.5) * size.height, limit.v),
  };
}

describe('default view', () => {
  it('puts a point back on the reference pixel it came from', () => {
    for (const [u, v, depth] of [[0, 0, 5], [1536, 1024, 3], [937, 106, 14]] as const) {
      const [x, y] = pixel(DEFAULT_VIEW, unproject(u, v, depth), REF.width, REF.height);
      expect(x).toBeCloseTo(u, 6);
      expect(y).toBeCloseTo(v, 6);
    }
  });

  it('is a level camera at eye height', () => {
    const f = frustum(DEFAULT_VIEW, REF.width, REF.height, 1);
    expect(f.pitch).toBeCloseTo(0, 9);
    expect(f.position[0]).toBeCloseTo(0, 9);
    expect(f.position[1]).toBeCloseTo(REF.eyeHeight, 9);
    expect(f.position[2]).toBeCloseTo(0, 9);
  });
});

describe('right-drag', () => {
  it('keeps the grabbed point under the pointer, at every zoom and angle', () => {
    for (const zoom of ZOOMS) {
      for (const angle of ANGLES) {
        for (const point of POINTS) {
          const view = looking(angle, zoom, point);
          const [x, y] = pixel(view, point);
          for (const [dx, dy] of [[20, 0], [-20, 0], [0, 14], [0, -14], [18, -12]] as const) {
            const [nx, ny] = pixel(pan(view, W, H, dx, dy), point);
            expect(Math.abs(nx - x - dx)).toBeLessThan(2);
            expect(Math.abs(ny - y - dy)).toBeLessThan(2);
          }
        }
      }
    }
  });

  it('moves the picture the way the hand moves, and never turns or zooms', () => {
    const view = looking(ANGLES[1]!, 3, POINTS[1]!);
    const [x, y] = pixel(view, POINTS[1]!);
    const moved = pan(view, W, H, 60, 45);
    const [nx, ny] = pixel(moved, POINTS[1]!);
    expect(nx).toBeGreaterThan(x + 50);
    expect(ny).toBeGreaterThan(y + 35);
    expect([moved.azimuth, moved.elevation, moved.zoom]).toEqual([view.azimuth, view.elevation, view.zoom]);
    expect(pose(moved).position).toEqual(pose(view).position);
  });

  it('allows a little movement at the default zoom and more when zoomed in', () => {
    expect(panLimit(W, H, 1)).toEqual({ u: LIMITS.panU, v: LIMITS.panV });
    expect(panLimit(W, H, 4).u).toBeGreaterThan(panLimit(W, H, 2).u);
    expect(panLimit(W, H, 2).u).toBeGreaterThan(500 * 0.9);
  });
});

describe('wheel', () => {
  it('keeps the point under the pointer while zooming', () => {
    for (const zoom of ZOOMS) {
      for (const angle of ANGLES) {
        for (const point of POINTS) {
          const view = looking(angle, zoom, point);
          const [x, y] = pixel(view, point);
          for (const steps of [0.19, zoom > 1.5 ? -0.19 : 0.4]) {
            const next = zoomAt(view, W, H, x / W, y / H, steps);
            // off screen there is nothing to zoom about
            if (x < 0 || x > W || y < 0 || y > H) continue;
            const [nx, ny] = pixel(next, point);
            const clamped = Math.abs(next.u) >= panLimit(W, H, next.zoom).u - 1e-6 || Math.abs(next.v) >= panLimit(W, H, next.zoom).v - 1e-6;
            if (clamped) continue;
            expect(Math.abs(nx - x)).toBeLessThan(2);
            expect(Math.abs(ny - y)).toBeLessThan(2);
          }
        }
      }
    }
  });

  it('keeps the point the commander lost: zooming 1 to 2 at (1229, 870)', () => {
    const point = unproject(1229, 870, 3);
    const next = zoomAt(DEFAULT_VIEW, W, H, 1229 / W, 870 / H, Math.log(2));
    expect(next.zoom).toBeCloseTo(2, 1);
    const [x, y] = pixel(next, point);
    expect(Math.abs(x - 1229)).toBeLessThan(2);
    expect(Math.abs(y - 870)).toBeLessThan(2);
  });

  it('stays put during the easing between two zooms', () => {
    const point = unproject(1100, 700, 6);
    const goal = zoomAt(DEFAULT_VIEW, W, H, 1100 / W, 700 / H, 1.2);
    let view = DEFAULT_VIEW;
    for (let i = 0; i < 12; i++) {
      view = ease(view, goal, 0.25);
      const [x, y] = pixel(view, point);
      expect(Math.abs(x - 1100)).toBeLessThan(2);
      expect(Math.abs(y - 700)).toBeLessThan(2);
    }
  });

  it('gives even steps for a mouse wheel, small ones for a touchpad, and follows a pinch', () => {
    expect(wheelSteps(-100, 0, false, H)).toBeCloseTo(0.16, 9);
    expect(wheelSteps(100, 0, false, H)).toBeCloseTo(-0.16, 9);
    expect(wheelSteps(-3, 1, false, H)).toBeCloseTo(0.1584, 9);
    expect(wheelSteps(-1, 2, false, H)).toBeCloseTo(0.192, 9);
    expect(wheelSteps(-4, 0, false, H)).toBeCloseTo(0.0064, 9);
    expect(wheelSteps(-4, 0, true, H)).toBeCloseTo(0.0512, 9);
    expect(wheelSteps(-5000, 0, false, H)).toBeCloseTo(0.192, 9);
  });
});

describe('left-drag', () => {
  it('turns the room with the hand and tilts toward looking down', () => {
    const table: Point = [0, 0.5, -6];
    const right = orbit(DEFAULT_VIEW, W, H, 100, 0);
    // something in front of the middle of the room swings to the right
    expect(pixel(right, table)[0]).toBeGreaterThan(pixel(DEFAULT_VIEW, table)[0] + 20);
    expect(right.azimuth).toBeLessThan(0);
    expect(orbit(DEFAULT_VIEW, W, H, -100, 0).azimuth).toBeGreaterThan(0);
    expect(orbit(DEFAULT_VIEW, W, H, 0, 60).elevation).toBeGreaterThan(DEFAULT_ELEVATION);
    expect(orbit(DEFAULT_VIEW, W, H, 0, -5).elevation).toBeLessThan(DEFAULT_ELEVATION);
  });

  it('keeps what is in the middle there when zoomed in', () => {
    const head: Point = [-1.06, 1.15, -3.3];
    const view = looking(ANGLES[0]!, 3, head);
    const [x, y] = pixel(view, head);
    const [nx, ny] = pixel(orbit(view, W, H, 40, 20, head), head);
    expect(Math.abs(nx - x)).toBeLessThan(2);
    expect(Math.abs(ny - y)).toBeLessThan(2);
  });
});

describe('limits', () => {
  function random(seed: number): () => number {
    let state = seed;
    return () => {
      state = (state * 48271) % 2147483647;
      return state / 2147483647;
    };
  }

  it('hold for any combination of inputs', () => {
    const next = random(7);
    let view = DEFAULT_VIEW;
    for (let i = 0; i < 4000; i++) {
      const [a, b, c] = [next(), next(), next()];
      const dx = (b - 0.5) * 900;
      const dy = (c - 0.5) * 700;
      if (a < 0.34) view = orbit(view, W, H, dx, dy);
      else if (a < 0.67) view = pan(view, W, H, dx, dy);
      else view = zoomAt(view, W, H, b, c, (next() - 0.45) * 1.2);
      expect(Math.abs(view.azimuth)).toBeLessThanOrEqual(LIMITS.azimuth + 1e-9);
      expect(view.elevation).toBeGreaterThanOrEqual(LIMITS.elevationMin - 1e-9);
      expect(view.elevation).toBeLessThanOrEqual(LIMITS.elevationMax + 1e-9);
      expect(view.zoom).toBeGreaterThanOrEqual(1 - 1e-9);
      expect(view.zoom).toBeLessThanOrEqual(LIMITS.zoomMax + 1e-9);
      expect(clampView(view, W, H).u).toBeCloseTo(view.u, 9);
      expect(clampView(view, W, H).v).toBeCloseTo(view.v, 9);
      // the camera stays inside the room, above the desks
      const [x, y, z] = pose(view).position;
      expect(Math.abs(x)).toBeLessThan(5.8);
      expect(y).toBeGreaterThan(1.8);
      expect(y).toBeLessThan(5.2);
      expect(z).toBeLessThan(0.1); // never farther out than the reference camera's spot
      expect(Math.hypot(x - TARGET[0], y - TARGET[1], z - TARGET[2])).toBeCloseTo(Math.hypot(9, TARGET[1] - 2.4), 9);
    }
  });

  it('resist softly on the way in and answer at once on the way back', () => {
    let value = 0;
    const steps: number[] = [];
    for (let i = 0; i < 40; i++) {
      const before = value;
      value = softAdd(value, 1, -10, 10, 4);
      steps.push(value - before);
    }
    expect(value).toBeCloseTo(10, 9);
    expect(steps[0]).toBe(1);
    expect(Math.min(...steps.slice(0, 10).filter((step) => step > 0))).toBeGreaterThanOrEqual(0.29);
    expect(softAdd(value, -1, -10, 10, 4)).toBe(9);

    let view = DEFAULT_VIEW;
    for (let i = 0; i < 50; i++) view = orbit(view, W, H, -60, 0);
    expect(view.azimuth).toBeCloseTo(LIMITS.azimuth, 9);
    expect(orbit(view, W, H, 10, 0).azimuth).toBeCloseTo(LIMITS.azimuth - 0.042, 9);
  });

  it('offers no further zoom out than the reference framing', () => {
    expect(zoomAt(DEFAULT_VIEW, W, H, 0.2, 0.2, -1).zoom).toBeCloseTo(1, 12);
  });

  it('keeps the window shape of every viewport', () => {
    for (const [width, height] of [[W, H], [1920, 1080], [3440, 1440], [1024, 768], [900, 1200]] as const) {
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
      const head: Point = [robot.position[0], HEAD_HEIGHT * robot.scale, robot.position[2]];
      const [x, y] = pixel(DEFAULT_VIEW, head);
      expect(x).toBeGreaterThan(0.05 * W);
      expect(x).toBeLessThan(0.95 * W);
      expect(y).toBeGreaterThan(0.1 * H);
      expect(y).toBeLessThan(0.9 * H);
    }
  });

  it('uses at most two robot sizes', () => {
    expect(new Set(ROBOTS.map((robot) => robot.scale)).size).toBe(2);
  });
});
