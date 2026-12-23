import { useGLTF, useTexture } from '@react-three/drei';
import { useMemo } from 'react';
import { CanvasTexture, Mesh, MeshBasicMaterial, NoColorSpace, PlaneGeometry, type Material, type MeshStandardMaterial, type Object3D, type Texture } from 'three';
import { cityMaterial } from './city';
import { mergeStill } from './merge';
import { officeMaterial } from './materials';

const OFFICE = './models/office.glb';
const GROUPS = ['floor', 'rug', 'arch', 'props'] as const;
const LIGHT_MAPS = GROUPS.map((group) => `./models/light_${group}.webp`);

/** Surfaces that light passes through, or that only stand for the outdoors. */
const NO_SHADOW = new Set(['city', 'glass', 'jarGlass', 'bulb', 'shade', 'floorWood', 'rug']);

let blob: CanvasTexture | null = null;

/** Soft dark patch that grounds a movable chair, since its shadow is not baked. */
function contactShadow(): CanvasTexture {
  if (blob) return blob;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas is unavailable');
  const gradient = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  gradient.addColorStop(0, 'rgba(30,14,4,0.55)');
  gradient.addColorStop(0.6, 'rgba(30,14,4,0.28)');
  gradient.addColorStop(1, 'rgba(30,14,4,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  blob = new CanvasTexture(canvas);
  return blob;
}

const movable = (object: Object3D): boolean =>
  object.name.startsWith('chair_') || (object.parent !== null && movable(object.parent));

export function Room() {
  const { scene } = useGLTF(OFFICE, false, false);
  const loaded = useTexture(LIGHT_MAPS) as Texture[];

  const { room, chairs } = useMemo(() => {
    const lightMaps: Record<string, Texture> = {};
    GROUPS.forEach((group, i) => {
      const texture = loaded[i]!;
      texture.flipY = false;
      texture.colorSpace = NoColorSpace;
      texture.channel = 1;
      texture.anisotropy = 4;
      texture.needsUpdate = true;
      lightMaps[group] = texture;
    });

    const copy = scene.clone(true);
    const cache = new Map<string, Material>();
    copy.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      const source = mesh.material as MeshStandardMaterial;
      const group = mesh.userData['lm'] as string | undefined;
      const plane = mesh.userData['plane'] as number[] | undefined;
      // The clock's hands move, so they are drawn flat instead of from the bake.
      const hand = mesh.parent?.name.startsWith('hand_') === true;
      const key = plane ? mesh.uuid : `${source.name}:${hand ? 'hand' : (group ?? '')}`;
      let material = cache.get(key);
      if (!material) {
        material = plane
          ? cityMaterial(plane, mesh.userData['uvRect'] as number[])
          : hand
            ? new MeshBasicMaterial({ color: source.name === 'red' ? '#b8321f' : '#1c1a19' })
            : officeMaterial(source, group, lightMaps);
        material.name = source.name;
        cache.set(key, material);
      }
      mesh.material = material;
      mesh.userData['surface'] = source.name;
      mesh.castShadow = !hand && !NO_SHADOW.has(source.name) && !source.name.startsWith('screen_') && !source.name.startsWith('logo_');
      // Baked surfaces already hold their shadows.
      mesh.receiveShadow = movable(mesh);
    });
    mergeStill(copy);
    return { room: copy, chairs: copy.children.filter((child) => child.name.startsWith('chair_')) };
  }, [scene, loaded]);

  useMemo(() => {
    // Attach the contact shadow to the chair so that it follows when the chair moves.
    for (const chair of chairs) {
      if (chair.getObjectByName('contact')) continue;
      const shadow = new Mesh(
        new PlaneGeometry(1, 1),
        new MeshBasicMaterial({ map: contactShadow(), transparent: true, depthWrite: false }),
      );
      shadow.name = 'contact';
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.004;
      chair.add(shadow);
    }
  }, [chairs]);

  return <primitive object={room} />;
}

useGLTF.preload(OFFICE, false, false);
