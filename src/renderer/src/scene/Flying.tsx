// Draws what flies from one person to another: a fine line of light, a card with a small sign on it, a few sparks behind
// the card and a glow where it leaves and lands. Everything is made once and only hidden while nothing flies.
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Group, Mesh, ShaderMaterial, SRGBColorSpace, Vector3, type IUniform } from 'three';
import { KINDS, LANDS, LASTS, LEAVES, MOST, type Flight, type Kind } from '../../../shared/office/flight';
import { flights } from '../office';

/** The tones of the chat: teal for work under way, green for finished, amber for another round, red for failed, grey for what the user stopped; words are the CEO's blue. */
const TONES: Record<Kind, string> = { task: '#0d8f88', report: '#4f9a2c', return: '#dc8a0c', failed: '#d2402c', stopped: '#7d7870', message: '#3f74c9', answer: '#3f74c9' };

/** Signs on a field of 24 by 24. */
const SIGNS: Record<Kind, string> = {
  task: 'M7 4h7l3.500 3.500V20H7zM10 11h5M10 15h5',
  report: 'M5 12.800l4.700 4.700L19.500 7',
  return: 'M6.200 9.200A7 7 0 1 1 5 13M5.800 4.200v5.200H11',
  failed: 'M12 4.500v9.500M12 18.800v.1',
  stopped: 'M8.500 6v12M15.500 6v12',
  message: 'M4 5h16v11h-8.500L7 19.800V16H4z',
  answer: 'M4 5h16v11h-3v3.800L12.500 16H4zM8 9h8M8 12h5',
};

const CELL = 160;
function cards(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = CELL * KINDS.length;
  canvas.height = CELL;
  const c = canvas.getContext('2d');
  if (!c) throw new Error('2D canvas is unavailable');
  KINDS.forEach((kind, i) => {
    c.save();
    c.translate(CELL * i, 0);
    // the light around it fades out inside its own field
    const light = c.createRadialGradient(80, 80, 30, 80, 80, 79);
    light.addColorStop(0, `${TONES[kind]}b0`);
    light.addColorStop(0.55, `${TONES[kind]}48`);
    light.addColorStop(1, `${TONES[kind]}00`);
    c.fillStyle = light;
    c.fillRect(0, 0, CELL, CELL);
    c.beginPath();
    c.roundRect(37, 37, 86, 86, 24);
    c.fillStyle = '#fffaf0';
    c.fill();
    c.lineWidth = 6;
    c.strokeStyle = TONES[kind];
    c.stroke();
    c.translate(80 - 31, 80 - 31);
    c.scale(62 / 24, 62 / 24);
    c.lineWidth = kind === 'failed' ? 3.6 : kind === 'report' ? 3.2 : 2.4;
    c.lineCap = c.lineJoin = 'round';
    c.stroke(new Path2D(SIGNS[kind]));
    c.restore();
  });
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

const SEGMENTS = 72;
const SPARKS = 30;

/** A strip along the curve; `position` holds the place along it and the side. */
function strip(): BufferGeometry {
  const points: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= SEGMENTS; i++) {
    points.push(i / SEGMENTS, -1, 0, i / SEGMENTS, 1, 0);
    if (i < SEGMENTS) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  return shape(points, index);
}

/** Squares; the third value tells them apart. */
function squares(count: number): BufferGeometry {
  const points: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < count; i++) {
    points.push(-1, -1, i, 1, -1, i, -1, 1, i, 1, 1, i);
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
  }
  return shape(points, index);
}

function shape(points: number[], index: number[]): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  geometry.setIndex(index);
  return geometry;
}

const COMMON = /* glsl */ `
  uniform vec3 arc[4];
  uniform float age;
  uniform float card;
  uniform vec3 tone;
  vec3 along(float t) {
    float s = 1.0 - t;
    return s * s * s * arc[0] + 3.0 * s * s * t * arc[1] + 3.0 * s * t * t * arc[2] + t * t * t * arc[3];
  }
  // metres that cover this share of the picture's height at a depth, but never a silly size next to the camera
  float sized(float share, float depth, float least) { return max(least, share * 2.0 * depth / projectionMatrix[1][1]); }
`;

const LINE = {
  vertex: /* glsl */ `
    varying vec2 place;
    void main() {
      float t = position.x;
      vec4 at = viewMatrix * vec4(along(t), 1.0);
      vec4 next = viewMatrix * vec4(along(t + 0.01), 1.0);
      vec2 way = next.xy / -next.z - at.xy / -at.z;
      vec2 side = normalize(vec2(-way.y, way.x) + 1e-6);
      at.xy += side * position.y * sized(0.0105, -at.z, 0.012);
      place = vec2(t, position.y);
      gl_Position = projectionMatrix * at;
    }`,
  fragment: /* glsl */ `
    uniform float head;
    varying vec2 place;
    void main() {
      float across = abs(place.y);
      float core = 1.0 - smoothstep(0.10, 0.27, across);
      float halo = pow(1.0 - across, 2.2);
      float grown = 1.0 - smoothstep(head - 0.10, head, place.x);
      // bright just behind the card, gone a little later; still faint ahead of it
      float behind = card - place.x;
      float light = behind > 0.0 ? exp(-behind * 4.2) : 0.62;
      light *= grown * (1.0 - smoothstep(${(LANDS + 0.02).toFixed(2)}, ${(LANDS + 0.4).toFixed(2)}, age));
      gl_FragColor = vec4(mix(tone * 1.25, vec3(1.22, 1.16, 1.02), core * 0.72), light * max(core * 0.95, halo * 0.55));
    }`,
};

const SPARK = {
  vertex: /* glsl */ `
    varying vec2 place;
    varying float light;
    float some(float n) { return fract(sin(n * 91.7) * 4375.5); }
    void main() {
      float n = position.z;
      float lag = pow(some(n + 1.0), 1.5) * 0.2;
      float t = card - lag;
      vec4 at = viewMatrix * vec4(along(max(t, 0.0)), 1.0);
      float size = sized(0.0066, -at.z, 0.008);
      // they drift apart the longer they are behind
      float turn = some(n + 7.0) * 6.283 + age * 2.0;
      at.xy += vec2(cos(turn), sin(turn)) * size * (0.4 + 18.0 * lag * some(n + 3.0));
      at.xy += position.xy * size * (0.45 + 0.75 * some(n + 5.0));
      light = step(0.001, t) * (1.0 - lag / 0.2) * (0.75 + 0.25 * sin(age * 16.0 + n)) * (1.0 - smoothstep(${LANDS.toFixed(2)}, ${(LANDS + 0.25).toFixed(2)}, age));
      place = position.xy;
      gl_Position = projectionMatrix * at;
    }`,
  fragment: /* glsl */ `
    varying vec2 place;
    varying float light;
    void main() {
      float near = max(0.0, 1.0 - length(place));
      gl_FragColor = vec4(mix(tone * 1.3, vec3(1.25, 1.18, 1.0), near * 0.8), light * smoothstep(0.0, 0.45, near));
    }`,
};

const CARD = {
  vertex: /* glsl */ `
    uniform float field;
    varying vec2 at2;
    varying float light;
    void main() {
      vec4 at = viewMatrix * vec4(along(card), 1.0);
      vec4 next = viewMatrix * vec4(along(min(card + 0.02, 1.0)), 1.0);
      float grown = smoothstep(${(LEAVES - 0.12).toFixed(2)}, ${(LEAVES + 0.12).toFixed(2)}, age);
      float gone = smoothstep(${(LANDS - 0.08).toFixed(2)}, ${(LANDS + 0.12).toFixed(2)}, age);
      // it leans a little into its way
      float lean = clamp((next.x - at.x) * -1.1, -0.16, 0.16);
      vec2 corner = mat2(cos(lean), sin(lean), -sin(lean), cos(lean)) * position.xy;
      at.xyz *= 1.0 - 0.25 / -at.z;
      at.xy += corner * sized(0.046, -at.z, 0.12) * mix(0.35, 1.0, grown) * mix(1.0, 0.55, gone);
      light = grown * (1.0 - gone);
      at2 = vec2((field + position.x * 0.5 + 0.5) / ${KINDS.length.toFixed(1)}, position.y * 0.5 + 0.5);
      gl_Position = projectionMatrix * at;
    }`,
  fragment: /* glsl */ `
    uniform sampler2D map;
    varying vec2 at2;
    varying float light;
    void main() {
      vec4 paper = texture2D(map, at2);
      gl_FragColor = vec4(paper.rgb * 1.08, paper.a * light);
    }`,
};

const GLOW = {
  vertex: /* glsl */ `
    uniform float still;
    varying vec2 place;
    varying float when;
    varying float strong;
    void main() {
      float landing = position.z;
      vec4 at = viewMatrix * vec4(landing > 0.5 ? arc[3] : arc[0], 1.0);
      float begins = still > 0.5 ? 0.0 : landing > 0.5 ? ${(LANDS - 0.06).toFixed(2)} : 0.0;
      float lasts = still > 0.5 ? 1.3 : landing > 0.5 ? ${(LASTS - LANDS + 0.06).toFixed(2)} : 0.5;
      when = clamp((age - begins) / lasts, 0.0, 1.0);
      strong = still > 0.5 ? 1.0 : landing > 0.5 ? 1.0 : 0.6;
      // in front of the screen it belongs to
      at.xyz *= 1.0 - 0.3 / -at.z;
      at.xy += position.xy * (landing > 0.5 ? 0.42 : 0.3);
      place = position.xy;
      gl_Position = projectionMatrix * at;
    }`,
  fragment: /* glsl */ `
    varying vec2 place;
    varying float when;
    varying float strong;
    uniform float still;
    void main() {
      float far = length(place);
      float middle = pow(max(0.0, 1.0 - far), 2.0);
      float edge = mix(0.2, 0.86, 1.0 - pow(1.0 - when, 2.5));
      float ring = still > 0.5 ? 0.0 : exp(-pow((far - edge) / 0.13, 2.0)) * (1.0 - smoothstep(0.7, 1.0, far)) * (1.0 - when);
      float swell = sin(3.14159 * pow(when, 0.6));
      gl_FragColor = vec4(mix(tone * 1.3, vec3(1.25, 1.18, 1.02), middle * 0.55), strong * swell * (middle * 0.85 + ring * 0.3));
    }`,
};

const PARTS = [[LINE, strip], [SPARK, () => squares(SPARKS)], [CARD, () => squares(1)], [GLOW, () => squares(2)]] as const;

const ease = (p: number): number => (p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p));
const share = (p: number): number => Math.max(0, Math.min(1, p));

interface Slot {
  group: Group;
  uniforms: Record<string, IUniform>;
  key: number;
}

function slots(): { all: Slot[]; dispose: () => void } {
  const map = cards();
  const shapes = PARTS.map(([, make]) => make());
  const all = Array.from({ length: MOST }, (): Slot => {
    const uniforms: Slot['uniforms'] = {
      arc: { value: [0, 1, 2, 3].map(() => new Vector3()) }, age: { value: 0 }, card: { value: 0 }, head: { value: 0 }, still: { value: 0 }, field: { value: 0 }, tone: { value: new Color() }, map: { value: map },
    };
    const group = new Group();
    PARTS.forEach(([{ vertex, fragment }], i) => {
      const material = new ShaderMaterial({ uniforms, vertexShader: COMMON + vertex, fragmentShader: COMMON.replace(/\/\/ metres[\s\S]*/, '') + fragment, transparent: true, depthWrite: false, side: DoubleSide });
      const mesh = new Mesh(shapes[i], material);
      mesh.frustumCulled = false;
      mesh.raycast = () => {};
      mesh.renderOrder = 20 + i;
      group.add(mesh);
    });
    return { group, uniforms, key: 0 };
  });
  return { all, dispose: () => {
    map.dispose();
    for (const one of shapes) one.dispose();
    for (const { group } of all) for (const mesh of group.children) ((mesh as Mesh).material as ShaderMaterial).dispose();
  } };
}

function show({ group, uniforms }: Slot, flight: Flight): void {
  const set = (name: string, value: number): void => { uniforms[name]!.value = value; };
  if (group.userData['key'] !== flight.key) {
    group.userData['key'] = flight.key;
    flight.arc.forEach((point, i) => (uniforms['arc']!.value as Vector3[])[i]!.set(...point));
    (uniforms['tone']!.value as Color).set(TONES[flight.kind]);
    set('field', KINDS.indexOf(flight.kind));
    set('still', flight.still ? 1 : 0);
    group.children.forEach((mesh, i) => { mesh.visible = !flight.still || i === 3; });
  }
  set('age', flight.age);
  set('head', ease(share(flight.age / 0.55)) * 1.1);
  set('card', ease(share((flight.age - LEAVES) / (LANDS - LEAVES))));
}

/** The first pictures also draw what is still empty, so that no shader has to be made when something flies. */
const WARM = 40;

export function Flying() {
  const { all, dispose } = useMemo(slots, []);
  useEffect(() => dispose, [dispose]);
  const drawn = useRef(0);
  useFrame(() => {
    const warm = drawn.current < WARM && drawn.current++ >= 0;
    all.forEach((slot, i) => {
      const flight = flights.active.find((one) => one.key % MOST === i);
      slot.group.visible = flight !== undefined || warm;
      if (flight) show(slot, flight);
      else if (warm) slot.uniforms['age']!.value = -1;
    });
  });
  return all.map(({ group }, i) => <primitive key={i} object={group} />);
}
