// Draws the icon of the app from the robot of our own windows (`Face` in src/renderer/src/ui/parts.tsx) into build/icon.ico.
// Small sizes get a simpler drawing, because thin lines vanish there. Usage: node scripts/icon.mjs [folder for a look at the sizes]
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const TEAL = '#1f7a72', DARK = '#17252b', GLOW = '#8ff3ff', SUN = '#f2a63a';
const picture = (size) => {
  const small = size <= 24;
  const eye = (x) => `<ellipse cx="${x}" cy="${small ? 26 : 25}" rx="${small ? 3.4 : 2.7}" ry="${small ? 4.4 : 3.6}" fill="${GLOW}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 48 48">
  <defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f958b"/><stop offset="1" stop-color="${TEAL}"/></linearGradient>
  <linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#efe6d8"/></linearGradient></defs>
  <rect x="1" y="1" width="46" height="46" rx="11" fill="url(#a)"/>
  ${small ? '' : `<path d="M24 14V8" stroke="#efe6d8" stroke-width="2.2"/><circle cx="24" cy="7.2" r="2.8" fill="${SUN}"/>`}
  <rect x="${small ? 3 : 5.5}" y="21" width="7" height="12" rx="3.500" fill="${SUN}"/><rect x="${small ? 38 : 35.5}" y="21" width="7" height="12" rx="3.500" fill="${SUN}"/>
  <rect x="${small ? 6 : 8.500}" y="${small ? 8 : 12.500}" width="${small ? 36 : 31}" height="${small ? 33 : 28}" rx="12" fill="url(#b)"/>
  <rect x="${small ? 10 : 12.500}" y="${small ? 14 : 17}" width="${small ? 28 : 23}" height="${small ? 21 : 18}" rx="7" fill="${DARK}"/>
  ${eye(small ? 18 : 19)}${eye(small ? 30 : 29)}
  ${small ? '' : `<path d="M20.800 29.800q3.200 3 6.400 0" fill="none" stroke="${GLOW}" stroke-width="1.700" stroke-linecap="round"/>`}
  </svg>`;
};
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage();
const images = [];
for (const size of SIZES) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>*{margin:0}svg{display:block}</style>${picture(size)}`);
  images.push(await page.screenshot({ omitBackground: true }));
}
const head = Buffer.alloc(6 + 16 * SIZES.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(SIZES.length, 4);
let at = head.length;
for (const [i, size] of SIZES.entries()) {
  const place = 6 + 16 * i;
  head[place] = head[place + 1] = size % 256;
  head.writeUInt16LE(1, place + 4);
  head.writeUInt16LE(32, place + 6);
  head.writeUInt32LE(images[i].length, place + 8);
  head.writeUInt32LE(at, place + 12);
  at += images[i].length;
}
writeFileSync('build/icon.ico', Buffer.concat([head, ...images]));
// the extension for Chrome wears the same face
for (const size of [16, 32, 48, 128]) writeFileSync(`extension/icons/${size}.png`, images[SIZES.indexOf(size)]);
if (process.argv[2]) {
  mkdirSync(process.argv[2], { recursive: true });
  await page.setViewportSize({ width: 860, height: 300 });
  await page.setContent(`<body style="margin:0;display:flex;gap:16px;align-items:end;padding:20px;background:linear-gradient(90deg,#f3f3f3 50%,#202020 50%)">${images.map((one) => `<img src="data:image/png;base64,${one.toString('base64')}">`).join('')}`);
  await page.screenshot({ path: `${process.argv[2]}/icon.png` });
}
await browser.close();
