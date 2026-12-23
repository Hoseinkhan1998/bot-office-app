import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { Color, HalfFloatType, LinearMipmapLinearFilter, Matrix4, PerspectiveCamera, WebGLRenderTarget, type Object3D } from 'three';
import { frustum } from '../../../shared/camera';
import { useView } from '../view';
import { reflectionUniforms } from './reflection';

const BIAS = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

/** Surfaces lying on the floor would hide the room from a camera below it. */
const HIDDEN = new Set(['floorWood', 'rug']);

/** Where the mirror looks past the ceiling it sees the dim of the roof, not the clear colour. */
const ROOF = new Color('#3a2c20');

/** Renders the room as seen from below the floor. The camera looks level, so this is exact. */
export function FloorReflection() {
  const scene = useThree((state) => state.scene);
  const mirror = useMemo(() => new PerspectiveCamera(), []);
  const target = useMemo(
    () =>
      new WebGLRenderTarget(1024, 683, {
        type: HalfFloatType,
        generateMipmaps: true,
        minFilter: LinearMipmapLinearFilter,
      }),
    [],
  );
  useEffect(() => () => target.dispose(), [target]);

  useFrame(({ gl, size }) => {
    const near = 0.3;
    const f = frustum(useView.getState().view, size.width, size.height, near);
    mirror.position.set(f.position[0], -f.position[1], f.position[2]);
    mirror.rotation.set(0, f.yaw, 0);
    mirror.updateMatrixWorld();
    mirror.projectionMatrix.makePerspective(f.left, f.right, -f.bottom, -f.top, near, 60);
    mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();

    reflectionUniforms.reflectionMap.value = target.texture;
    reflectionUniforms.reflectionMatrix.value.copy(BIAS).multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse);

    const hidden: Object3D[] = [];
    scene.traverse((object) => {
      if (object.visible && HIDDEN.has(object.userData['surface'] as string)) {
        hidden.push(object);
        object.visible = false;
      }
    });
    const previous = gl.getRenderTarget();
    const background = scene.background;
    scene.background = ROOF;
    gl.setRenderTarget(target);
    gl.clear();
    gl.render(scene, mirror);
    gl.setRenderTarget(previous);
    scene.background = background;
    for (const object of hidden) object.visible = true;
  });

  return null;
}
