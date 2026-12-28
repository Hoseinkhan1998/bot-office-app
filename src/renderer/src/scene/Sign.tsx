// The sign with the project's name: walnut and brass, hung in the room and lit with it. It only reads which project is in front.
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { CanvasTexture, SRGBColorSpace, type MeshStandardMaterial } from 'three';
import { unproject } from '../../../shared/camera';
import { write } from '../../../shared/office/sign';
import { useOffice } from '../store';
import { number } from '../text';
import { dirOf } from '../ui/parts';
import { depth } from './city';
import { light } from './light';

const FONT = "'Vazirmatn Variable', 'Segoe UI', 'Segoe UI Emoji', sans-serif";
/** Pixels of the drawing for one metre of the sign. */
const DENSITY = 420;

/** From the steel beam before the kitchen: seen from the usual place it is free there of the menu, the clock, the plants and all titles. */
export const SIGN = { at: unproject(705, 130, 11.6), width: 2.15, height: 0.64, beam: 4.5 };
/** So much of its own colour the lamp above gives it at night. */
const LAMP = 0.32;
const WARM = '#ffd9a8';

function draw(canvas: HTMLCanvasElement, name: string, floor: string | null, right: boolean): void {
  const c = canvas.getContext('2d');
  if (!c) throw new Error('2D canvas is unavailable');
  const { width, height } = canvas;
  c.fillStyle = '#f6eedb';
  c.fillRect(0, 0, width, height);
  const pad = height * 0.1, badge = floor ? height * 0.5 : 0, room = width - pad * 2 - (badge ? badge + pad : 0);
  const measure = (text: string, size: number): number => { c.font = `700 ${size}px ${FONT}`; return c.measureText(text).width; };
  const { lines, size } = write(name, measure, room, { one: Math.round(height * 0.56), two: Math.round(height * 0.38), least: Math.round(height * 0.3) });
  c.font = `700 ${size}px ${FONT}`;
  c.fillStyle = '#20242a';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.direction = dirOf(name);
  const middle = pad + room / 2 + (badge && !right ? badge + pad : 0);
  lines.forEach((line, i) => c.fillText(line, middle, height / 2 + (i - (lines.length - 1) / 2) * height * 0.42 + size * 0.05, room));
  if (!floor) return;
  const x = right ? width - pad - badge / 2 : pad + badge / 2;
  c.beginPath();
  c.arc(x, height / 2, badge / 2, 0, Math.PI * 2);
  c.fillStyle = '#8a5530';
  c.fill();
  c.lineWidth = height * 0.03;
  c.strokeStyle = '#c8942a';
  c.stroke();
  c.fillStyle = '#fff6e2';
  c.direction = 'ltr';
  c.font = `700 ${badge * (floor.length > 2 ? 0.42 : 0.6)}px ${FONT}`;
  c.fillText(floor, x, height / 2 + badge * 0.04);
}

export function Sign() {
  const name = useOffice(({ state }) => state.projects.find((one) => one.id === state.home)?.name ?? null);
  const floor = useOffice(({ state }) => (state.projects.length > 1 ? state.projects.findIndex((one) => one.id === state.home) + 1 : 0));
  const right = useOffice(({ state }) => state.settings.language === 'fa');
  const { at, width, height, beam } = SIGN;
  const front = useRef<MeshStandardMaterial>(null);
  useFrame(() => { if (front.current) front.current.emissiveIntensity = Math.min(1, light.lampLight.value.r / 1.4) * LAMP; });
  useEffect(() => { depth.value = Math.min(0.14, 0.028 * Math.max(0, floor - 1)); }, [floor]);
  const rod = beam - at[1] - height / 2;
  const face = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round((width - 0.1) * DENSITY);
    canvas.height = Math.round((height - 0.1) * DENSITY);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 8;
    return { canvas, texture };
  }, [width, height]);
  useEffect(() => () => face.texture.dispose(), [face]);
  useEffect(() => {
    if (name === null) return;
    const label = floor ? number(floor) : null;
    const paint = (): void => { draw(face.canvas, name, label, right); face.texture.needsUpdate = true; };
    let here = true;
    // a letter drawn before its font is there would stay in another one
    void document.fonts.load(`700 40px ${FONT}`, `${name}${label ?? ''}`).then(() => { if (here) paint(); }, () => { if (here) paint(); });
    return () => { here = false; };
  }, [face, name, floor, right]);
  if (name === null) return null;
  return (
    <group position={at} name="sign">
      <mesh castShadow receiveShadow><boxGeometry args={[width, height, 0.06]} /><meshStandardMaterial color="#5b3720" roughness={0.45} /></mesh>
      <mesh position={[0, 0, 0.026]}><boxGeometry args={[width - 0.055, height - 0.055, 0.016]} /><meshStandardMaterial color="#e0a92e" roughness={0.24} metalness={0.85} /></mesh>
      <mesh position={[0, 0, 0.036]}><planeGeometry args={[width - 0.1, height - 0.1]} /><meshStandardMaterial ref={front} map={face.texture} emissiveMap={face.texture} emissive={WARM} roughness={0.5} /></mesh>
      {[-1, 1].map((side) => <mesh key={side} castShadow position={[side * (width / 2 - 0.2), height / 2 + rod / 2, 0]}><cylinderGeometry args={[0.014, 0.014, rod, 8]} /><meshStandardMaterial color="#e0a92e" roughness={0.24} metalness={0.85} /></mesh>)}
    </group>
  );
}
