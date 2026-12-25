// Where a robot can walk: the grid the Blender build measures from the real furniture,
// widened by the robot's own size, and A* over it.
import plan from '../../../assets/floorplan.json';
import { LIMITS, pose } from '../camera';

export type Point = [number, number];

export const CELL = plan.cell;
/** Half the room a walking robot needs. */
export const BODY = 0.3;
/** The PM is bigger. */
export const BIG = 0.37;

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

function widened(body: number): Uint8Array {
  const blocked = new Uint8Array(NX * NZ);
  const reach = Math.ceil(body / CELL);
  const arc = cameraArc();
  for (let k = 0; k < solid.length; k++) {
    const [x, z] = centre(k);
    if (z > -2.3 || arc.some((p) => Math.hypot(p[0] - x, p[1] - z) < 0.9)) blocked[k] = 1;
    if (!solid[k]) continue;
    const i0 = k % NX;
    const j0 = Math.floor(k / NX);
    for (let j = -reach; j <= reach; j++) {
      for (let i = -reach; i <= reach; i++) {
        if (i * i + j * j > (body / CELL) ** 2) continue;
        if (i0 + i >= 0 && i0 + i < NX && j0 + j >= 0 && j0 + j < NZ) blocked[(j0 + j) * NX + i0 + i] = 1;
      }
    }
  }
  return blocked;
}

const blocked = widened(BODY);
const blockedBig = widened(BIG);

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

/** A piece of floor that is taken: a circle, or a rectangle turned by `yaw`. */
export type Taken = Circle | { x: number; z: number; yaw: number; side: number; front: number; back: number };

/** How far a point is from taken floor; 0 or less inside. */
export function farFrom(t: Taken, x: number, z: number): number {
  const dx = x - t.x;
  const dz = z - t.z;
  if ('r' in t) return Math.hypot(dx, dz) - t.r;
  const c = Math.cos(t.yaw), s = Math.sin(t.yaw);
  const across = Math.abs(dx * c - dz * s) - t.side;
  const along = dx * s + dz * c;
  const over = Math.max(along - t.front, t.back - along);
  return across > 0 && over > 0 ? Math.hypot(across, over) : Math.max(across, over);
}

/** The free point closest to the one asked for. */
export function nearestFree(x: number, z: number, limit = 1.5): Point | null {
  if (isFree(x, z)) return [x, z];
  for (let radius = CELL; radius <= limit; radius += CELL) {
    for (let a = 0; a < 32; a++) {
      const px = x + Math.cos((a / 32) * Math.PI * 2) * radius;
      const pz = z + Math.sin((a / 32) * Math.PI * 2) * radius;
      if (isFree(px, pz)) return [px, pz];
    }
  }
  return null;
}

/** The whole floor for one walk: furniture, plus whatever else is taken, widened by a body. */
export type Ground = Uint8Array;

export function ground(taken: readonly Taken[], body = BODY): Ground {
  const mask = (body > BODY ? blockedBig : blocked).slice();
  for (const t of taken) {
    const reach = body + ('r' in t ? t.r : Math.hypot(t.side, Math.max(t.front, -t.back)));
    const i0 = Math.max(0, Math.floor((t.x - reach - plan.x0) / CELL)), i1 = Math.min(NX - 1, Math.ceil((t.x + reach - plan.x0) / CELL));
    const j0 = Math.max(0, Math.floor((t.z - reach - plan.z0) / CELL)), j1 = Math.min(NZ - 1, Math.ceil((t.z + reach - plan.z0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * NX + i;
      if (!mask[k] && farFrom(t, ...centre(k)) < body) mask[k] = 1;
    }
  }
  return mask;
}

/** Whether the straight line from a to b stays on open ground. */
export function clear(a: Point, b: Point, on: Ground = blocked): boolean {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (CELL * 0.5));
  for (let i = 1; i <= n; i++) {
    const k = index(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n);
    if (k < 0 || on[k]) return false;
  }
  return true;
}

/** Metres of the straight line from a to b that run right beside furniture. */
function tight(a: Point, b: Point): number {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(1, Math.ceil(length / (CELL * 0.5)));
  let count = 0;
  for (let i = 1; i <= n; i++) count += blockedBig[index(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n)] ?? 1;
  return (count * length) / n;
}

const cost = new Float64Array(NX * NZ);
const from = new Int32Array(NX * NZ);
const stamp = new Int32Array(NX * NZ);
let search = 0;

/** The open cell at a point or right beside it. */
function openCell(p: Point, on: Ground): number {
  const at = index(...p);
  if (at < 0) return -1;
  if (!on[at]) return at;
  let best = -1;
  let far = 0.2;
  const i0 = at % NX, j0 = Math.floor(at / NX);
  for (let j = Math.max(0, j0 - 3); j <= Math.min(NZ - 1, j0 + 3); j++) for (let i = Math.max(0, i0 - 3); i <= Math.min(NX - 1, i0 + 3); i++) {
    const k = j * NX + i;
    const c = centre(k);
    const d = Math.hypot(c[0] - p[0], c[1] - p[1]);
    if (!on[k] && d < far) {
      far = d;
      best = k;
    }
  }
  return best;
}

/** Corner points from `start` to `goal`, or null when the way is shut. */
export function findPath(start: Point, goal: Point, on: Ground = blocked): Point[] | null {
  const s = openCell(start, on);
  const g = openCell(goal, on);
  if (s < 0 || g < 0) return null;
  const first = s === index(...start) ? start : centre(s);
  const last = g === index(...goal) ? goal : centre(g);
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
      const close = [0];
      for (let n = 1; n < points.length; n++) close.push(close[n - 1]! + tight(points[n - 1]!, points[n]!));
      // keep only the corners that cannot be seen past
      const path: Point[] = [first];
      let i = 0;
      while (i < points.length - 1) {
        let j = points.length - 1;
        while (j > i + 1 && !(clear(points[i]!, points[j]!, on) && tight(points[i]!, points[j]!) <= close[j]! - close[i]! + 0.05)) j--;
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
        if (on[q] || (di && dj && (on[j * NX + i + di] || on[(j + dj) * NX + i]))) continue;
        // right beside furniture only where there is no other way
        const next = cost[k]! + (di && dj ? 1.4142 : 1) * (blockedBig[q] ? 2.5 : 1);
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
