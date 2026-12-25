import { Bloom, BrightnessContrast, EffectComposer, HueSaturation, N8AO, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { useFrame } from '@react-three/fiber';
import { ToneMappingMode } from 'postprocessing';
import { Vector2 } from 'three';

const drawn = new Vector2();

/**
 * The composer reads the size of the canvas while React renders it and sets that size a moment later. When the chat opens
 * between the two, it puts the old size back behind the canvas's own bookkeeping, and nothing would ever correct it.
 */
function KeepSize() {
  useFrame(({ gl, size }) => {
    gl.getSize(drawn);
    if (drawn.width !== size.width || drawn.height !== size.height) gl.setSize(size.width, size.height);
  });
  return null;
}

export function Effects() {
  return <>
    <KeepSize />
    <EffectComposer multisampling={0}>
      <N8AO aoRadius={0.35} distanceFalloff={0.6} intensity={1.3} color="#3d2210" halfRes />
      <Bloom mipmapBlur intensity={0.45} luminanceThreshold={1.05} luminanceSmoothing={0.2} />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <HueSaturation saturation={-0.05} />
      <BrightnessContrast brightness={-0.005} contrast={0.05} />
      <Vignette offset={0.28} darkness={0.3} />
      <SMAA />
    </EffectComposer>
  </>;
}
