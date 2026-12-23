import { useGLTF } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { Quaternion, Vector3 } from 'three';
import { SPOUT } from '../../../shared/office/spots';
import { SIT_HIPS, type Actor } from '../../../shared/office/world';
import { world } from '../office';
import type { Vec } from './poser';
import { Rig } from './rig';
import { stage } from './stage';

const ROBOT = './models/robot.glb';

let version = 0;
world.subscribe(() => version++);
const subscribe = (changed: () => void) => world.subscribe(changed);

const UP = new Vector3(0, 1, 0);

function Robot({ actor, index }: { actor: Actor; index: number }) {
  const { scene } = useGLTF(ROBOT, false, false);
  const get = useThree((state) => state.get);
  const rig = useMemo(() => new Rig(scene, actor.look, index), [scene, actor.look, index]);
  useEffect(() => () => rig.dispose(), [rig]);
  const carry = useRef({ k: 0, rest: new Vector3(), tilt: 0, time: world.time - 0.016 });

  useFrame(() => {
    // the world's own time, so that a paused or hand-stepped world poses the same way
    const dt = Math.min(world.time - carry.current.time, 0.1);
    if (dt <= 0) return;
    carry.current.time = world.time;
    const set = stage();
    const mug = set?.mugs.get(actor.desk.id);
    const spout = new Vector3(...SPOUT);
    const rest = actor.reach === 'spout' || actor.mug === 'spout' ? spout : mug?.home;

    // the wrist target that puts the hand on the mug, in seated model units
    let reach: Vec = [-0.3, 0.78, 0.3];
    if (rest) {
      const local = rest.clone();
      local.x -= actor.x;
      local.z -= actor.z;
      local.applyAxisAngle(UP, -actor.yaw).divideScalar(actor.desk.scale);
      const side = local.x < 0 ? -1 : 1;
      const hips = actor.sit > 0.5 ? actor.hips : 0.75;
      reach = [local.x + (local.x < -0.1 || side > 0 ? -side * 0.03 : 0), local.y + 0.07 - (hips - SIT_HIPS), local.z - 0.09];
    }
    const other = actor.lookAt
      ? Math.atan2(
          Math.sin(Math.atan2(actor.lookAt[0] - actor.x, actor.lookAt[1] - actor.z) - actor.yaw),
          Math.cos(Math.atan2(actor.lookAt[0] - actor.x, actor.lookAt[1] - actor.z) - actor.yaw),
        )
      : null;
    rig.update(actor, world.time, dt, get().camera.position, { other, reach });

    // its own mug: on the desk, in the hand or under the spout
    if (!mug || world.desks.get(actor.desk.id)!.owner !== actor.id) return;
    const state = carry.current;
    if (actor.mug !== 'hand') state.rest.copy(actor.mug === 'spout' ? spout : mug.home);
    else if (state.k === 0) state.rest.copy(actor.reach === 'spout' ? spout : mug.home);
    const goal = actor.mug === 'hand' ? 1 : 0;
    state.k += (goal - state.k) * (1 - Math.exp(-dt / 0.07));
    if (Math.abs(state.k - goal) < 0.01) state.k = goal;
    if (state.k === 0 && actor.mug === 'desk') {
      mug.node.quaternion.identity();
      return;
    }
    mug.node.visible = true;
    const held = rig.grip.clone();
    held.y -= 0.045;
    mug.node.position.lerpVectors(state.rest, held, state.k);
    // it tips toward the face to drink
    state.tilt += ((actor.gesture === 'sip' && world.time - actor.since > 0.3 && world.time - actor.since < 1.1 ? 0.6 : 0) - state.tilt) * (1 - Math.exp(-dt / 0.12));
    mug.node.quaternion.setFromAxisAngle(UP, actor.yaw * state.k);
    mug.node.quaternion.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -state.tilt));
  });

  return <primitive object={rig.group} />;
}

export function Robots() {
  useSyncExternalStore(subscribe, () => version);
  // a robot's place in the list keeps it out of step with the others
  const order = useRef(new Map<string, number>());
  return [...world.actors.values()].map((actor) => {
    let index = order.current.get(actor.id);
    if (index === undefined) order.current.set(actor.id, (index = order.current.size));
    return <RobotSlot key={actor.id} actor={actor} index={index} />;
  });
}

/** Robots still waiting outside are not drawn. */
function RobotSlot({ actor, index }: { actor: Actor; index: number }) {
  const ref = useRef<import('three').Group>(null);
  useFrame(() => {
    if (ref.current) ref.current.visible = actor.where !== 'queued';
  });
  return (
    <group ref={ref}>
      <Robot actor={actor} index={index} />
    </group>
  );
}

useGLTF.preload(ROBOT, false, false);
