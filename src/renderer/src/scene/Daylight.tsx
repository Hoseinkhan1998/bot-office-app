// Turns the time outside and the theme into light: the two bakes, the blinds, the town, and the live light on robots and chairs.
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Color, Object3D, PMREMGenerator, Vector3, type DirectionalLight, type WebGLRenderTarget } from 'three';
import layout from '../../../../assets/layout.json';
import { daylight, placeOf } from '../../../shared/daylight';
import { ambience, blindAt, BLIND_SECONDS, blindsFor, type Ambience } from '../../../shared/office/ambience';
import { now } from '../now';
import { world } from '../office';
import { isDark } from '../theme';
import { blindCount, cloth, hanging } from './Blinds';
import { outside } from './city';
import { dim, light, SUN } from './light';

const SUN_COLOR = new Color().setRGB(...(layout.light.sunColor as [number, number, number]));
const LAMP_COLOR = new Color().setRGB(1, 0.7, 0.4);
const ABOVE = new Vector3(0.1, 1, 0.16).normalize();
const MIDDLE = new Vector3(0, 0, -9);
/** As strong as a cosy evening; the bake of the lamps is made in the same unit as the day. */
const EVENING = 1.4;
/** After a jump of the clock, or when the window was away this long, the light is simply right. */
const AWAY = 2500;

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const white = new Color(1, 1, 1);
const gold = new Color(1, 0.7, 0.46);
const linen = new Color(1, 0.8, 0.56);

export function Daylight() {
  const get = useThree((state) => state.get);
  const key = useRef<DirectionalLight>(null);
  const front = useRef<DirectionalLight>(null);
  const target = useMemo(() => {
    const object = new Object3D();
    object.position.copy(MIDDLE);
    object.updateMatrixWorld();
    return object;
  }, []);
  const seen = useRef({ wall: 0, steady: 0, blinds: -1, dark: false, place: placeOf(Intl.DateTimeFormat().resolvedOptions().timeZone), zoneAt: 0 });
  /** The room as robots and chairs mirror it. */
  const mirror = useRef<{ target: WebGLRenderTarget; level: number; at: number; state: Ambience } | null>(null);

  useEffect(() => () => { mirror.current?.target.dispose(); mirror.current = null; }, []);

  useFrame(() => {
    const self = seen.current;
    const wall = now();
    const steady = performance.now();
    const passed = steady - self.steady;
    const first = self.steady === 0;
    // the clock was set, the computer slept, or nobody looked: no show, only the right light
    const jumped = first || passed > AWAY || Math.abs(wall - self.wall - passed) > AWAY;
    if (jumped || steady - self.zoneAt > 60_000) {
      self.place = placeOf(Intl.DateTimeFormat().resolvedOptions().timeZone);
      self.zoneAt = steady;
    }
    self.wall = wall;
    self.steady = steady;

    const day = daylight(wall, self.place);
    const down = blindsFor(day, isDark());
    if (jumped || world.reduced || self.blinds < 0) self.blinds = down * BLIND_SECONDS;
    else self.blinds = Math.max(0, Math.min(BLIND_SECONDS, self.blinds + (down ? 1 : -1) * (passed / 1000)));
    let blinds = 0;
    for (let i = 0; i < blindCount; i++) blinds += (hanging[i] = blindAt(i, blindCount, self.blinds)) / blindCount;
    const state = ambience(day, blinds);

    // ---- what is baked
    const evening = 4 * day * (1 - day);
    outside.value = day;
    light.sunless.value = (1 - state.sun) * 0.9;
    light.dayLight.value.copy(white).lerp(gold, evening * 0.7).lerp(linen, blinds * 0.8).multiplyScalar(state.day * mix(2.1, 1, state.sun));
    light.lampLight.value.setScalar(state.lamps * EVENING);
    light.leaning.value.copy(ABOVE).lerp(SUN, state.sun).normalize();
    dim(1 - Math.min(1, state.day * 0.8 + 0.2 * state.sun));
    cloth.front.value.setRGB(0.6, 0.56, 0.5).multiplyScalar(state.day).add(LAMP.copy(LAMP_COLOR).multiplyScalar(state.lamps * 0.3));
    cloth.through.value.setRGB(1, 0.8, 0.55).multiplyScalar(day * mix(0.35, 0.92, blinds));

    // ---- what is live: one beam with shadows, first the sun and then the lamps above
    const { gl, scene } = get();
    const sunny = state.sun > 0.02;
    const beam = key.current!;
    if (beam.userData['sunny'] !== sunny) {
      beam.userData['sunny'] = sunny;
      if (sunny) beam.position.copy(SUN).multiplyScalar(16).add(MIDDLE);
      else beam.position.copy(MIDDLE).addScaledVector(ABOVE, 3.3);
      beam.color.copy(sunny ? SUN_COLOR : LAMP_COLOR);
      // the lamps hang below the roof, which would shade them
      beam.shadow.camera.near = sunny ? 1 : 0;
      beam.shadow.camera.far = sunny ? 34 : 8;
      beam.shadow.radius = 4;
      beam.shadow.normalBias = sunny ? 0.02 : 0.05;
      beam.shadow.bias = sunny ? -0.0002 : -0.004;
      beam.shadow.camera.updateProjectionMatrix();
      gl.shadowMap.needsUpdate = true;
    }
    // the sun has left before the lamps take over, so the change of side is not seen
    beam.intensity = sunny ? layout.light.sunStrength * 0.5 * state.sun : 1.5 * state.lamps * (1 - state.sun * 50);
    front.current!.intensity = 1.6 * state.day + 0.42 * state.lamps;
    front.current!.color.set('#fff1e4').lerp(LAMP_COLOR, Math.min(1, state.lamps * 0.6));

    // ---- the room in the mirror: taken again when the light has changed, a few times at most, and scaled in between
    const level = state.day + state.lamps * 0.3;
    const old = mirror.current;
    const settled = self.blinds === 0 || self.blinds === BLIND_SECONDS;
    const changed = !old || Math.abs(state.day - old.state.day) + Math.abs(state.lamps - old.state.lamps) + Math.abs(state.outside - old.state.outside) > (settled ? 0.12 : 0.5);
    if (changed && (!old || settled || steady - old.at > 500)) {
      const generator = new PMREMGenerator(gl);
      const robots = scene.getObjectByName('robots');
      const { background, environmentIntensity } = scene;
      if (robots) robots.visible = false;
      scene.background = new Color('#b9a58e').multiplyScalar(Math.min(1, level));
      scene.environmentIntensity = 1;
      const capture = () => generator.fromScene(scene, 0.02, 0.1, 40, { size: 256, position: new Vector3(0, 1.5, -6.5) });
      let next = capture();
      scene.environment = next.texture;
      if (!old) {
        // Twice at the start, so that the captured room also contains its own reflections once.
        const bare = next;
        next = capture();
        scene.environment = next.texture;
        bare.dispose();
      }
      scene.background = background;
      scene.environmentIntensity = environmentIntensity;
      if (robots) robots.visible = true;
      old?.target.dispose();
      generator.dispose();
      gl.shadowMap.needsUpdate = true;
      mirror.current = { target: next, level, at: steady, state };
    }
    scene.environmentIntensity = level / mirror.current!.level;
  }, -2);

  return (
    <>
      <directionalLight
        ref={key}
        castShadow
        target={target}
        shadow-mapSize={[4096, 4096]}
        shadow-camera-left={-12}
        shadow-camera-right={12}
        shadow-camera-top={12}
        shadow-camera-bottom={-12}
        shadow-bias={-0.0002}
        shadow-normalBias={0.02}
      />
      {/* The open side of the room, as in the bake. */}
      <directionalLight ref={front} position={[1, 4, 3]} />
    </>
  );
}

const LAMP = new Color();
