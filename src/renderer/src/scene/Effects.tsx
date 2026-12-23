import { Bloom, BrightnessContrast, EffectComposer, HueSaturation, N8AO, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';

export function Effects() {
  return (
    <EffectComposer multisampling={0}>
      <N8AO aoRadius={0.45} distanceFalloff={0.8} intensity={1.7} color="#4a2a14" halfRes />
      <Bloom mipmapBlur intensity={0.45} luminanceThreshold={1.05} luminanceSmoothing={0.2} />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <HueSaturation saturation={-0.04} />
      <BrightnessContrast brightness={0.035} contrast={-0.02} />
      <Vignette offset={0.28} darkness={0.3} />
      <SMAA />
    </EffectComposer>
  );
}
