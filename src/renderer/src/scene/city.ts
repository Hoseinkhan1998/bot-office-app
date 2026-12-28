import { MeshBasicMaterial, Vector3, Vector4, type Texture } from 'three';
import { cityTexture } from '../textures';

let night: Texture | null = null;
/** How much day there is outside; Daylight writes it. */
export const outside = { value: 1 };
/** How much lower the city lies than from the first floor, as a share of its picture; the sign of the floor writes it. */
export const depth = { value: 0 };

/**
 * A window pane that shows the city as if it lay far behind the glass: the view
 * ray is carried on to a plane outside. So the city exists only through windows,
 * never as a card standing in the open.
 */
export function cityMaterial(plane: number[], uvRect: number[]): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ map: cityTexture(false) });
  material.color.setScalar(1.08);
  const uniforms = {
    cityNight: { value: night ??= cityTexture(true) },
    outside,
    depth,
    cityOrigin: { value: new Vector3().fromArray(plane, 0) },
    cityU: { value: new Vector3().fromArray(plane, 3) },
    cityV: { value: new Vector3().fromArray(plane, 6) },
    cityRect: { value: new Vector4().fromArray(uvRect) },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPane;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvPane = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vPane;\nuniform sampler2D cityNight;\nuniform float outside;\nuniform float depth;\nuniform vec3 cityOrigin;\nuniform vec3 cityU;\nuniform vec3 cityV;\nuniform vec4 cityRect;',
      )
      .replace(
        '#include <map_fragment>',
        `vec3 ray = vPane - cameraPosition;
        vec3 away = cross(cityU, cityV);
        vec3 hit = cameraPosition + ray * (dot(cityOrigin - cameraPosition, away) / dot(ray, away)) - cityOrigin;
        vec2 at = clamp(vec2(dot(hit, cityU) / dot(cityU, cityU), dot(hit, cityV) / dot(cityV, cityV) + depth), 0.0, 1.0);
        vec2 spot = mix(cityRect.xy, cityRect.zw, at);
        vec2 there = vec2(spot.x, 1.0 - spot.y);
        // the evening: the day turns to gold, the sky burns low over the roofs, and the windows of the night come through
        float evening = 1.0 - outside;
        float gold = evening * outside * 4.0;
        vec3 scenery = texture2D(map, there).rgb;
        scenery *= mix(vec3(1.0), vec3(1.0, 0.66, 0.46), gold) * (1.0 - 0.45 * evening);
        float low = exp(-pow((spot.y - 0.6) * 4.5, 2.0));
        scenery += vec3(0.62, 0.2, 0.05) * gold * low * dot(scenery, vec3(0.4));
        diffuseColor.rgb *= mix(scenery, texture2D(cityNight, there).rgb, smoothstep(0.3, 1.0, evening));`,
      );
  };
  material.customProgramCacheKey = () => 'city-window';
  return material;
}
