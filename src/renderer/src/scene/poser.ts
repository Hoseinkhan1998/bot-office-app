// What a robot's upper body and face do for each thing it can be doing. Targets only:
// the rig damps its way toward them, so every change of gesture is a smooth one.
import type { Actor } from '../../../shared/office/world';
import { downOf, forwardOf, leanOf, RISE } from '../../../shared/office/sitting';
import type { Expression } from '../textures';

export type Vec = [number, number, number];

export interface Hand {
  /**
   * Wrist position in model units, as measured on a robot seated at a desk
   * (pelvis at 0, 0.56, 0). The rig carries it along when the pelvis moves.
   */
  at: Vec;
  /** Hand direction: pitch about x (negative points up), yaw, roll about the fingers. */
  turn: Vec;
}

export interface Pose {
  torso: Vec;
  head: Vec;
  left: Hand;
  right: Hand;
  face: Expression;
  /** What is in the hands besides what the world says is held. */
  prop: 'folder' | 'pad' | null;
  /** Side of the arm that reaches for something: 1 left, -1 right, 0 neither. */
  reaching: number;
}

export interface Around {
  /** Seconds since this gesture began. */
  t: number;
  /** World seconds, offset per robot so that no two move in step. */
  clock: number;
  /** Yaw of the head, relative to the body, that looks at the viewer. */
  viewer: number;
  /** Yaw toward whoever is being talked to. */
  other: number | null;
  /** Wrist target that reaches the mug. */
  reach: Vec;
}

const DOWN = Math.PI / 2;
const sin = Math.sin;
const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));
const FACE: Expression = { eyes: 'style', mouth: 'style', x: 0, y: 0 };

/** A repeatable 0..1 per step, for actions that must not tick like a metronome. */
function chance(n: number): number {
  const s = sin(n * 91.3) * 43758.5453;
  return s - Math.floor(s);
}

const hand = (x: number, y: number, z: number, pitch = 0, yaw = 0, roll = 0): Hand => ({
  at: [x, y, z],
  turn: [pitch, yaw, roll],
});

/** Hands on the keyboard: where the approved seated robot has them. */
const keys = (side: number, lift = 0): Hand => hand(side * 0.135, 0.766 + lift, 0.335, 0, -side * 0.12);
/** Hands resting on the thighs. */
const lap = (side: number): Hand => hand(side * 0.125, 0.67, 0.17, 0.25, -side * 0.15);
/** Arms hanging beside a standing body. */
/** They come up a little when it runs. */
const hang = (side: number, speed = 0): Hand => {
  const run = clamp((speed - 1.5) / 1.2, 0, 1);
  return hand(side * 0.235, 0.45 + 0.13 * run, 0.03 + 0.09 * run, DOWN - 0.15 - run);
};

function rest(a: Actor, side: number): Hand {
  // between sitting and standing the hands stay clear of the seat
  if (a.sit > 0 && a.sit < 1) return hand(side * (a.seat ? 0.21 : 0.25), 0.45 + 0.25 * Math.min(1, a.sit * 2), 0.03 + 0.14 * a.sit, DOWN - 0.15 - 1.15 * a.sit);
  if (a.where === 'desk') return keys(side);
  if (a.where === 'seat') return lap(side);
  return hang(side, a.speed);
}

function typing(side: number, clock: number, speed = 1): Hand {
  return keys(side, Math.abs(sin(clock * 11 * speed + side * 1.6)) * 0.018);
}

/** The pose at a desk for each kind of work. */
function work(a: Actor, base: Pose, around: Around): void {
  const { clock, viewer } = around;
  const mouse = a.desk.mouse;
  // the hand on the mouse's side
  const set = (side: number, value: Hand) => (side > 0 ? (base.left = value) : (base.right = value));
  const mousing = (dx: number, dz: number) => set(mouse, hand(mouse * 0.285 + dx, 0.77, 0.34 + dz, 0, -mouse * 0.05));
  // heads stay turned partly to the viewer, so faces can still be seen
  base.head = [0.07, viewer * 0.78, 0];
  const beat = Math.floor(clock / 3.4);
  const into = clock - beat * 3.4;

  if (a.role === 'pm' && a.activity !== 'waiting' && a.activity !== 'error' && a.activity !== 'done' && a.activity !== 'thinking') {
    const phase = Math.floor(clock / 7) % 3;
    if (phase === 0) {
      // at the board behind
      base.torso = [0, 0.55, 0];
      base.head = [-0.18, 1.25, 0];
      base.right = hand(-0.3, 0.98, 0.14, -0.9, -0.8);
      base.left = keys(1);
      base.face = { eyes: 'open', mouth: 'flat', x: 0, y: -0.5 };
      return;
    }
    if (phase === 2) {
      // notes beside the laptop
      base.head = [0.3, 0.2, 0.06];
      base.left = keys(1);
      base.right = hand(-0.25 + sin(clock * 9) * 0.02, 0.77, 0.3 + sin(clock * 2.3) * 0.02, 0.1, 0.3);
      base.prop = 'pad';
      return;
    }
    base.left = typing(1, clock, 0.8);
    base.right = typing(-1, clock, 0.8);
    base.head = [0.18, viewer * 0.3, 0];
    return;
  }

  switch (a.activity) {
    case 'coding': {
      const reading = chance(beat) > 0.66;
      if (!reading) [base.left, base.right] = [typing(1, clock, 1.5), typing(-1, clock, 1.5)];
      else {
        base.head = [0.02 + (into > 2.4 ? Math.max(0, sin((into - 2.4) * 9)) * 0.22 : 0), viewer * 0.2, 0];
        base.face = { eyes: into > 2.4 ? 'arc' : 'open', mouth: 'flat', x: sin(clock * 2.2) * 0.5, y: -0.1 };
      }
      return;
    }
    case 'researching': {
      base.torso = [0.1, 0, 0];
      base.head = [0.08, viewer * 0.2 + sin(clock * 1.7) * 0.07, 0];
      base.face = { eyes: 'open', mouth: 'flat', x: ((clock * 0.9) % 1) * 1.4 - 0.7, y: 0.1 };
      if (chance(beat) > 0.74) {
        // takes a note
        base.head = [0.34, -mouse * 0.2, 0];
        set(-mouse, hand(-mouse * 0.27 + sin(clock * 10) * 0.018, 0.772, 0.31 + sin(clock * 2.1) * 0.02, 0.1, mouse * 0.3));
        mousing(0, 0);
        base.prop = 'pad';
      } else {
        mousing(0, sin(clock * 5) * 0.012 * (into % 1.1 < 0.5 ? 1 : 0));
        set(-mouse, keys(-mouse));
      }
      return;
    }
    case 'designing': {
      const judging = chance(beat) > 0.7;
      mousing(judging ? 0 : sin(clock * 2.7) * 0.05 + sin(clock * 1.3) * 0.02, judging ? 0 : sin(clock * 2.1 + 1) * 0.045);
      set(-mouse, keys(-mouse));
      if (judging) {
        base.torso = [-0.07, 0, 0];
        base.head = [-0.05, viewer * 0.25, (chance(beat + 5) > 0.5 ? 1 : -1) * 0.24];
        base.face = { eyes: 'open', mouth: chance(beat + 2) > 0.5 ? 'smile' : 'flat', x: 0, y: -0.1 };
      }
      return;
    }
    case 'data': {
      const down = beat % 2 === 1;
      base.head = down ? [0.36, viewer * 0.25, 0] : [-0.02, viewer * 0.25 + sin(clock * 0.9) * 0.1, 0];
      base.face = { eyes: 'open', mouth: 'flat', x: down ? 0 : sin(clock * 1.3) * 0.6, y: down ? 0.6 : -0.1 };
      if (down) [base.left, base.right] = [typing(1, clock), typing(-1, clock)];
      return;
    }
    case 'writing': {
      if (chance(beat) > 0.7) {
        base.head = [-0.28, viewer * 0.6, 0.12];
        base.face = { eyes: 'open', mouth: 'flat', x: 0.5, y: -0.9 };
      } else [base.left, base.right] = [typing(1, clock), typing(-1, clock)];
      return;
    }
    case 'reviewing': {
      // a folder held up, pages turning, a nod or a shake of the head
      const page = clock % 4.2;
      base.left = hand(0.14, 0.84, 0.25, -0.55, -0.3, -0.5);
      base.right = page > 3.5 ? hand(-0.14 + sin((page - 3.5) * 4.5) * 0.19, 0.9, 0.26, -0.7, 0.3, 0.5) : hand(-0.14, 0.84, 0.25, -0.55, 0.3, 0.5);
      base.head = [0.26, viewer * 0.3, 0];
      const verdict = Math.floor(clock / 4.2);
      if (page < 1) {
        if (chance(verdict) > 0.35) base.head[0] = 0.26 + Math.max(0, sin(page * 9)) * 0.16;
        else base.head[1] += sin(page * 11) * 0.22;
      }
      base.face = { eyes: 'open', mouth: chance(verdict) > 0.35 ? 'smile' : 'flat', x: sin(clock * 2) * 0.4, y: 0.5 };
      base.prop = 'folder';
      return;
    }
    case 'thinking': {
      base.right = hand(-0.085, 0.93, 0.21, -1.1, 0.5);
      base.left = keys(1);
      base.head = [-0.1, viewer * 0.6, 0.17];
      base.face = { eyes: 'open', mouth: 'flat', x: 0.5 + sin(clock * 0.8) * 0.2, y: -1 };
      return;
    }
    case 'waiting': {
      base.head = [0, viewer, sin(clock * 0.8) * 0.06];
      base.face = { eyes: 'wide', mouth: 'o', x: 0, y: 0 };
      // a small wave to be noticed, now and then
      if (clock % 6 < 1.8) base.right = hand(-0.34, 1.06 + sin(clock * 3) * 0.015, 0.14, -1.45, sin(clock * 10) * 0.45);
      return;
    }
    case 'done': {
      const up = sin(clock * 6) * 0.025;
      base.left = hand(0.33, 1.1 + up, 0.08, -1.45);
      base.right = hand(-0.33, 1.1 - up, 0.08, -1.45);
      base.head = [-0.1, viewer * 0.85, sin(clock * 3) * 0.07];
      base.face = { eyes: 'arc', mouth: 'laugh', x: 0, y: 0 };
      return;
    }
    case 'error': {
      // hands to the sides of the head
      base.left = hand(0.315, 1.04, 0.09, -1.5, 0.1);
      base.right = hand(-0.315, 1.04, 0.09, -1.5, -0.1);
      base.head = [0.16, viewer * 0.7 + sin(clock * 5) * 0.08, 0];
      base.face = { eyes: 'worried', mouth: 'frown', x: 0, y: 0 };
      return;
    }
  }
}

export function pose(a: Actor, around: Around): Pose {
  const { t, clock, viewer, other } = around;
  const sitting = a.where === 'desk' || a.where === 'seat';
  const p: Pose = {
    torso: [0, 0, 0],
    head: [sin(clock * 0.55) * 0.035, (a.where === 'desk' ? viewer : 0) + sin(clock * 0.37) * 0.09, sin(clock * 0.43) * 0.025],
    left: rest(a, 1),
    right: rest(a, -1),
    face: FACE,
    prop: null,
    reaching: 0,
  };

  switch (a.gesture) {
    case 'push': {
      // hands on the armrests until the weight is over the feet, then at the sides
      const forward = RISE * forwardOf(a.sit);
      const up = (0.75 - a.hips) * (1 - downOf(a.sit));
      const rail = (side: number) => hand(side * 0.287, 0.702 - up - (a.hips - 0.56), 0.005 - forward, 0.05);
      const knee = (side: number) => hand(side * 0.2, 0.7, 0.2, 0.3);
      if (a.sit > 0.5) [p.left, p.right] = a.seat ? [knee(1), knee(-1)] : [rail(1), rail(-1)];
      else [p.left, p.right] = [hang(1), hang(-1)];
      p.head = [-0.12 * leanOf(a.sit), 0, 0];
      break;
    }
    case 'work':
      work(a, p, around);
      break;
    case 'reach': {
      const right = around.reach[0] < 0;
      p.reaching = right ? -1 : 1;
      const value = hand(around.reach[0], around.reach[1], around.reach[2], 0.1, clamp(around.reach[0], -0.6, 0.6));
      if (right) p.right = value;
      else p.left = value;
      p.torso = [sitting ? 0.16 : 0.1, 0, -clamp(around.reach[0] * 0.45, -0.3, 0.3)];
      p.head = [0.28, clamp(around.reach[0] * 1.2, -0.9, 0.9), 0];
      break;
    }
    case 'hold':
      p.right = hand(-0.12, 0.8, 0.23, 0, 0.5);
      break;
    case 'sip': {
      // up, drink, down again
      const up = clamp(Math.min(t / 0.4, (1.4 - t) / 0.35), 0, 1);
      p.right = hand(-0.12 + 0.03 * up, 0.8 + 0.2 * up, 0.23 + 0.015 * up, -0.35 * up, 0.55);
      p.head = [-0.17 * up, p.head[1] * (1 - up), 0];
      p.face = up > 0.8 ? { eyes: 'closed', mouth: 'o', x: 0, y: 0 } : FACE;
      break;
    }
    case 'phone': {
      p.left = hand(0.062, 0.83, 0.25, -0.5, -0.5, -0.5);
      p.right = hand(-0.062, 0.83 + (t % 1.7 < 0.3 ? 0.02 : 0), 0.26, -0.5, 0.5, 0.5);
      p.head = [0.3, viewer * (a.where === 'desk' ? 0.3 : 0), 0];
      const mood = Math.floor(clock / 2.6);
      const react = chance(mood);
      p.face = {
        eyes: react > 0.82 ? 'arc' : react > 0.7 ? 'wide' : 'open',
        mouth: react > 0.82 ? 'laugh' : react > 0.7 ? 'o' : 'smile',
        x: sin(clock * 1.4) * 0.3,
        y: 0.8,
      };
      break;
    }
    case 'stretch': {
      const up = clamp(Math.min(t / 0.9, (3.8 - t) / 0.8), 0, 1);
      p.left = hand(0.135 + 0.2 * up, 0.766 + 0.42 * up, 0.335 - 0.3 * up, -1.5 * up);
      p.right = hand(-0.135 - 0.2 * up, 0.766 + 0.42 * up, 0.335 - 0.3 * up, -1.5 * up);
      p.torso = [-0.05 * up, 0, sin(t * 2.2) * 0.08 * up];
      p.head = [-0.14 * up, p.head[1], 0];
      p.face = up > 0.6 ? { eyes: 'closed', mouth: 'o', x: 0, y: 0 } : FACE;
      break;
    }
    case 'doze': {
      const nod = clamp(t / 3, 0, 1);
      p.left = lap(1);
      p.right = lap(-1);
      p.torso = [0.06 * nod + sin(clock * 1.2) * 0.015, 0, 0];
      p.head = [0.24 * nod + sin(clock * 1.2) * 0.05, viewer * 0.92, 0.2 * nod];
      p.face = { eyes: t > 2 ? 'closed' : 'sleepy', mouth: t > 2 ? 'o' : 'flat', x: 0, y: 0.2 };
      break;
    }
    case 'spin':
      p.left = hand(0.3, 0.86, 0.14, -0.3);
      p.right = hand(-0.3, 0.86, 0.14, -0.3);
      p.head = [-0.1, 0, 0];
      p.face = { eyes: 'arc', mouth: 'laugh', x: 0, y: 0 };
      break;
    case 'wave':
      p.right = hand(-0.35 + sin(t * 10) * 0.035, 1.09, 0.1, -1.5, 0, sin(t * 10) * 0.45);
      p.head = [-0.05, viewer, -0.1];
      p.face = { eyes: 'arc', mouth: 'laugh', x: 0, y: 0 };
      break;
    case 'lean':
      p.torso = [-0.17, 0, 0];
      p.left = hand(0.18, 0.68, 0.13, 0.35, 0.1);
      p.right = hand(-0.18, 0.68, 0.13, 0.35, -0.1);
      p.head = [-0.1, sin(clock * 0.5) * 0.25, sin(clock * 0.33) * 0.08];
      p.face = { eyes: 'arc', mouth: 'smile', x: 0, y: 0 };
      break;
    case 'chat': {
      const yaw = other ?? 0;
      p.torso = [0, clamp(yaw * 0.4, -0.45, 0.45), 0];
      p.head = [sin(clock * 3.1) * 0.05, clamp(yaw * 0.75, -1.1, 1.1), sin(clock * 2) * 0.06];
      p.right = hand(-0.21 + sin(clock * 2.4) * 0.04, 0.84 + sin(clock * 3.7) * 0.05, 0.25, -0.4, -0.2);
      p.face = { eyes: 'open', mouth: clock % 0.5 < 0.25 ? 'o' : 'smile', x: clamp(yaw, -1, 1) * 0.6, y: 0 };
      break;
    }
    case 'nod': {
      const yaw = other ?? 0;
      p.torso = [0, clamp(yaw * 0.4, -0.45, 0.45), 0];
      p.head = [Math.max(0, sin(clock * 7)) * 0.17, clamp(yaw * 0.75, -1.1, 1.1), 0];
      p.face = { eyes: 'style', mouth: 'smile', x: clamp(yaw, -1, 1) * 0.6, y: 0 };
      break;
    }
    case 'laugh': {
      const yaw = other ?? 0;
      p.torso = [-0.13 + Math.abs(sin(clock * 9)) * 0.045, clamp(yaw * 0.3, -0.35, 0.35), 0];
      p.head = [-0.22 + Math.abs(sin(clock * 9)) * 0.07, clamp(yaw * 0.5, -0.8, 0.8), sin(clock * 4) * 0.08];
      p.left = hand(0.11, 0.77, 0.2, 0.2, -0.4);
      p.face = { eyes: 'arc', mouth: 'laugh', x: 0, y: 0 };
      break;
    }
    case 'look': {
      const sweep = sin(t * 1.7) * 0.75;
      p.head = [sin(t * 1.1) * 0.08, sweep, 0];
      p.face = { eyes: 'open', mouth: 'smile', x: sin(t * 1.7 + 0.5) * 0.7, y: 0 };
      if (a.where === 'seat') p.torso = [-0.08, sweep * 0.2, 0];
      break;
    }
    case 'pack': {
      const reach = sin(t * 5.2);
      p.left = hand(0.17 + Math.max(0, reach) * 0.17, 0.86, 0.19, 0.2);
      p.right = hand(-0.17 - Math.max(0, -reach) * 0.17, 0.86, 0.19, 0.2);
      p.head = [0.3, reach * 0.3, 0];
      p.torso = [0.08, reach * 0.1, 0];
      p.face = { eyes: 'open', mouth: 'smile', x: reach * 0.4, y: 0.5 };
      break;
    }
    case 'carry':
      // close to the chest while the desk is in front
      p.left = a.sit > 0.3 ? hand(0.17, 0.805, 0.145, 0, -0.35) : hand(0.17, 0.72, 0.25, 0, -0.35);
      p.right = a.sit > 0.3 ? hand(-0.17, 0.805, 0.145, 0, 0.35) : hand(-0.17, 0.72, 0.25, 0, 0.35);
      p.head = [0, 0, 0];
      p.face = { eyes: 'style', mouth: 'smile', x: 0, y: 0 };
      break;
    case 'rest':
      // a glance round now and then, never in step
      if (a.where !== 'floor' && chance(Math.floor(clock / 5.3)) > 0.75) p.head[1] += sin(clock * 1.6) * 0.4;
      break;
  }

  // one hand is busy with the mug or the box even while the rest of the body moves
  if (a.holding === 'box' && a.gesture === 'wave') p.left = hand(0.04, 0.72, 0.27, 0, -0.4);
  if (a.mug === 'hand' && a.gesture !== 'sip' && a.gesture !== 'reach') p.right = hand(-0.12, 0.8, 0.23, 0, 0.5);

  // the state shows on the face wherever the robot has got to
  if (a.activity === 'error' && a.gesture !== 'work') p.face = { eyes: 'worried', mouth: 'frown', x: 0, y: 0 };
  return p;
}
