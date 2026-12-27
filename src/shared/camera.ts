// Pure camera maths. The camera stays inside the room, on a small arc around the
// middle of it, and always looks in from the open side. Zoom and pan move only the
// lens: the camera itself never goes near an object, and the point under the
// pointer stays there exactly, whatever its depth.
import layout from '../../assets/layout.json';

export const REF = layout.camera;

/** Where the default camera looks: the ray through the middle of the picture, 9 m in. */
const SHIFT = (REF.height / 2 - REF.horizonY) / REF.focal;
const DEPTH = 9;
export const TARGET: readonly [number, number, number] = [0, REF.eyeHeight - DEPTH * SHIFT, -DEPTH];
const DISTANCE = Math.hypot(DEPTH, DEPTH * SHIFT);
export const DEFAULT_ELEVATION = Math.atan(SHIFT);

export interface View {
  /** Turn around the room, radians. */
  azimuth: number;
  /** Angle of the camera above the middle of the room, radians. */
  elevation: number;
  /** 1 is the framing of the reference picture (the drawing the office was built from, 1536x1024); larger narrows the lens. */
  zoom: number;
  /** How far the lens has moved right and down from the middle, in reference pixels. */
  u: number;
  v: number;
}

export const DEFAULT_VIEW: View = { azimuth: 0, elevation: DEFAULT_ELEVATION, zoom: 1, u: 0, v: 0 };

const RAD = Math.PI / 180;

export const LIMITS = {
  azimuth: 38 * RAD,
  elevationMin: 11 * RAD,
  elevationMax: 31 * RAD,
  zoomMin: 1,
  zoomMax: 8,
  /** How far beyond the reference framing the lens may move, in reference pixels. */
  panU: 80,
  panV: 50,
  /** A window higher than the picture shows more of the room above it, up to the beams, and the rest below: only floor. */
  above: 185,
  /** Narrower or wider windows than this are cropped instead of showing more. */
  aspectMin: 0.5,
  aspectMax: 1.8,
} as const;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const smooth = (value: number) => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};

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

/** How much lower than the picture's middle a high, narrow window looks, in reference pixels, so that nothing above the room is seen. */
export function drop(viewportWidth: number, viewportHeight: number): number {
  return Math.max(0, (visibleSize(viewportWidth, viewportHeight, 1).height - REF.height) / 2 - LIMITS.above);
}

/** How far the lens may move either way at a zoom: more the further in. */
export function panLimit(viewportWidth: number, viewportHeight: number, zoom: number) {
  const full = visibleSize(viewportWidth, viewportHeight, 1);
  return {
    u: (full.width * (1 - 1 / zoom)) / 2 + LIMITS.panU,
    v: (full.height * (1 - 1 / zoom)) / 2 + LIMITS.panV,
  };
}

export function clampView(view: View, viewportWidth: number, viewportHeight: number): View {
  const zoom = clamp(view.zoom, LIMITS.zoomMin, LIMITS.zoomMax);
  const pan = panLimit(viewportWidth, viewportHeight, zoom);
  return {
    azimuth: clamp(view.azimuth, -LIMITS.azimuth, LIMITS.azimuth),
    elevation: clamp(view.elevation, LIMITS.elevationMin, LIMITS.elevationMax),
    zoom,
    u: clamp(view.u, -pan.u, pan.u),
    v: clamp(view.v, -pan.v, pan.v),
  };
}

/**
 * Adds to a value with a slight resistance near the end it is heading for. Moving
 * away from an end is never resisted, so dragging back answers at once.
 */
export function softAdd(value: number, delta: number, min: number, max: number, zone: number): number {
  const room = delta > 0 ? max - value : value - min;
  const give = zone > 0 ? clamp(room / zone, 0.3, 1) : 1;
  return clamp(value + delta * give, min, max);
}

/** The camera for a view, before the lens is moved: position, rotation and lens shift. */
export function pose(view: View) {
  const { azimuth, elevation } = view;
  const level = Math.cos(elevation);
  // The shifted lens of the reference picture eases into an ordinary one as the view leaves it.
  const away = Math.hypot((elevation - DEFAULT_ELEVATION) / 0.5, azimuth / 1.2);
  const shift = SHIFT * (1 - smooth(away));
  const position: [number, number, number] = [
    TARGET[0] + Math.sin(azimuth) * level * DISTANCE,
    TARGET[1] + Math.sin(elevation) * DISTANCE,
    TARGET[2] + Math.cos(azimuth) * level * DISTANCE,
  ];
  // Camera rotation, applied yaw first then pitch.
  return { position, yaw: azimuth, pitch: -(elevation - Math.atan(shift)), shift };
}

export interface Frustum {
  position: [number, number, number];
  yaw: number;
  pitch: number;
  /** Off-axis window at distance `near`. */
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export function frustum(view: View, viewportWidth: number, viewportHeight: number, near: number): Frustum {
  const { position, yaw, pitch, shift } = pose(view);
  const size = visibleSize(viewportWidth, viewportHeight, view.zoom);
  const k = near / REF.focal;
  // The middle of the picture is `shift` below the lens axis.
  const left = (view.u - size.width / 2) * k;
  const top = -(view.v + drop(viewportWidth, viewportHeight) + shift * REF.focal - size.height / 2) * k;
  return { position, yaw, pitch, left, right: left + size.width * k, top, bottom: top - size.height * k };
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

/** Where a world point appears, in the same units as a view's `u` and `v`. */
export function project(view: View, point: readonly [number, number, number]) {
  const { position, yaw, pitch, shift } = pose(view);
  const { right, up, back } = axes(yaw, pitch);
  const along = (axis: readonly number[]) => point.reduce((sum, value, i) => sum + (value - position[i]!) * axis[i]!, 0);
  const depth = -along(back);
  return { u: (along(right) / depth) * REF.focal, v: (-along(up) / depth - shift) * REF.focal };
}

/** Where a world point lands on screen, as 0..1 from the left and from the top. */
export function screenOf(view: View, width: number, height: number, point: readonly [number, number, number]) {
  const at = project(view, point);
  const size = visibleSize(width, height, view.zoom);
  return { x: (at.u - view.u) / size.width + 0.5, y: (at.v - view.v - drop(width, height)) / size.height + 0.5 };
}

/** Moves the picture by a pointer movement in CSS pixels: what was grabbed stays under the pointer. */
export function pan(view: View, width: number, height: number, dx: number, dy: number): View {
  const perPixel = visibleSize(width, height, view.zoom).width / width;
  const limit = panLimit(width, height, view.zoom);
  const zone = 24 / view.zoom;
  return {
    ...view,
    u: softAdd(view.u, -dx * perPixel, -limit.u, limit.u, zone),
    v: softAdd(view.v, -dy * perPixel, -limit.v, limit.v, zone),
  };
}

/**
 * Turns and tilts by a pointer movement. Dragging right turns the room to the right,
 * as if the hand held it. With `pivot`, that point stays where it is on screen.
 */
export function orbit(
  view: View,
  width: number,
  height: number,
  dx: number,
  dy: number,
  pivot?: readonly [number, number, number],
): View {
  // Zoomed in, the same hand movement turns less, so that the picture does not race.
  const rate = 1 / Math.sqrt(view.zoom);
  const next = {
    ...view,
    azimuth: softAdd(view.azimuth, -dx * 0.0042 * rate, -LIMITS.azimuth, LIMITS.azimuth, 7 * RAD),
    elevation: softAdd(view.elevation, dy * 0.003 * rate, LIMITS.elevationMin, LIMITS.elevationMax, 4 * RAD),
  };
  if (pivot) {
    const before = project(view, pivot);
    const after = project(next, pivot);
    next.u = view.u + after.u - before.u;
    next.v = view.v + after.v - before.v;
  }
  return clampView(next, width, height);
}

/** Zooms about a screen position (0..1): what is under it stays there. `steps` is a log factor. */
export function zoomAt(view: View, width: number, height: number, sx: number, sy: number, steps: number): View {
  const level = softAdd(
    Math.log(view.zoom),
    steps,
    Math.log(LIMITS.zoomMin),
    Math.log(LIMITS.zoomMax),
    steps > 0 ? 0.25 : 0.1,
  );
  const zoom = Math.exp(level);
  const from = visibleSize(width, height, view.zoom);
  const to = visibleSize(width, height, zoom);
  return clampView(
    {
      ...view,
      zoom,
      u: view.u + (sx - 0.5) * (from.width - to.width),
      v: view.v + (sy - 0.5) * (from.height - to.height),
    },
    width,
    height,
  );
}

/**
 * The log zoom factor of one wheel event: a notch of a mouse wheel is one even step,
 * a touchpad is smooth, and a pinch (`ctrlKey`) has its much smaller numbers raised.
 */
export function wheelSteps(deltaY: number, deltaMode: number, pinch: boolean, viewportHeight: number): number {
  const pixels = deltaY * (deltaMode === 1 ? 33 : deltaMode === 2 ? viewportHeight : 1) * (pinch ? 8 : 1);
  return -clamp(pixels, -120, 120) * 0.0016;
}

/** One frame of easing. The window size is eased rather than the zoom, so a zoomed point stays put. */
export function ease(from: View, to: View, amount: number): View {
  const mix = (a: number, b: number) => (Math.abs(b - a) < 1e-4 ? b : a + (b - a) * amount);
  const size = mix(1 / from.zoom, 1 / to.zoom);
  return {
    azimuth: mix(from.azimuth, to.azimuth),
    elevation: mix(from.elevation, to.elevation),
    zoom: size === 1 / to.zoom ? to.zoom : 1 / size,
    u: mix(from.u, to.u),
    v: mix(from.v, to.v),
  };
}

/** World position of the point seen at reference pixel (u, v) at `depth` metres in the default view. */
export function unproject(u: number, v: number, depth: number): [number, number, number] {
  const k = depth / REF.focal;
  return [(u - REF.centerX) * k, REF.eyeHeight - (v - REF.horizonY) * k, -depth];
}
