import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { installDebug } from '../debug';
import { Backdrop } from './Backdrop';
import { CameraRig } from './CameraRig';
import { Cutaway } from './Cutaway';
import { Effects } from './Effects';
import { FloorReflection } from './FloorReflection';
import { Lighting } from './Lighting';
import { Robots } from './Robots';
import { Room } from './Room';

export function Office() {
  const get = useThree((state) => state.get);

  useEffect(() => {
    const { gl } = get();
    gl.localClippingEnabled = true;
    // Nothing in the set moves enough to matter, so shadows are drawn once.
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    if (new URLSearchParams(location.search).has('debug')) installDebug(get);
  }, [get]);

  return (
    <>
      <Backdrop />
      <CameraRig />
      <Cutaway />
      <Room />
      <group name="robots">
        <Robots />
      </group>
      {/* after the room: it captures the room for indirect light */}
      <Lighting />
      <FloorReflection />
      <Effects />
    </>
  );
}
