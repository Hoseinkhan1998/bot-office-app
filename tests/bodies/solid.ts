// The furniture as solids: for every point near it, how far the surface is (negative
// inside), measured from the triangles of the very room the app draws.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export type P3 = [number, number, number];

interface Part {
  label: string;
  /** World positions of triangle corners, nine numbers each. */
  corners: number[];
}

export interface Room {
  /** Everything of one top-level object, placed in the world. */
  parts: Map<string, Part[]>;
  /** Origin of each top-level object. */
  origin: Map<string, P3>;
  swing: Map<string, number>;
}

const FILE = join(import.meta.dirname, '../../src/renderer/public/models/office.glb');

interface Gltf {
  nodes: { name: string; mesh?: number; children?: number[]; translation?: P3; rotation?: number[]; scale?: P3; extras?: { swing?: number } }[];
  scenes: { nodes: number[] }[];
  meshes: { primitives: { attributes: { POSITION: number }; indices: number }[] }[];
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number }[];
  bufferViews: { byteOffset?: number; byteStride?: number }[];
}

export function room(file = FILE): Room {
  const b = readFileSync(file);
  const size = b.readUInt32LE(12);
  const gltf = JSON.parse(b.toString('utf8', 20, 20 + size)) as Gltf;
  const data = 20 + size + 8;
  const result: Room = { parts: new Map(), origin: new Map(), swing: new Map() };
  const read = (index: number, width: number) => {
    const a = gltf.accessors[index]!;
    const view = gltf.bufferViews[a.bufferView]!;
    const start = data + (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const bytes = a.componentType === 5126 || a.componentType === 5125 ? 4 : a.componentType === 5123 ? 2 : 1;
    const stride = view.byteStride ?? bytes * width;
    const out: number[] = [];
    for (let i = 0; i < a.count; i++) {
      for (let k = 0; k < width; k++) {
        const at = start + i * stride + k * bytes;
        out.push(a.componentType === 5126 ? b.readFloatLE(at) : bytes === 4 ? b.readUInt32LE(at) : bytes === 2 ? b.readUInt16LE(at) : b[at]!);
      }
    }
    return out;
  };
  const visit = (index: number, shift: P3, top: string) => {
    const n = gltf.nodes[index]!;
    if (n.rotation || n.scale) throw new Error(`${n.name}: turned nodes are not expected in the room`);
    const t = n.translation ?? [0, 0, 0];
    const at: P3 = [shift[0] + t[0], shift[1] + t[1], shift[2] + t[2]];
    if (n.mesh !== undefined) {
      for (const p of gltf.meshes[n.mesh]!.primitives) {
        const points = read(p.attributes.POSITION, 3);
        const corners: number[] = [];
        for (const i of read(p.indices, 1)) corners.push(points[i * 3]! + at[0], points[i * 3 + 1]! + at[1], points[i * 3 + 2]! + at[2]);
        const list = result.parts.get(top) ?? [];
        list.push({ label: n.name, corners });
        result.parts.set(top, list);
      }
    }
    for (const child of n.children ?? []) visit(child, at, top);
  };
  for (const index of gltf.scenes[0]!.nodes) {
    const n = gltf.nodes[index]!;
    result.origin.set(n.name, n.translation ?? [0, 0, 0]);
    if (n.extras?.swing !== undefined) result.swing.set(n.name, n.extras.swing);
    visit(index, [0, 0, 0], n.name);
  }
  return result;
}

/** Distance from p to the triangle at c[o..o+8]. */
function toTriangle(px: number, py: number, pz: number, c: number[], o: number): number {
  const ax = c[o]!, ay = c[o + 1]!, az = c[o + 2]!;
  const abx = c[o + 3]! - ax, aby = c[o + 4]! - ay, abz = c[o + 5]! - az;
  const acx = c[o + 6]! - ax, acy = c[o + 7]! - ay, acz = c[o + 8]! - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  const far = (u: number, w: number) => Math.hypot(apx - abx * u - acx * w, apy - aby * u - acy * w, apz - abz * u - acz * w);
  if (d1 <= 0 && d2 <= 0) return far(0, 0);
  const ab2 = abx * abx + aby * aby + abz * abz;
  const ac2 = acx * acx + acy * acy + acz * acz;
  const abac = abx * acx + aby * acy + abz * acz;
  const d3 = d1 - ab2, d4 = d2 - abac;
  if (d3 >= 0 && d4 <= d3) return far(1, 0);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return far(d1 / (d1 - d3 || 1), 0);
  const d5 = d1 - abac, d6 = d2 - ac2;
  if (d6 >= 0 && d5 <= d6) return far(0, 1);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return far(0, d2 / (d2 - d6 || 1));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6) || 1);
    return far(1 - w, w);
  }
  const sum = 1 / (va + vb + vc || 1);
  return far(vb * sum, vc * sum);
}

export class Solid {
  private constructor(
    private low: P3,
    private cell: number,
    private n: P3,
    /** Tenths of a millimetre, negative inside. */
    private field: Int16Array,
    private label: Uint8Array,
    readonly labels: string[],
  ) {}

  /** `from` is a point in the open, from where everything that is not inside can be reached. */
  static build(parts: Part[], low: P3, high: P3, cell: number, from: P3): Solid {
    const n = [0, 1, 2].map((k) => Math.ceil((high[k]! - low[k]!) / cell) + 1) as P3;
    const [nx, ny, nz] = n;
    const total = nx * ny * nz;
    const d = new Float32Array(total).fill(1e9);
    const label = new Uint8Array(total);
    const labels: string[] = [''];
    const band = cell * 1.8;
    for (const part of parts) {
      let l = labels.indexOf(part.label);
      if (l < 0) l = labels.push(part.label) - 1;
      const c = part.corners;
      for (let o = 0; o < c.length; o += 9) {
        const a: number[] = [];
        const z: number[] = [];
        for (let k = 0; k < 3; k++) {
          a.push(Math.max(0, Math.ceil((Math.min(c[o + k]!, c[o + 3 + k]!, c[o + 6 + k]!) - band - low[k]!) / cell)));
          z.push(Math.min(n[k]! - 1, Math.floor((Math.max(c[o + k]!, c[o + 3 + k]!, c[o + 6 + k]!) + band - low[k]!) / cell)));
        }
        for (let j = a[1]!; j <= z[1]!; j++) for (let k = a[2]!; k <= z[2]!; k++) for (let i = a[0]!; i <= z[0]!; i++) {
          const at = (j * nz + k) * nx + i;
          const far = toTriangle(low[0] + i * cell, low[1] + j * cell, low[2] + k * cell, c, o);
          if (far < d[at]!) {
            d[at] = far;
            label[at] = l;
          }
        }
      }
    }
    // what can be reached from the open without crossing a surface is outside
    const wall = cell * 0.87;
    const open = new Uint8Array(total);
    const at = (p: P3) => (Math.round((p[1] - low[1]) / cell) * nz + Math.round((p[2] - low[2]) / cell)) * nx + Math.round((p[0] - low[0]) / cell);
    const todo = [at(from)];
    if (d[todo[0]!]! <= wall) throw new Error('the point in the open is not in the open');
    open[todo[0]!] = 1;
    while (todo.length) {
      const q = todo.pop()!;
      const i = q % nx, k = Math.floor(q / nx) % nz, j = Math.floor(q / (nx * nz));
      const near = (r: number, ok: boolean) => {
        if (ok && !open[r] && d[r]! > wall) {
          open[r] = 1;
          todo.push(r);
        }
      };
      near(q - 1, i > 0);
      near(q + 1, i < nx - 1);
      near(q - nx, k > 0);
      near(q + nx, k < nz - 1);
      near(q - nx * nz, j > 0);
      near(q + nx * nz, j < ny - 1);
    }
    // distances further away, from the exact ones near the surface
    for (let q = 0; q < total; q++) d[q] = d[q]! > 1e8 ? 1e8 : d[q]! ** 2;
    const pass = (count: number, step: number, starts: Iterable<number>) => {
      const f = new Float64Array(count), v = new Int32Array(count), z = new Float64Array(count + 1), was = new Uint8Array(count);
      const c2 = cell * cell;
      for (const start of starts) {
        for (let q = 0; q < count; q++) {
          f[q] = d[start + q * step]!;
          was[q] = label[start + q * step]!;
        }
        let k = 0;
        v[0] = 0;
        z[0] = -Infinity;
        z[1] = Infinity;
        for (let q = 1; q < count; q++) {
          let s: number;
          for (;;) {
            const r = v[k]!;
            s = (f[q]! / c2 + q * q - f[r]! / c2 - r * r) / (2 * (q - r));
            if (s > z[k]! || k === 0) break;
            k--;
          }
          if (s <= z[k]!) v[k] = q;
          else {
            k++;
            v[k] = q;
            z[k] = s;
          }
          z[k + 1] = Infinity;
        }
        k = 0;
        for (let q = 0; q < count; q++) {
          while (z[k + 1]! < q) k++;
          const r = v[k]!;
          d[start + q * step] = (q - r) ** 2 * c2 + f[r]!;
          label[start + q * step] = was[r]!;
        }
      }
    };
    const starts = function* (a: number, sa: number, b: number, sb: number) {
      for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) yield i * sa + j * sb;
    };
    pass(nx, 1, starts(ny, nx * nz, nz, nx));
    pass(nz, nx, starts(ny, nx * nz, nx, 1));
    pass(ny, nx * nz, starts(nz, nx, nx, 1));
    const field = new Int16Array(total);
    for (let q = 0; q < total; q++) {
      const far = Math.min(3, Math.sqrt(d[q]!));
      field[q] = Math.round((open[q] || far <= wall ? far : -far) * 1e4);
    }
    return new Solid(low, cell, n, field, label, labels);
  }

  /** The same, kept on disk between runs. */
  static cached(name: string, parts: Part[], low: P3, high: P3, cell: number, from: P3): Solid {
    const dir = join(import.meta.dirname, '../../out/solids');
    const key = createHash('sha1').update(readFileSync(FILE)).update('1').update(JSON.stringify([name, low, high, cell])).digest('hex').slice(0, 16);
    const file = join(dir, `${name}-${key}`);
    if (existsSync(`${file}.json`)) {
      const meta = JSON.parse(readFileSync(`${file}.json`, 'utf8')) as { n: P3; labels: string[] };
      const b = readFileSync(`${file}.bin`);
      const total = meta.n[0] * meta.n[1] * meta.n[2];
      const own = b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer;
      return new Solid(low, cell, meta.n, new Int16Array(own, 0, total), new Uint8Array(own, total * 2, total), meta.labels);
    }
    const solid = Solid.build(parts, low, high, cell, from);
    mkdirSync(dir, { recursive: true });
    const mine = `${file}.${process.pid}`;
    writeFileSync(mine, Buffer.concat([Buffer.from(solid.field.buffer), Buffer.from(solid.label.buffer)]));
    renameSync(mine, `${file}.bin`);
    writeFileSync(`${mine}.json`, JSON.stringify({ n: solid.n, labels: solid.labels }));
    renameSync(`${mine}.json`, `${file}.json`);
    return solid;
  }

  /** Metres from this point to the surface, negative inside; far away it says 1. */
  distance(x: number, y: number, z: number): number {
    const fx = (x - this.low[0]) / this.cell, fy = (y - this.low[1]) / this.cell, fz = (z - this.low[2]) / this.cell;
    const [nx, ny, nz] = this.n;
    if (!(fx >= 0 && fy >= 0 && fz >= 0 && fx < nx - 1 && fy < ny - 1 && fz < nz - 1)) return 1;
    const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz);
    const u = fx - i, v = fy - j, w = fz - k;
    const q = (j * nz + k) * nx + i;
    const f = this.field;
    const row = nx, level = nx * nz;
    const a = (f[q]! * (1 - u) + f[q + 1]! * u) * (1 - w) + (f[q + row]! * (1 - u) + f[q + row + 1]! * u) * w;
    const b = (f[q + level]! * (1 - u) + f[q + level + 1]! * u) * (1 - w) + (f[q + level + row]! * (1 - u) + f[q + level + row + 1]! * u) * w;
    return (a * (1 - v) + b * v) / 1e4;
  }

  /** The name of whatever is closest to this point. */
  nearest(x: number, y: number, z: number): string {
    const i = Math.round((x - this.low[0]) / this.cell), j = Math.round((y - this.low[1]) / this.cell), k = Math.round((z - this.low[2]) / this.cell);
    return this.labels[this.label[(j * this.n[2] + k) * this.n[0] + i]!] ?? '';
  }
}
