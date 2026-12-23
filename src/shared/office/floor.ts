// Where a robot can walk: the grid the Blender build measures from the real furniture,
// widened by the robot's own size, and A* over it.
import plan from '../../../assets/floorplan.json';
import { LIMITS, pose } from '../camera';

export type Point = [number, number];

export const CELL = plan.cell;
/** Half the room a walking robot needs. */
export const BODY = 0.23;

const NX = plan.rows[0]!.length;
const NZ = plan.rows.length;

const index = (x: number, z: number) => {
  const i = Math.floor((x - plan.x0) / CELL);
  const j = Math.floor((z - plan.z0) / CELL);
  return i < 0 || j < 0 || i >= NX || j >= NZ ? -1 : j * NX + i;
};
const centre = (k: number): Point => [plan.x0 + ((k % NX) + 0.5) * CELL, plan.z0 + (Math.floor(k / NX) + 0.5) * CELL];

const solid = new Uint8Array(NX * NZ);
plan.rows.forEach((row, j) => {
  for (let i = 0; i < NX; i++) if (row[i] === '1') solid[j * NX + i] = 1;
});

/** The arc the camera moves on: nobody walks or stands there. */
function cameraArc(): Point[] {
  const points: Point[] = [];
  for (let a = -10; a <= 10; a++) {
    for (const elevation of [LIMITS.elevationMin, LIMITS.elevationMax]) {
      const view = { azimuth: (LIMITS.azimuth * a) / 10, elevation, zoom: 1, u: 0, v: 0 };
      const { position } = pose(view);
      points.push([position[0], position[2]]);
    }
  }
  return points;
}

const blocked = new Uint8Array(NX * NZ);
{
  const reach = Math.ceil(BODY / CELL);
  const arc = cameraArc();
  for (let k = 0; k < solid.length; k++) {
    const [x, z] = centre(k);
    if (z > -2.3 || arc.some((p) => Math.hypot(p[0] - x, p[1] - z) < 0.9)) blocked[k] = 1;
    if (!solid[k]) continue;
    const i0 = k % NX;
    const j0 = Math.floor(k / NX);
    for (let j = -reach; j <= reach; j++) {
      for (let i = -reach; i <= reach; i++) {
        if (i * i + j * j > (BODY / CELL) ** 2) continue;
        if (i0 + i >= 0 && i0 + i < NX && j0 + j >= 0 && j0 + j < NZ) blocked[(j0 + j) * NX + i0 + i] = 1;
      }
    }
  }
}

/** Something solid at this very spot. */
export const isSolid = (x: number, z: number) => {
  const k = index(x, z);
  return k < 0 || solid[k] === 1;
};
/** A robot can stand with its centre here. */
export const isFree = (x: number, z: number) => {
  const k = index(x, z);
  return k >= 0 && blocked[k] === 0;
};

export interface Circle {
  x: number;
  z: number;
  r: number;
}

const inside = (circles: readonly Circle[], x: number, z: number) => circles.some((c) => Math.hypot(c.x - x, c.z - z) < c.r);

/** The free point closest to the one asked for. */
export function nearestFree(x: number, z: number, avoid: readonly Circle[] = [], limit = 1.5): Point | null {
  if (isFree(x, z) && !inside(avoid, x, z)) return [x, z];
  for (let radius = CELL; radius <= limit; radius += CELL) {
    for (let a = 0; a < 32; a++) {
      const px = x + Math.cos((a / 32) * Math.PI * 2) * radius;
      const pz = z + Math.sin((a / 32) * Math.PI * 2) * radius;
      if (isFree(px, pz) && !inside(avoid, px, pz)) return [px, pz];
    }
  }
  return null;
}

function clear(a: Point, b: Point, avoid: readonly Circle[]): boolean {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (CELL * 0.5));
  for (let i = 1; i <= n; i++) {
    const x = a[0] + ((b[0] - a[0]) * i) / n;
    const z = a[1] + ((b[1] - a[1]) * i) / n;
    if (!isFree(x, z) || inside(avoid, x, z)) return false;
  }
  return true;
}

const cost = new Float32Array(NX * NZ);
const from = new Int32Array(NX * NZ);
const stamp = new Int32Array(NX * NZ);
let search = 0;

/** Corner points from `start` to `goal`, or null when the way is shut. */
export function findPath(start: Point, goal: Point, avoid: readonly Circle[] = []): Point[] | null {
  const first = nearestFree(start[0], start[1]);
  const last = nearestFree(goal[0], goal[1]);
  if (!first || !last) return null;
  const s = index(...first);
  const g = index(...last);
  // A circle that reaches over either end shrinks until that end is outside it,
  // so that someone standing close is still walked round.
  const circles = avoid.map((c) => ({
    ...c,
    r: Math.min(c.r, Math.hypot(c.x - start[0], c.z - start[1]) - CELL, Math.hypot(c.x - goal[0], c.z - goal[1]) - CELL),
  })).filter((c) => c.r > 0.1);
  search++;
  const open: [number, number][] = [[0, s]];
  cost[s] = 0;
  stamp[s] = search;
  from[s] = -1;
  const estimate = (k: number) => {
    const dx = Math.abs((k % NX) - (g % NX));
    const dz = Math.abs(Math.floor(k / NX) - Math.floor(g / NX));
    return Math.max(dx, dz) + 0.4142 * Math.min(dx, dz);
  };
  const push = (item: [number, number]) => {
    open.push(item);
    let i = open.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (open[p]![0] <= open[i]![0]) break;
      [open[p], open[i]] = [open[i]!, open[p]!];
      i = p;
    }
  };
  const pop = () => {
    const top = open[0]!;
    const end = open.pop()!;
    if (open.length) {
      open[0] = end;
      let i = 0;
      for (;;) {
        let m = i;
        for (const c of [2 * i + 1, 2 * i + 2]) if (c < open.length && open[c]![0] < open[m]![0]) m = c;
        if (m === i) break;
        [open[m], open[i]] = [open[i]!, open[m]!];
        i = m;
      }
    }
    return top;
  };
  while (open.length) {
    const [, k] = pop();
    if (k === g) {
      const cells: Point[] = [];
      for (let c = k; c !== s; c = from[c]!) cells.push(centre(c));
      cells.reverse();
      cells[cells.length - 1] = last;
      const points: Point[] = [first, ...cells];
      // keep only the corners that cannot be seen past
      const path: Point[] = [first];
      let i = 0;
      while (i < points.length - 1) {
        let j = points.length - 1;
        while (j > i + 1 && !clear(points[i]!, points[j]!, circles)) j--;
        path.push(points[j]!);
        i = j;
      }
      return path;
    }
    const i = k % NX;
    const j = Math.floor(k / NX);
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        if ((!di && !dj) || i + di < 0 || i + di >= NX || j + dj < 0 || j + dj >= NZ) continue;
        const q = (j + dj) * NX + i + di;
        if (blocked[q] || (di && dj && (blocked[j * NX + i + di] || blocked[(j + dj) * NX + i]))) continue;
        if (circles.length && inside(circles, ...centre(q))) continue;
        const next = cost[k]! + (di && dj ? 1.4142 : 1);
        if (stamp[q] === search && cost[q]! <= next) continue;
        stamp[q] = search;
        cost[q] = next;
        from[q] = k;
        push([next + estimate(q), q]);
      }
    }
  }
  return null;
}
