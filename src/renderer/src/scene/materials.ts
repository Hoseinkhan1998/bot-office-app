// Turns the plain materials of office.glb into the ones the app draws with.
import {
  Color,
  DoubleSide,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  type Material,
  type Texture,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import layout from '../../../../assets/layout.json';
import { surface, type SurfaceKind } from '../surfaces';
import {
  ganttTexture,
  leafTexture,
  logoTexture,
  pictureTexture,
  posterTexture,
  rugTexture,
  screenTexture,
  signTexture,
  woodTexture,
  type LogoKind,
  type ScreenKind,
} from '../textures';
import { dims, light, MIXED_LIGHT } from './light';
import { reflectionUniforms } from './reflection';

/** The same place by day and by the light of the lamps alone. */
export type Baked = [day: Texture, lamps: Texture];

const RANGE = layout.light.lightmapRange;
/** The colour of lamp light on leaves and small things, which keep only its brightness; bake.py prints it. */
const LAMP_ON_LEAVES = '1.33, 0.95, 0.55';

const SURFACES: Record<string, { kind: SurfaceKind; sheen?: number; bump?: number }> = {
  sofaTeal: { kind: 'weave', sheen: 0.55 },
  chairTeal: { kind: 'weave', sheen: 0.5 },
  mustard: { kind: 'weave', sheen: 0.6 },
  creamFabric: { kind: 'weave', sheen: 0.45 },
  greenFabric: { kind: 'weave', sheen: 0.4 },
  leafFabric: { kind: 'weave', sheen: 0.4 },
  oak: { kind: 'wood' },
  oakDark: { kind: 'wood' },
  walnut: { kind: 'wood' },
  teal: { kind: 'paint' },
  tealCabinet: { kind: 'paint' },
  plaster: { kind: 'plaster' },
  plasterWarm: { kind: 'plaster' },
  terracotta: { kind: 'clay' },
};

const LEAVES = new Set(['leafDark', 'leafMid', 'leafLight']);

/**
 * Static surfaces take their diffuse light from the lightmap only; real-time
 * lights are there for robots and chairs and must not be counted twice.
 */
function useBakedLight(material: MeshStandardMaterial, [lightMap, lampMap]: Baked, reflective: boolean) {
  material.lightMap = lightMap;
  material.lightMapIntensity = Math.PI * RANGE;
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, light, { lampMap: { value: lampMap } });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_pars_begin>', `#include <lights_pars_begin>\nuniform sampler2D lampMap;\n${MIXED_LIGHT}`)
      // the live lights are only for what moves, so they are not even worked out here
      .replace('#include <lights_fragment_begin>', '#undef RE_Direct\n#include <lights_fragment_begin>')
      .replace(
        '#include <lights_fragment_maps>',
        `#include <lights_fragment_maps>
        #ifdef USE_LIGHTMAP
          vec3 lampTexel = lampLight.r > 0.0 ? textureLod(lampMap, vLightMapUv, 0.0).rgb : vec3(0.0);
          vec3 lamps = lampTexel * lampTexel * lightMapIntensity;
          // right under a lamp a sign still has to be read
          lamps /= 1.0 + max(0.0, dot(lamps, vec3(0.333)) - 1.8) * 0.45;
          vec3 baked = mixedLight(lightMapTexel.rgb * lightMapTexel.rgb * lightMapIntensity, lamps);
          // lean the light toward its source so surface detail still has relief
          vec3 sunView = normalize((viewMatrix * vec4(leaning, 0.0)).xyz);
          irradiance = baked * clamp(1.0 + dot(geometryNormal - nonPerturbedNormal, sunView) * 1.4, 0.55, 1.45);
          iblIrradiance = vec3(0.0);
          #if defined(USE_ENVMAP) && defined(RE_IndirectSpecular)
            radiance *= clamp(dot(baked, vec3(0.333)) * 0.45, 0.0, 1.0);
          #endif
        #endif`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        reflectedLight.directDiffuse = vec3(0.0);
        reflectedLight.directSpecular = vec3(0.0);
        #ifdef USE_SHEEN
          sheenSpecularDirect = vec3(0.0);
        #endif`,
      );
    if (reflective) {
      Object.assign(shader.uniforms, reflectionUniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 reflectionMatrix;\nvarying vec4 vReflection;')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvReflection = reflectionMatrix * modelMatrix * vec4(transformed, 1.0);',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D reflectionMap;\nvarying vec4 vReflection;')
        .replace(
          '#include <opaque_fragment>',
          `{
            vec2 at = vReflection.xy / vReflection.w + (normal.xy - nonPerturbedNormal.xy) * 0.02;
            // satin varnish: a soft mirror image that strengthens at grazing angles
            vec3 mirrored = textureLod(reflectionMap, at, 3.2).rgb * 0.45 + textureLod(reflectionMap, at, 4.6).rgb * 0.55;
            float fresnel = 0.045 + 0.95 * pow(1.0 - saturate(dot(nonPerturbedNormal, geometryViewDir)), 4.0);
            outgoingLight += min(mirrored, vec3(3.0)) * fresnel * 0.75;
          }
          #include <opaque_fragment>`,
        );
    }
  };
  material.customProgramCacheKey = () => (reflective ? 'baked-reflective' : 'baked');
}

/** Light stored per vertex (leaves, keycaps, the blanket). */
function vertexLit(source: MeshStandardMaterial, name: string): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ color: source.color.clone(), vertexColors: true, side: DoubleSide });
  const leaf = LEAVES.has(name);
  if (leaf) material.map = leafTexture();
  if (name === 'mustardKnit') {
    const map = surface('knit').color.clone();
    // one texture column per rib of the mesh, one row per stitch along its 2 m
    map.repeat.set(8 / 9, 3.05);
    material.map = map;
  }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, light);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${MIXED_LIGHT}`)
      .replace(
        '#include <color_fragment>',
        // light that passes through a leaf keeps its shaded side from turning black
        `diffuseColor.rgb *= mixedLight(vColor.rgb * vColor.rgb * ${RANGE.toFixed(1)}${leaf ? ' + 0.14' : ''}, vColor.a * vColor.a * ${RANGE.toFixed(1)} * vec3(${LAMP_ON_LEAVES})${leaf ? ' + 0.02' : ''});`,
      );
  };
  material.customProgramCacheKey = () => (leaf ? 'vertex-leaf' : 'vertex');
  return material;
}

/** A lit material with this surface's texture detail; used for static and movable things. */
function surfaced(source: MeshStandardMaterial, name: string): MeshStandardMaterial {
  const spec = SURFACES[name];
  if (!spec) {
    const plain = source.clone();
    plain.side = DoubleSide;
    return plain;
  }
  const detail = surface(spec.kind);
  const parameters = {
    color: source.color.clone(),
    map: detail.color,
    normalMap: detail.normal,
    roughnessMap: detail.roughness,
    roughness: 1,
    metalness: source.metalness,
    side: DoubleSide,
  };
  if (!spec.sheen) return new MeshStandardMaterial(parameters);
  return new MeshPhysicalMaterial({
    ...parameters,
    sheen: spec.sheen,
    sheenRoughness: 0.55,
    sheenColor: source.color.clone().lerp(new Color('#ffffff'), 0.4),
  });
}

const unlit = (map: Texture, level: number) => {
  const material = new MeshBasicMaterial({ map, side: DoubleSide });
  material.color.setScalar(level);
  return material;
};

/** `group` names the lightmap a mesh was baked into; movable things have none. */
export function officeMaterial(
  source: MeshStandardMaterial,
  group: string | undefined,
  lightMaps: Record<string, Baked>,
): Material {
  const name = source.name;
  if (name.startsWith('screen_')) return dims(unlit(screenTexture(name.slice(7) as ScreenKind), 1.1), 0.74);
  if (name === 'glass') {
    return new MeshStandardMaterial({
      color: '#dcf1f8',
      transparent: true,
      opacity: 0.08,
      roughness: 0.04,
      metalness: 0.6,
      envMapIntensity: 1.6,
      depthWrite: false,
    });
  }
  if (name === 'lightBlocker') return new MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: DoubleSide });
  if (group === 'vertex') return vertexLit(source, name);

  let material: MeshStandardMaterial;
  switch (name) {
    case 'floorWood': {
      const map = woodTexture();
      // The floor mesh is 22 m x 21 m and one tile of planks is 2.4 m.
      map.repeat.set(22 / 2.4, 21 / 2.4);
      material = new MeshStandardMaterial({ color: '#ffffff', map, roughness: 0.34, envMapIntensity: 0 });
      break;
    }
    case 'rug': {
      const detail = surface('pile');
      const normalMap = detail.normal.clone();
      normalMap.repeat.set(12, 11);
      const color = rugTexture();
      material = new MeshStandardMaterial({ map: color, normalMap, roughness: 1, envMapIntensity: 0.2 });
      break;
    }
    case 'sign_pm':
    case 'sign_ceo':
      material = new MeshStandardMaterial({ map: signTexture(name === 'sign_pm' ? 'Project Manager' : 'CEO'), roughness: 0.5 });
      break;
    case 'gantt':
      material = new MeshStandardMaterial({ map: ganttTexture(), roughness: 0.4 });
      break;
    case 'poster':
      material = new MeshStandardMaterial({ map: posterTexture(), roughness: 0.7 });
      break;
    case 'picture':
      material = new MeshStandardMaterial({ map: pictureTexture(), roughness: 0.7 });
      break;
    case 'logo_robot':
    case 'logo_leaf':
    case 'logo_smile':
      return dims(new MeshBasicMaterial({
        map: logoTexture(name.slice(5) as LogoKind),
        color: '#cfc8bc',
        alphaTest: 0.5,
        side: DoubleSide,
      }), 0.4);
    default:
      material = surfaced(source, name);
  }
  material.side = DoubleSide;
  const lightMap = group ? lightMaps[group] : undefined;
  if (lightMap) useBakedLight(material, lightMap, name === 'floorWood');
  return material;
}
