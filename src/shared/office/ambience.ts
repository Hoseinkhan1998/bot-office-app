// What light the office has: from the real time outside and the theme of the app. Pure numbers; the scene only draws them.

/** Below this the blinds are of no use: the night outside is worth seeing. */
const BLINDS_UNTIL = 0.5;

export interface Ambience {
  /** The day outside the window, 1 to 0. */
  outside: number;
  /** The blinds, 0 rolled up to 1 down. */
  blinds: number;
  /** How much of the light baked for the day is in the room. */
  day: number;
  /** The sun itself: its patches on the floor and its beam on robots. */
  sun: number;
  /** The lamps. */
  lamps: number;
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (a: number, b: number, x: number) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

/** Where the blinds belong: down by day in the dark theme, and up at night, whatever the theme is. */
export const blindsFor = (outside: number, dark: boolean): 0 | 1 => (dark && outside > BLINDS_UNTIL ? 1 : 0);

/** The light of the room for a day outside and blinds that hang this far. */
export function ambience(outside: number, blinds: number): Ambience {
  const open = 1 - blinds;
  return {
    outside,
    blinds,
    // the last light of the evening goes faster than the picture outside the window
    day: smooth(0, 1, outside) * mix(1, 0.32, blinds),
    sun: smooth(0.45, 1, outside) * open,
    lamps: mix(1, mix(0, 0.85, blinds), smooth(0.15, 0.95, outside)),
  };
}

/** One step of the blind with this number toward where it belongs. Each follows a little after the other; all are there after two seconds. */
export const BLIND_SECONDS = 2;
export function blindAt(index: number, count: number, seconds: number): number {
  const late = count > 1 ? (index / (count - 1)) * 0.7 : 0;
  return smooth(0, 1, (seconds - late) / (BLIND_SECONDS - 0.7));
}
