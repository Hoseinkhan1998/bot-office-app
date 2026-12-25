// Tiling surface detail (colour variation, normals, roughness) computed here, not downloaded.
import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
} from 'three';

export type SurfaceKind = 'weave' | 'knit' | 'pile' | 'wood' | 'paint' | 'plaster' | 'clay';

export interface Surface {
  color: Texture;
  normal: Texture;
  roughness: Texture;
  /** Size of one tile in metres. */
  tile: number;
}

const SIZE = 512;

/** Tileable value noise: `cells` lattice cells across the tile. */
function noise(seed: number, cellsX: number, cellsY = cellsX) {
  const value = (x: number, y: number) => {
    const n = Math.sin((x % cellsX) * 127.1 + (y % cellsY) * 311.7 + seed * 74.7) * 43758.5453;
    return n - Math.floor(n);
  };
  const ease = (t: number) => t * t * (3 - 2 * t);
  return (u: number, v: number) => {
    const x = u * cellsX;
    const y = v * cellsY;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = ease(x - x0);
    const fy = ease(y - y0);
    const top = value(x0, y0) * (1 - fx) + value(x0 + 1, y0) * fx;
    const bottom = value(x0, y0 + 1) * (1 - fx) + value(x0 + 1, y0 + 1) * fx;
    return top * (1 - fy) + bottom * fy;
  };
}

interface Recipe {
  tile: number;
  /** Relief strength of the normal map. */
  relief: number;
  /** Height 0..1 and albedo factor at a point of the tile. */
  sample: () => (u: number, v: number) => [height: number, shade: number];
  roughness: [base: number, variation: number];
}

const RECIPES: Record<SurfaceKind, Recipe> = {
  weave: {
    tile: 0.16,
    relief: 3.2,
    roughness: [0.92, 0.08],
    sample: () => {
      const fuzz = noise(3, 128);
      const mottle = noise(5, 7);
      return (u, v) => {
        const threads = 30;
        const over = (Math.floor(u * threads) + Math.floor(v * threads)) % 2;
        const a = Math.sin(Math.PI * ((u * threads) % 1));
        const b = Math.sin(Math.PI * ((v * threads) % 1));
        const h = (over ? a * 0.8 + b * 0.2 : b * 0.8 + a * 0.2) * 0.75 + fuzz(u, v) * 0.25;
        return [h, 0.8 + 0.2 * h + (mottle(u, v) - 0.5) * 0.16 + (fuzz(v, u) - 0.5) * 0.12];
      };
    },
  },
  knit: {
    tile: 0.2,
    relief: 4,
    roughness: [1, 0],
    sample: () => {
      const fuzz = noise(9, 110);
      return (u, v) => {
        const column = (u * 9) % 1;
        const chevron = Math.abs(column - 0.5) * 2;
        const stitch = Math.abs(Math.sin(Math.PI * (v * 11 + chevron * 0.8)));
        const rib = Math.sin(Math.PI * ((u * 18) % 1));
        const h = Math.sqrt(stitch * Math.abs(rib)) * 0.8 + fuzz(u, v) * 0.2;
        return [h, 0.48 + 0.66 * h + (fuzz(v, u) - 0.5) * 0.14];
      };
    },
  },
  pile: {
    tile: 0.3,
    relief: 4.5,
    roughness: [1, 0],
    sample: () => {
      const tuft = noise(11, 70);
      const fine = noise(13, 170);
      const mottle = noise(15, 9);
      return (u, v) => {
        const h = tuft(u, v) * 0.65 + fine(u, v) * 0.35;
        return [h, 0.78 + 0.34 * h + (mottle(u, v) - 0.5) * 0.14];
      };
    },
  },
  wood: {
    tile: 1.1,
    relief: 0.9,
    roughness: [0.42, 0.18],
    sample: () => {
      const bend = noise(17, 3, 5);
      const streak = noise(19, 4, 90);
      const pore = noise(21, 40, 260);
      return (u, v) => {
        const ring = Math.sin((v * 14 + bend(u, v) * 2.6) * Math.PI * 2);
        const h = 0.5 + ring * 0.18 + (streak(u, v) - 0.5) * 0.55 + (pore(u, v) - 0.5) * 0.3;
        return [h, 0.72 + 0.42 * h];
      };
    },
  },
  paint: {
    tile: 0.5,
    relief: 0.7,
    roughness: [0.46, 0.2],
    sample: () => {
      const peel = noise(23, 60);
      const wear = noise(25, 6);
      return (u, v) => [peel(u, v), 0.94 + (wear(u, v) - 0.5) * 0.2];
    },
  },
  plaster: {
    tile: 1.6,
    relief: 1.5,
    roughness: [0.9, 0.08],
    sample: () => {
      const broad = noise(27, 6);
      const mid = noise(29, 28);
      const grit = noise(31, 150);
      return (u, v) => {
        const h = broad(u, v) * 0.4 + mid(u, v) * 0.35 + grit(u, v) * 0.25;
        return [h, 0.88 + 0.22 * broad(u, v) + (grit(u, v) - 0.5) * 0.06];
      };
    },
  },
  clay: {
    tile: 0.45,
    relief: 1.4,
    roughness: [0.8, 0.14],
    sample: () => {
      const cloud = noise(33, 7);
      const speck = noise(35, 120);
      return (u, v) => {
        const h = cloud(u, v) * 0.5 + speck(u, v) * 0.5;
        return [h, 0.82 + 0.3 * cloud(u, v) + (speck(u, v) > 0.78 ? 0.14 : 0)];
      };
    },
  },
};

function texture(data: Uint8Array, tile: number, srgb = false): Texture {
  const result = new DataTexture(data, SIZE, SIZE);
  result.wrapS = result.wrapT = RepeatWrapping;
  result.magFilter = LinearFilter;
  result.minFilter = LinearMipmapLinearFilter;
  result.generateMipmaps = true;
  result.anisotropy = 8;
  if (srgb) result.colorSpace = SRGBColorSpace;
  // UVs of tiled surfaces are in metres.
  result.repeat.setScalar(1 / tile);
  result.needsUpdate = true;
  return result;
}

const byte = (value: number) => Math.max(0, Math.min(255, Math.round(value * 255)));

function make(kind: SurfaceKind): Surface {
  const recipe = RECIPES[kind];
  const sample = recipe.sample();
  const height = new Float32Array(SIZE * SIZE);
  const color = new Uint8Array(SIZE * SIZE * 4);
  const rough = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      const [h, shade] = sample(x / SIZE, y / SIZE);
      height[i] = h;
      // shade is linear; encode for an sRGB texture and keep the average near white
      const encoded = byte(Math.pow(Math.max(0, Math.min(1, shade * 0.92)), 1 / 2.2));
      color.set([encoded, encoded, encoded, 255], i * 4);
      const r = byte(recipe.roughness[0] + (0.5 - h) * recipe.roughness[1]);
      rough.set([r, r, r, 255], i * 4);
    }
  }
  const normal = new Uint8Array(SIZE * SIZE * 4);
  const at = (x: number, y: number) => height[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)]!;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * recipe.relief;
      const dy = (at(x, y - 1) - at(x, y + 1)) * recipe.relief;
      const length = Math.hypot(dx, dy, 1);
      normal.set([byte(dx / length / 2 + 0.5), byte(dy / length / 2 + 0.5), byte(1 / length / 2 + 0.5), 255], (y * SIZE + x) * 4);
    }
  }
  return {
    color: texture(color, recipe.tile, true),
    normal: texture(normal, recipe.tile),
    roughness: texture(rough, recipe.tile),
    tile: recipe.tile,
  };
}

const cache = new Map<SurfaceKind, Surface>();

export function surface(kind: SurfaceKind): Surface {
  let result = cache.get(kind);
  if (!result) {
    result = make(kind);
    cache.set(kind, result);
  }
  return result;
}
