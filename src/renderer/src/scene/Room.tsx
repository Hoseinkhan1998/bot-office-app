import { useGLTF, useTexture } from '@react-three/drei';
import { useMemo } from 'react';
import {
  DoubleSide,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SRGBColorSpace,
  type Material,
  type Mesh,
  type Texture,
} from 'three';
import { cityTexture, ganttTexture, pictureTexture, rugTexture, screenTexture, signTexture, woodTexture, type ScreenKind } from '../textures';

const OFFICE = './models/office.glb';
const FLOOR_AO = './models/floor_ao.png';
const RUG_AO = './models/rug_ao.png';

const unlit = (map: Texture, level = 1) => {
  const material = new MeshBasicMaterial({ map, side: DoubleSide });
  material.color.setScalar(level);
  return material;
};

const lit = (map: Texture, roughness: number) =>
  new MeshStandardMaterial({ map, roughness, side: DoubleSide });

function replacement(name: string, floorAo: Texture, rugAo: Texture): Material | null {
  if (name.startsWith('screen_')) return unlit(screenTexture(name.slice(7) as ScreenKind), 1.15);
  switch (name) {
    case 'floorWood': {
      const map = woodTexture();
      // The floor mesh is 22 m x 21 m and one wood tile is 2.4 m.
      map.repeat.set(22 / 2.4, 21 / 2.4);
      return new MeshStandardMaterial({ map, aoMap: floorAo, aoMapIntensity: 1, roughness: 0.34, envMapIntensity: 0.7 });
    }
    case 'rug':
      return new MeshStandardMaterial({ map: rugTexture(), aoMap: rugAo, roughness: 1, envMapIntensity: 0.6 });
    case 'city':
      return unlit(cityTexture(), 1.35);
    case 'sign_pm':
      return lit(signTexture('Product Manager'), 0.5);
    case 'sign_ceo':
      return lit(signTexture('CEO'), 0.5);
    case 'gantt':
      return lit(ganttTexture(), 0.4);
    case 'picture':
      return lit(pictureTexture(), 0.7);
    case 'glass':
      return new MeshStandardMaterial({
        color: '#dcf1f8',
        transparent: true,
        opacity: 0.09,
        roughness: 0.03,
        metalness: 0.6,
        envMapIntensity: 2.2,
        depthWrite: false,
      });
    default:
      return null;
  }
}

/** Surfaces that light passes through or that only stand for the outdoors. */
const NO_SHADOW = new Set(['city', 'glass', 'jarGlass', 'bulb', 'shade']);

export function Room() {
  const { scene } = useGLTF(OFFICE, false, false);
  const [floorAo, rugAo] = useTexture([FLOOR_AO, RUG_AO]) as [Texture, Texture];

  const room = useMemo(() => {
    for (const texture of [floorAo, rugAo]) {
      texture.flipY = false;
      texture.colorSpace = '';
      texture.needsUpdate = true;
    }
    const copy = scene.clone(true);
    const cache = new Map<string, Material>();
    copy.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      const source = mesh.material as MeshStandardMaterial;
      let material = cache.get(source.name);
      if (!material) {
        const made = replacement(source.name, floorAo, rugAo);
        material = made ?? source;
        material.name = source.name;
        if (!made) {
          source.side = DoubleSide;
          source.envMapIntensity = 0.85;
          if (source.map) source.map.colorSpace = SRGBColorSpace;
        }
        cache.set(source.name, material);
      }
      mesh.material = material;
      const solid = !NO_SHADOW.has(source.name) && !source.name.startsWith('screen_');
      mesh.castShadow = solid && source.name !== 'floorWood';
      mesh.receiveShadow = solid;
    });
    return copy;
  }, [scene, floorAo, rugAo]);

  return <primitive object={room} />;
}

useGLTF.preload(OFFICE, false, false);
