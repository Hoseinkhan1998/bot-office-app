// The light of the moment, shared by every material of the room. Only Daylight writes it.
import { Color, Vector3, type Material } from 'three';
import layout from '../../../../assets/layout.json';

const SUN = new Vector3(...(layout.light.toSun as [number, number, number])).normalize();

export const light = {
  /** How much of the day's bake is shown, and its colour. */
  dayLight: { value: new Color(1, 1, 1) },
  /** Above 0 the bright patches of the sun sink into the light around them. */
  sunless: { value: 0 },
  /** How much of the lamps' bake is added. */
  lampLight: { value: new Color(0, 0, 0) },
  /** Where most light comes from, for the relief of cloth and wood. */
  leaning: { value: SUN.clone() },
};

/** Mixes the two bakes. `day` and `lamps` are GLSL expressions of the stored light in the same unit. */
export const MIXED_LIGHT = `
uniform vec3 dayLight;
uniform float sunless;
uniform vec3 lampLight;
uniform vec3 leaning;
vec3 mixedLight(vec3 day, vec3 lamps) {
  float bright = dot(day, vec3(0.333));
  return day * dayLight / (1.0 + bright * sunless) + lamps * lampLight;
}`;

export { SUN };

const own = new Set<{ material: Material & { color: Color }; day: Color; night: number }>();
/** Things that are drawn without light would shine in a dark room: at night they show only `night` of their colour. */
export function dims<T extends Material & { color: Color }>(material: T, night: number): T {
  const entry = { material, day: material.color.clone(), night };
  own.add(entry);
  material.color.copy(entry.day).multiplyScalar(1 + (night - 1) * dimmed);
  material.addEventListener('dispose', () => own.delete(entry));
  return material;
}
let dimmed = 0;
/** 0 is a bright day, 1 is a night with lamps. */
export function dim(share: number): void {
  if (Math.abs(share - dimmed) < 0.002 && share !== 0 && share !== 1) return;
  if (share === dimmed) return;
  dimmed = share;
  for (const { material, day, night } of own) material.color.copy(day).multiplyScalar(1 + (night - 1) * share);
}
