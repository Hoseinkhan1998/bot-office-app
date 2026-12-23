// Pure camera maths. The camera orbits a point on the floor plan. In the default
// view it sits level with a shifted lens, which reproduces the reference picture
// exactly; the shift eases away as the view moves, so nothing ever jumps.
import layout from '../../assets/layout.json';

export const REF = layout.camera;

/** Where the default camera looks: the ray through the middle of the picture, 9 m in. */
const SHIFT = (REF.height / 2 - REF.horizonY) / REF.focal;
const DEPTH = 9;
export const TARGET_HEIGHT = REF.eyeHeight - DEPTH * SHIFT;
const DISTANCE = Math.hypot(DEPTH, DEPTH * SHIFT);
export const DEFAULT_ELEVATION = Math.atan(SHIFT);

export interface View {
  /** Orbit around the target, radians; unbounded, so the room turns without a stop. */
  azimuth: number;
  /** Angle of the camera above the target, radians. */
  elevation: number;
  /** Below 1 the camera backs away; above 1 the lens narrows. */
  zoom: number;
  /** The point looked at, on the floor plan. */
  x: number;
  z: number;
}

export const DEFAULT_VIEW: View = { azimuth: 0, elevation: DEFAULT_ELEVATION, zoom: 1, x: 0, z: -DEPTH };

export const LIMITS = {
  elevationMin: (4 * Math.PI) / 180,
  elevationMax: (88 * Math.PI) / 180,
  zoomMin: 0.32,
  zoomMax: 7,
  xMin: -5,
  xMax: 5,
  zMin: -16,
  zMax: -2.5,
  /** Narrower or wider windows than this are cropped instead of showing more. */
  aspectMin: 1.35,
  aspectMax: 1.8,
} as const;

export const TOP_VIEW: View = { azimuth: 0, elevation: LIMITS.elevationMax, zoom: 0.34, x: -0.2, z: -9.3 };

/** The building's outer box; below `SAFE_HEIGHT` the camera stays outside it. */
const HOUSE = { x0: -7.4, x1: 6.95, z0: -18.1, z1: -0.75 };
const SAFE_HEIGHT = 3.8;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const smooth = (value: number) => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};
export const wrapAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

export function clampView(view: View): View {
  return {
    azimuth: view.azimuth,
    elevation: clamp(view.elevation, LIMITS.elevationMin, LIMITS.elevationMax),
    zoom: clamp(view.zoom, LIMITS.zoomMin, LIMITS.zoomMax),
    x: clamp(view.x, LIMITS.xMin, LIMITS.xMax),
    z: clamp(view.z, LIMITS.zMin, LIMITS.zMax),
  };
}

/** Size of the visible window in reference pixels for a viewport. */
export function visibleSize(viewportWidth: number, viewportHeight: number, zoom: number) {
  const aspect = viewportWidth / Math.max(1, viewportHeight);
  const refAspect = REF.width / REF.height;
  let width: number;
  let height: number;
  if (aspect >= refAspect) {
    // Wider than the picture: keep its height until the limit, then crop top and bottom.
    height = REF.height * Math.min(1, LIMITS.aspectMax / aspect);
    width = height * aspect;
  } else {
    width = REF.width * Math.min(1, aspect / LIMITS.aspectMin);
    height = width / aspect;
  }
  return { width: width / zoom, height: height / zoom };
}

/** Distance along the ground from a point to where its ray leaves the building. */
function exitDistance(x: number, z: number, dx: number, dz: number): number {
  const along = (from: number, step: number, low: number, high: number) =>
    step > 1e-9 ? (high - from) / step : step < -1e-9 ? (low - from) / step : Infinity;
  return Math.max(0, Math.min(along(x, dx, HOUSE.x0, HOUSE.x1), along(z, dz, HOUSE.z0, HOUSE.z1)));
}

export interface Frustum {
  position: [number, number, number];
  /** Camera rotation, applied yaw first then pitch. */
  yaw: number;
  pitch: number;
  /** Off-axis window at distance `near`. */
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function frustum(view: View, viewportWidth: number, viewportHeight: number, near: number): Frustum {
  const { elevation, azimuth } = view;
  const level = Math.cos(elevation);
  const dx = Math.sin(azimuth);
  const dz = Math.cos(azimuth);

  let distance = DISTANCE / Math.min(1, view.zoom);
  // Low down, the camera would be inside the room among the furniture: back out of it.
  const height = TARGET_HEIGHT + distance * Math.sin(elevation);
  const low = clamp(SAFE_HEIGHT - height, 0, 1);
  const outside = (exitDistance(view.x, view.z, dx, dz) + 0.25) / level;
  distance += Math.max(0, outside - distance) * low;

  const away = Math.hypot((elevation - DEFAULT_ELEVATION) / 0.5, wrapAngle(azimuth) / 1.2);
  const shift = SHIFT * (1 - smooth(away));

  const size = visibleSize(viewportWidth, viewportHeight, Math.max(1, view.zoom));
  const k = near / REF.focal;
  // The target sits in the middle of the picture; the lens axis is `shift` above it.
  const axisRow = REF.height / 2 - shift * REF.focal;
  const top = (axisRow - (REF.height / 2 - size.height / 2)) * k;
  const left = (-size.width / 2) * k;
  return {
    position: [view.x + dx * level * distance, TARGET_HEIGHT + Math.sin(elevation) * distance, view.z + dz * level * distance],
    yaw: azimuth,
    pitch: -(elevation - Math.atan(shift)),
    left,
    right: left + size.width * k,
    top,
    bottom: top - size.height * k,
  };
}

/** Camera axes in world space. */
export function axes(yaw: number, pitch: number) {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  return {
    right: [cy, 0, -sy] as const,
    up: [sy * sp, cp, cy * sp] as const,
    back: [sy * cp, -sp, cy * cp] as const,
  };
}

/**
 * The world point under a screen position (0..1 from left and top), on the plane
 * that passes through the target and faces the camera.
 */
export function pointUnder(view: View, width: number, height: number, sx: number, sy: number): [number, number, number] {
  const f = frustum(view, width, height, 1);
  const { right, up, back } = axes(f.yaw, f.pitch);
  const x = f.left + (f.right - f.left) * sx;
  const y = f.top + (f.bottom - f.top) * sy;
  const ray = [0, 1, 2].map((i) => right[i]! * x + up[i]! * y - back[i]!);
  const target = [view.x, TARGET_HEIGHT, view.z];
  const toTarget = target.map((value, i) => value - f.position[i]!);
  const t =
    toTarget.reduce((sum, value, i) => sum + value * back[i]!, 0) / ray.reduce((sum, value, i) => sum + value * back[i]!, 0);
  return [0, 1, 2].map((i) => f.position[i]! + ray[i]! * t) as [number, number, number];
}

/** World position of the point seen at reference pixel (u, v) at `depth` metres in the default view. */
export function unproject(u: number, v: number, depth: number): [number, number, number] {
  const k = depth / REF.focal;
  return [(u - REF.centerX) * k, REF.eyeHeight - (v - REF.horizonY) * k, -depth];
}
