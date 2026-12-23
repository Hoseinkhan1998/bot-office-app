// Pure camera maths. The default view reproduces the reference picture: the camera
// looks level (so verticals stay vertical) and uses a shifted lens to look down.
import layout from '../../assets/layout.json';

export const REF = layout.camera;

/** Orbit pivot: a point inside the room, straight ahead of the default camera. */
export const PIVOT_DEPTH = 9;

export interface View {
  /** Orbit around the pivot, radians. */
  azimuth: number;
  /** Change of camera height in metres. */
  lift: number;
  /** 1 shows the whole reference frame. */
  zoom: number;
  /** Centre of the visible window, in reference pixels. */
  centerU: number;
  centerV: number;
}

export const DEFAULT_VIEW: View = {
  azimuth: 0,
  lift: 0,
  zoom: 1,
  centerU: REF.width / 2,
  centerV: REF.height / 2,
};

export const LIMITS = {
  azimuth: 0.13,
  liftMin: -0.35,
  liftMax: 0.7,
  zoomMin: 1,
  zoomMax: 4,
  /** Narrower or wider windows than this are cropped instead of showing more set. */
  aspectMin: 1.35,
  aspectMax: 1.8,
} as const;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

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

/** Keeps the view inside the limits. Panning can never leave the default frame. */
export function clampView(view: View, viewportWidth: number, viewportHeight: number): View {
  const zoom = clamp(view.zoom, LIMITS.zoomMin, LIMITS.zoomMax);
  const full = visibleSize(viewportWidth, viewportHeight, 1);
  const size = visibleSize(viewportWidth, viewportHeight, zoom);
  const slackU = (full.width - size.width) / 2;
  const slackV = (full.height - size.height) / 2;
  return {
    azimuth: clamp(view.azimuth, -LIMITS.azimuth, LIMITS.azimuth),
    lift: clamp(view.lift, LIMITS.liftMin, LIMITS.liftMax),
    zoom,
    centerU: clamp(view.centerU, REF.width / 2 - slackU, REF.width / 2 + slackU),
    centerV: clamp(view.centerV, REF.height / 2 - slackV, REF.height / 2 + slackV),
  };
}

export interface Frustum {
  position: [number, number, number];
  yaw: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Camera placement and off-axis frustum (at distance `near`) for a view. */
export function frustum(view: View, viewportWidth: number, viewportHeight: number, near: number): Frustum {
  const size = visibleSize(viewportWidth, viewportHeight, view.zoom);
  // Raising the camera moves the horizon up so the pivot stays put on screen.
  const horizon = REF.horizonY - (view.lift * REF.focal) / PIVOT_DEPTH;
  const k = near / REF.focal;
  const left = (view.centerU - size.width / 2 - REF.centerX) * k;
  const top = (horizon - (view.centerV - size.height / 2)) * k;
  return {
    position: [
      Math.sin(view.azimuth) * PIVOT_DEPTH,
      REF.eyeHeight + view.lift,
      -PIVOT_DEPTH + Math.cos(view.azimuth) * PIVOT_DEPTH,
    ],
    yaw: view.azimuth,
    left,
    right: left + size.width * k,
    top,
    bottom: top - size.height * k,
  };
}

/** World position of the point seen at reference pixel (u, v) at `depth` metres. */
export function unproject(u: number, v: number, depth: number): [number, number, number] {
  const k = depth / REF.focal;
  return [(u - REF.centerX) * k, REF.eyeHeight - (v - REF.horizonY) * k, -depth];
}
