// When it is day outside, from the clock and the time zone alone: nobody is asked for a place, and no web is needed.
import { ZONES } from './zones';

export interface Place { north: number; east: number }

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Dusk begins this long before the sun touches the horizon and takes this long; dawn is its mirror image. */
const BEFORE = HOUR / 6;
export const TWILIGHT = HOUR / 2;
/** Where the zone says nothing about a place. */
const PLAIN = { rise: 6, set: 18.5 };

const RAD = Math.PI / 180;
const sin = (degrees: number) => Math.sin(degrees * RAD);
const cos = (degrees: number) => Math.cos(degrees * RAD);

let places: Map<string, Place> | null = null;
/** The main city of a time zone, or null for zones like UTC. */
export function placeOf(zone: string): Place | null {
  places ??= new Map(ZONES.split(';').map((one) => {
    const [name, north, east] = one.split(' ') as [string, string, string];
    return [name, { north: Number(north), east: Number(east) }];
  }));
  return places.get(zone) ?? null;
}

/**
 * Sunrise and sunset around the noon of a solar day, counted in days since 2000 (the usual sunrise equation).
 * In a polar summer or winter the sun does not cross the horizon.
 */
function sunOf(day: number, { north, east }: Place): { rise: number; set: number } | 'up' | 'down' {
  const noon = day + 0.0009 - east / 360;
  const anomaly = 357.5291 + 0.98560028 * noon;
  const centre = 1.9148 * sin(anomaly) + 0.02 * sin(2 * anomaly) + 0.0003 * sin(3 * anomaly);
  const longitude = anomaly + centre + 180 + 102.9372;
  const transit = noon + 0.0053 * sin(anomaly) - 0.0069 * sin(2 * longitude);
  const sinTilt = sin(longitude) * sin(23.4397);
  const angle = (sin(-0.833) - sin(north) * sinTilt) / (cos(north) * Math.sqrt(1 - sinTilt * sinTilt));
  if (angle < -1) return 'up';
  if (angle > 1) return 'down';
  const half = Math.acos(angle) / RAD / 360;
  const at = (days: number) => Date.UTC(2000, 0, 1, 12) + days * DAY;
  return { rise: at(transit - half), set: at(transit + half) };
}

/** Sunrise and sunset next to a moment, as moments; for a day without them what the sun does instead. */
export function sunAt(now: number, place: Place): { rise: number; set: number } | 'up' | 'down' {
  return sunOf(Math.round((now - Date.UTC(2000, 0, 1, 12)) / DAY + place.east / 360), place);
}

const share = (value: number) => Math.max(0, Math.min(1, value));

/** How much day there is outside: 1 by day, 0 at night, and evenly between during half an hour of dusk and dawn. */
export function daylight(now: number, place: Place | null): number {
  const from = (rise: number, set: number) => Math.min(share((now - rise + TWILIGHT - BEFORE) / TWILIGHT), share((set - BEFORE + TWILIGHT - now) / TWILIGHT));
  if (!place) {
    const at = (hours: number) => new Date(now).setHours(Math.floor(hours), (hours % 1) * 60, 0, 0);
    return from(at(PLAIN.rise), at(PLAIN.set));
  }
  // the light of one day can reach over midnight, so the days beside it count too
  return Math.max(...[-1, 0, 1].map((days) => {
    const sun = sunAt(now + days * DAY, place);
    if (typeof sun !== 'string') return from(sun.rise, sun.set);
    return days === 0 && sun === 'up' ? 1 : 0;
  }));
}
