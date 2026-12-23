import { useThree } from '@react-three/fiber';
import { useLayoutEffect } from 'react';
import { CanvasTexture, SRGBColorSpace } from 'three';

/** The soft warm space the model of the office stands in. */
export function Backdrop() {
  const get = useThree((state) => state.get);
  useLayoutEffect(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 8;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas is unavailable');
    const gradient = ctx.createLinearGradient(0, 0, 0, 256);
    gradient.addColorStop(0, '#e7d5bf');
    gradient.addColorStop(0.65, '#cdb399');
    gradient.addColorStop(1, '#a98d74');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 8, 256);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    const { scene } = get();
    scene.background = texture;
    return () => texture.dispose();
  }, [get]);
  return null;
}
