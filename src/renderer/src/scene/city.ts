import { MeshBasicMaterial, Vector3, Vector4 } from 'three';
import { cityTexture } from '../textures';

/**
 * A window pane that shows the city as if it lay far behind the glass: the view
 * ray is carried on to a plane outside. So the city exists only through windows,
 * never as a card standing in the open.
 */
export function cityMaterial(plane: number[], uvRect: number[]): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ map: cityTexture() });
  material.color.setScalar(1.08);
  const uniforms = {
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
        '#include <common>\nvarying vec3 vPane;\nuniform vec3 cityOrigin;\nuniform vec3 cityU;\nuniform vec3 cityV;\nuniform vec4 cityRect;',
      )
      .replace(
        '#include <map_fragment>',
        `vec3 ray = vPane - cameraPosition;
        vec3 away = cross(cityU, cityV);
        vec3 hit = cameraPosition + ray * (dot(cityOrigin - cameraPosition, away) / dot(ray, away)) - cityOrigin;
        vec2 at = clamp(vec2(dot(hit, cityU) / dot(cityU, cityU), dot(hit, cityV) / dot(cityV, cityV)), 0.0, 1.0);
        vec2 spot = mix(cityRect.xy, cityRect.zw, at);
        diffuseColor *= texture2D(map, vec2(spot.x, 1.0 - spot.y));`,
      );
  };
  material.customProgramCacheKey = () => 'city-window';
  return material;
}
