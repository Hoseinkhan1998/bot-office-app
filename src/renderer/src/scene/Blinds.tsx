// Linen roller blinds at every window to the outside. They hang between the black frames and the glass, where there is nothing
// else, so no plant, frame or robot can ever touch them, and the frames stay dark lines in front of the lit cloth.
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import {
  Box3, BoxGeometry, Color, CylinderGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, Quaternion, ShaderMaterial, Vector3,
} from 'three';
import layout from '../../../../assets/layout.json';

interface Blind { middle: Vector3; yaw: number; width: number; top: number; bottom: number; roll: number; hem: number }

/** The hangings, from the wall near the viewer to the coffee corner. The numbers are those of the frames in office.py. */
const BLINDS: Blind[] = (() => {
  const wall = layout.walls.find((one) => one.id === 'left')!;
  const [ax, az] = wall.from as [number, number];
  const [bx, bz] = wall.to as [number, number];
  const length = Math.hypot(bx - ax, bz - az);
  const along = [(bx - ax) / length, (bz - az) / length] as const;
  const inward = [-along[1], along[0]] as const;
  const behind = -0.1;
  // a thick post stands at every third bay, counted from the far end; each blind fills the room between two of them
  const bay = 0.86 * 3;
  const list: Blind[] = [];
  for (let end = length; end > 0.5; end -= bay) {
    // edge to edge, so that no strip of the town shows beside a post
    const from = Math.max(0.02, end - bay);
    const to = end - (end === length ? 0.06 : 0);
    const at = (from + to) / 2;
    list.unshift({
      middle: new Vector3(ax + along[0] * at + inward[0] * behind, 0, az + along[1] * at + inward[1] * behind),
      yaw: Math.atan2(-along[1], along[0]), width: to - from, top: 4.93, bottom: 0.82, roll: 0.055, hem: 0.34,
    });
  }
  list.push({ middle: new Vector3(-2, 0, -14.65), yaw: 0, width: 2.74, top: 5.21, bottom: 3.44, roll: 0.05, hem: 0.2 });
  return list;
})();

export const blindCount = BLINDS.length;

/** The room each blind takes between fully up and fully down, as a box and the way into it. For the checks. */
export const blindSpaces = (): { box: Box3; into: Matrix4 }[] => BLINDS.map((one) => ({
  box: new Box3(new Vector3(-one.width / 2, one.bottom - 0.018, -one.roll), new Vector3(one.width / 2, one.top + one.roll, one.roll)),
  into: new Matrix4().makeRotationY(one.yaw).setPosition(one.middle.x, 0, one.middle.z).invert(),
}));

export const cloth = {
  /** Light on the side of the room. */
  front: { value: new Color(1, 1, 1) },
  /** Daylight that comes through the linen. */
  through: { value: new Color(0, 0, 0) },
};

const VERTEX = `
attribute vec3 span;
varying vec3 vAt;
varying vec3 vNormalAt;
varying float vWidth;
varying float vDeep;
void main() {
  // metres along the blind, height above the floor, and how far down from the roll
  vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vAt = vec3(position.x * span.x, world.y, span.y - world.y);
  vNormalAt = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  vWidth = span.x;
  vDeep = world.z;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const material = (isCloth: boolean) => new ShaderMaterial({
  uniforms: cloth,
  side: 2,
  vertexShader: VERTEX,
  fragmentShader: `
uniform vec3 front;
uniform vec3 through;
varying vec3 vAt;
varying vec3 vNormalAt;
varying float vWidth;
varying float vDeep;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float thread(float x) { float cell = floor(x); return mix(hash(vec2(cell, 3.0)), hash(vec2(cell + 1.0, 3.0)), smoothstep(0.0, 1.0, fract(x))); }
void main() {
  vec3 linen = vec3(0.80, 0.68, 0.50);
  float up = 0.72 + 0.28 * vNormalAt.y;
  ${isCloth ? `
  // slubs: uneven threads both ways, gone before they are smaller than a pixel
  float fine = clamp(1.0 - fwidth(vAt.x) * 70.0, 0.0, 1.0);
  float weave = (thread(vAt.x * 140.0) + thread(vAt.y * 150.0 + 40.0) - 1.0) * 0.16 * fine + (thread(vAt.x * 23.0) + thread(vAt.y * 27.0 + 9.0) - 1.0) * 0.05;
  // the cloth hangs in very soft waves
  float wave = sin(vAt.x * 3.1 + sin(vAt.y * 0.6)) * 0.035;
  // darker under the roll and at the edges, brightest where the sky stands
  float sky = mix(0.5, 1.0, smoothstep(0.6, 3.6, vAt.y)) * (1.0 - 0.35 * exp(-vAt.z * 5.0));
  // the sun stands behind the cloth
  sky += 0.34 * exp(-(pow((vDeep + 8.6) * 0.3, 2.0) + pow((vAt.y - 3.3) * 0.62, 2.0)));
  // the town and its trees, no more than a breath of shade
  sky *= 1.0 - 0.16 * smoothstep(0.1, -0.35, vAt.y - 1.75 - 0.42 * thread(vDeep * 0.9) - 0.2 * thread(vDeep * 2.7 + 5.0));
  float edge = smoothstep(0.0, 0.03, vWidth * 0.5 - abs(vAt.x));
  vec3 color = linen * front * (0.86 + weave + wave) + linen * through * sky * (0.9 + weave * 1.4 + wave) * mix(0.75, 1.0, edge);` : `
  vec3 color = linen * front * up + linen * through * 0.12;`}
  gl_FragColor = vec4(color, 1.0);
}`,
});

/** Where each blind stands, 0 rolled up to 1 down. Written by Daylight. */
export const hanging: number[] = BLINDS.map(() => 0);

export function Blinds() {
  const parts = useMemo(() => {
    const make = (geometry: ConstructorParameters<typeof InstancedMesh>[0], isCloth: boolean, name: string) => {
      const mesh = new InstancedMesh(geometry, material(isCloth), BLINDS.length);
      mesh.name = `blinds_${name}`;
      mesh.frustumCulled = false;
      mesh.raycast = () => {};
      mesh.geometry!.setAttribute('span', new InstancedBufferAttribute(new Float32Array(BLINDS.flatMap((one) => [one.width, one.top, 0])), 3));
      return mesh;
    };
    return {
      cloth: make(new PlaneGeometry(1, 1).translate(0, -0.5, 0), true, 'cloth'),
      roll: make(new CylinderGeometry(1, 1, 1, 20).rotateZ(Math.PI / 2), false, 'roll'),
      bar: make(new BoxGeometry(1, 0.035, 0.018), false, 'bar'),
    };
  }, []);
  useEffect(() => () => { for (const part of Object.values(parts)) { part.geometry.dispose(); (part.material as ShaderMaterial).dispose(); part.dispose(); } }, [parts]);

  const shown = useMemo<{ at: number[] }>(() => ({ at: [] }), []);
  useFrame(() => {
    if (BLINDS.every((_, i) => shown.at[i] === hanging[i])) return;
    shown.at = [...hanging];
    const matrix = new Matrix4();
    const turn = new Quaternion();
    const place = new Vector3();
    BLINDS.forEach((one, i) => {
      const down = one.hem + (one.top - one.bottom - one.hem) * hanging[i]!;
      // the roll gets thinner as the cloth leaves it
      const roll = one.roll * (1 - 0.45 * hanging[i]!);
      turn.setFromAxisAngle(new Vector3(0, 1, 0), one.yaw);
      place.copy(one.middle).setY(one.top);
      parts.roll.setMatrixAt(i, matrix.compose(place, turn, new Vector3(one.width, roll, roll)));
      parts.cloth.setMatrixAt(i, matrix.compose(place, turn, new Vector3(one.width, down, 1)));
      place.y = one.top - down;
      parts.bar.setMatrixAt(i, matrix.compose(place, turn, new Vector3(one.width, 1, 1)));
    });
    for (const part of Object.values(parts)) part.instanceMatrix.needsUpdate = true;
  }, -1);

  return <group name="blinds">{Object.values(parts).map((part) => <primitive key={part.name} object={part} />)}</group>;
}
