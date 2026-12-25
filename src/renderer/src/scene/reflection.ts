import { Matrix4, type Texture } from 'three';

/** Shared by the floor material and the pass that renders its mirror image. */
export const reflectionUniforms: {
  reflectionMap: { value: Texture | null };
  reflectionMatrix: { value: Matrix4 };
} = {
  reflectionMap: { value: null },
  reflectionMatrix: { value: new Matrix4() },
};
