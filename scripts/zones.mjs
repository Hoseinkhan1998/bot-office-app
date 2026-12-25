// Writes src/shared/zones.ts: the main city of every time zone, from the public domain tz database.
// Usage: node scripts/zones.mjs <folder with zone.tab, zone1970.tab and backward>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (name) => readFileSync(join(process.argv[2], name), 'utf8').split(/\r?\n/).filter((line) => line && !line.startsWith('#')).map((line) => line.split(/\t+/));
/** ±DDMM or ±DDDMM, with or without seconds, in degrees with one digit behind the point: 10 km are far more than enough. */
const degrees = (text) => {
  const [, sign, whole, minutes] = /^([+-])(\d+)(\d\d)$/.exec(text);
  return Number(((sign === '-' ? -1 : 1) * (Number(whole) + Number(minutes) / 60)).toFixed(1));
};
const places = new Map();
for (const file of ['zone1970.tab', 'zone.tab']) for (const [, at, zone] of read(file)) {
  const [, latitude, longitude] = /^([+-]\d+)([+-]\d+)$/.exec(at);
  const seconds = latitude.length === 7;
  places.set(zone, [degrees(seconds ? latitude.slice(0, 5) : latitude), degrees(seconds ? longitude.slice(0, 6) : longitude)]);
}
// older names, some of which Windows and Chromium still use
const old = read('backward').map(([, to, from]) => [from, to]);
for (let i = 0; i < 3; i++) for (const [from, to] of old) if (!places.has(from) && places.has(to)) places.set(from, places.get(to));
const text = [...places].sort(([a], [b]) => (a < b ? -1 : 1)).map(([zone, [north, east]]) => `${zone} ${north} ${east}`).join(';');
writeFileSync(join('src', 'shared', 'zones.ts'), `// Made by scripts/zones.mjs from zone1970.tab, zone.tab and backward of the tz database, which is in the public domain.
/** The main city of each time zone: name, degrees north, degrees east. */
export const ZONES = '${text}';
`);
console.log(places.size, 'zones');
