import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import { handAngles } from '../../../shared/clock';
import { now } from '../now';

/** Turns the wall clock's hands to the computer's local time. */
export function Clock() {
  const scene = useThree((state) => state.scene);
  const shown = useRef(-1);

  useFrame(() => {
    // Read every frame, so it is right at once after sleep or a change of time.
    const time = new Date(now());
    const stamp = time.getHours() * 3600 + time.getMinutes() * 60 + time.getSeconds();
    if (stamp === shown.current) return;
    const angles = handAngles(time);
    const hands = (['hour', 'minute', 'second'] as const).map((name) => ({ name, node: scene.getObjectByName(`hand_${name}`) }));
    if (hands.some((hand) => !hand.node)) return;
    for (const { name, node } of hands) node!.rotation.z = -angles[name];
    shown.current = stamp;
  });

  return null;
}
