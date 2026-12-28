import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { installDebug } from '../debug';
import { drawing } from '../ride';
import { CameraRig } from './CameraRig';
import { LabelDriver } from '../ui/Labels';
import { Blinds } from './Blinds';
import { Clock } from './Clock';
import { Effects } from './Effects';
import { Flying } from './Flying';
import { FloorReflection } from './FloorReflection';
import { Life } from './Life';
import { Daylight } from './Daylight';
import { Robots } from './Robots';
import { Room } from './Room';
import { Sign } from './Sign';
import { Steam } from './Steam';

export function Office() {
  const get = useThree((state) => state.get);

  useEffect(() => {
    drawing.get = get;
    const { gl } = get();
    // Drawn on demand; Life asks again while things move.
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    if (new URLSearchParams(location.search).has('debug')) installDebug(get);
    return () => { drawing.get = null; };
  }, [get]);

  return (
    <>
      <color attach="background" args={['#3a2a1e']} />
      <CameraRig />
      <Clock />
      <Room />
      <Sign />
      <Blinds />
      <Life />
      <LabelDriver />
      <Steam />
      <Flying />
      <group name="robots">
        <Robots />
      </group>
      {/* after the room: it captures the room for indirect light */}
      <Daylight />
      <FloorReflection />
      <Effects />
    </>
  );
}
