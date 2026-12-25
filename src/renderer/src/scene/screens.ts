// The monitors' pictures, drawn by our own code. Everything on them is made up and
// generic: bars stand for text, so nothing can pass for a real result.
import { CanvasTexture, SRGBColorSpace } from 'three';
import type { Activity } from '../../../shared/office/types';
import { now } from '../now';

const W = 512;
const H = 348;

type Ctx = CanvasRenderingContext2D;

/** A repeatable number in 0..1 for any pair, so content never visibly loops. */
function hash(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

const PALETTES = [
  { dark: '#141a2e', bar: '#232c47', accent: '#5ad1e6', paper: '#eef4fb', head: '#3c4a63' },
  { dark: '#1d1630', bar: '#2f2450', accent: '#ff8fb1', paper: '#f7f0fb', head: '#6b4aa8' },
  { dark: '#10241f', bar: '#1c3b32', accent: '#8fe08a', paper: '#eef8f1', head: '#2f6b57' },
  { dark: '#26190f', bar: '#42291a', accent: '#ffc75f', paper: '#fbf5ea', head: '#8a5a2b' },
  { dark: '#111f33', bar: '#1b3357', accent: '#9b7bff', paper: '#f0f2fc', head: '#3b4fa0' },
  { dark: '#2a1420', bar: '#452234', accent: '#ff9a6b', paper: '#fcf1ee', head: '#97455c' },
  { dark: '#17212a', bar: '#27394a', accent: '#f0d45a', paper: '#f4f6f8', head: '#4a6478' },
  { dark: '#1b1f22', bar: '#30363b', accent: '#6fc3ff', paper: '#f5f4ef', head: '#55606a' },
];

const COLORS = ['#ff6f91', '#ffc75f', '#5ad1e6', '#9b7bff', '#7bd88f'];

function box(c: Ctx, x: number, y: number, w: number, h: number, color: string, r = 0) {
  c.fillStyle = color;
  c.beginPath();
  c.roundRect(x, y, Math.max(0, w), Math.max(0, h), r);
  c.fill();
}

function disc(c: Ctx, x: number, y: number, r: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

function stroke(c: Ctx, color: string, width: number, points: [number, number][]) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.stroke();
}

/** A pointer arrow. */
function cursor(c: Ctx, x: number, y: number) {
  c.fillStyle = '#ffffff';
  c.strokeStyle = '#20242a';
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(x, y + 24);
  c.lineTo(x + 7, y + 18);
  c.lineTo(x + 17, y + 17);
  c.closePath();
  c.stroke();
  c.fill();
}

/** A line of "words": returns bars until `upto` pixels have been typed. */
function words(c: Ctx, seed: number, line: number, x: number, y: number, max: number, upto: number, color: string | null, h = 9) {
  let at = 0;
  for (let i = 0; at < max; i++) {
    const w = 18 + hash(seed + i, line) * 52;
    if (at + w > max) break;
    const shown = Math.min(w, upto - at);
    if (shown <= 0) return x + at;
    box(c, x + at, y, shown, h, color ?? COLORS[Math.floor(hash(line, seed + i * 3) * 5)]!, 3);
    if (shown < w) return x + at + shown;
    at += w + 10;
  }
  return x + at;
}

type Draw = (c: Ctx, t: number, seed: number, p: (typeof PALETTES)[number]) => void;

const coding: Draw = (c, t, seed, p) => {
  box(c, 0, 0, W, H, p.dark);
  box(c, 0, 0, W, 26, p.bar);
  for (let i = 0; i < 3; i++) box(c, 14 + i * 96, 6, 84, 20, i === 0 ? p.dark : p.bar, 5);
  // one line about every 1.6 s, typed from left to right, then the page moves up
  const line = Math.floor(t / 1.6);
  const typed = (t / 1.6 - line) * 420;
  const first = Math.max(0, line - 10);
  for (let n = first; n <= line; n++) {
    const y = 40 + (n - first) * 19;
    box(c, 12, y + 1, 12, 6, '#44506e', 2);
    const indent = Math.floor(hash(seed, n) * 3) * 28;
    const length = 90 + hash(n, seed) * 300;
    const end = words(c, seed, n, 40 + indent, y, length, n === line ? Math.min(typed, length) : length, null);
    if (n === line && Math.floor(t * 3) % 2 === 0) box(c, end + 3, y - 3, 3, 15, '#ffffff');
  }
  box(c, 0, 250, W, 98, '#0b0f1a');
  box(c, 0, 250, W, 3, p.accent);
  const out = Math.floor(t / 2.3);
  for (let i = 0; i < 4; i++) {
    const n = out - 3 + i;
    if (n < 0) continue;
    const y = 264 + i * 20;
    const good = hash(n, seed * 5) > 0.35;
    disc(c, 22, y + 5, 6, good ? '#5fd98a' : '#8b93a8');
    words(c, seed * 7, n, 38, y, 120 + hash(n, 3) * 280, 500, good ? '#5fd98a' : '#8b93a8', 8);
  }
};

const researching: Draw = (c, t, seed, p) => {
  const page = Math.floor(t / 9);
  const into = t - page * 9;
  box(c, 0, 0, W, H, p.paper);
  box(c, 0, 0, W, 30, p.head);
  const tab = page % 4;
  for (let i = 0; i < 4; i++) box(c, 10 + i * 122, 6, 112, 24, i === tab ? p.paper : p.bar, 7);
  box(c, 24, 42, 380, 30, '#ffffff', 15);
  words(c, seed, page, 42, 52, 250, into * 190, p.head, 10);
  disc(c, 430, 57, 13, p.accent);
  if (into < 2.2) return;
  if (into < 5) {
    // a page of results, scrolling
    const scroll = (into - 2.2) * 34;
    c.save();
    c.beginPath();
    c.rect(0, 82, W, H - 82);
    c.clip();
    for (let i = 0; i < 7; i++) {
      const y = 92 + i * 66 - scroll;
      words(c, seed + 2, page * 9 + i, 28, y, 300, 500, p.head, 12);
      words(c, seed + 3, page * 9 + i, 28, y + 21, 440, 600, '#a7adba', 8);
      words(c, seed + 4, page * 9 + i, 28, y + 35, 360, 500, '#a7adba', 8);
    }
    c.restore();
    cursor(c, 300 + Math.sin(t * 1.3) * 90, 150 + Math.cos(t * 0.9) * 60);
  } else {
    // one article, with passages being marked
    words(c, seed + 5, page, 28, 90, 330, 600, p.head, 17);
    const marks = Math.min(3, (into - 5.5) * 0.9);
    for (let i = 0; i < 12; i++) {
      const y = 126 + i * 17;
      const which = [2, 6, 9].indexOf(i);
      if (which >= 0 && marks > which) box(c, 24, y - 4, 400 * Math.min(1, marks - which), 16, '#ffe36b', 4);
      words(c, seed + 6, page * 13 + i, 28, y, 420 - (i % 4 === 3 ? 180 : 0), 600, '#6f7787', 8);
    }
    box(c, 470, 90, 7, 240, '#d8d8de', 3);
    box(c, 470, 90 + (into - 5) * 30, 7, 70, p.head, 3);
  }
};

const designing: Draw = (c, t, seed, p) => {
  const board = Math.floor(t / 14);
  const into = t - board * 14;
  box(c, 0, 0, W, H, '#2a2f45');
  box(c, 12, 34, 388, 302, hash(board, seed) > 0.5 ? '#fbf8f2' : '#232a44');
  for (let i = 0; i < 6; i++) box(c, 12 + i * 34, 8, 26, 18, i === Math.floor(t / 3) % 6 ? p.accent : '#4a5170', 5);
  const chosen = Math.floor(t / 2.4) % 9;
  for (let i = 0; i < 9; i++) {
    const x = 420 + (i % 3) * 28;
    const y = 44 + Math.floor(i / 3) * 28;
    if (i === chosen) box(c, x - 3, y - 3, 28, 28, '#ffffff', 6);
    box(c, x, y, 22, 22, `hsl(${(seed * 67 + board * 47 + i * 40) % 360} 68% 60%)`, 4);
  }
  for (let i = 0; i < 6; i++) box(c, 418, 150 + i * 30, 40 + hash(i, board + seed) * 44, 10, '#5a6283', 4);
  // shapes are placed one by one and settle into a layout
  let px = 200;
  let py = 180;
  for (let i = 0; i < 7; i++) {
    const age = into - 0.6 - i * 1.6;
    if (age < 0) break;
    const k = Math.min(1, age / 1.2);
    const x = 40 + hash(board + i, seed) * 250;
    const y = 58 + hash(seed, board * 3 + i) * 190;
    const tx = 40 + (i % 3) * 118;
    const ty = 62 + Math.floor(i / 3) * 92;
    const sx = x + (tx - x) * Math.max(0, Math.min(1, (into - 10) / 2));
    const sy = y + (ty - y) * Math.max(0, Math.min(1, (into - 10) / 2));
    const color = `hsl(${(seed * 67 + board * 47 + Math.floor(hash(i, board) * 5) * 40) % 360} 68% 60%)`;
    const w = 60 + hash(i, board) * 46;
    if (hash(i + 2, board + seed) > 0.62) disc(c, sx + w / 2, sy + 30, 30 * k, color);
    else box(c, sx, sy, w * k, (44 + hash(i, seed) * 30) * k, color, 9);
    if (k < 1) [px, py] = [sx + w * k, sy + 50 * k];
    else if (into > 10) [px, py] = [sx + 30, sy + 24];
  }
  cursor(c, px + Math.sin(t * 2.1) * 4, py + Math.cos(t * 1.7) * 4);
};

const data: Draw = (c, t, seed, p) => {
  const sheet = Math.floor(t / 12);
  const into = t - sheet * 12;
  box(c, 0, 0, W, H, p.paper);
  box(c, 0, 0, W, 26, p.head);
  const rows = Math.min(7, into * 1.1);
  for (let r = 0; r < 8; r++) {
    box(c, 14, 40 + r * 22, 236, 1.5, '#c8cfdb');
    if (r > rows) continue;
    for (let k = 0; k < 4; k++) {
      box(c, 22 + k * 58, 46 + r * 22, (r === 0 ? 38 : 18 + hash(sheet * 31 + r, seed + k) * 26) * Math.min(1, rows - r), 9,
        r === 0 ? p.head : '#8b93a8', 3);
    }
  }
  for (let i = 0; i < 6; i++) {
    const h = (30 + hash(sheet + i, seed) * 105) * Math.min(1, Math.max(0, into * 0.5 - i * 0.18));
    box(c, 276 + i * 36, 188 - h, 25, h, COLORS[(i + seed) % 5]!, 4);
  }
  const points: [number, number][] = [];
  const shown = Math.min(14, 1 + into * 1.5);
  for (let i = 0; i < shown; i++) points.push([30 + i * 34, 310 - hash(sheet * 7 + i, seed) * 50 - i * 4]);
  for (let i = 0; i < 4; i++) box(c, 24, 226 + i * 30, 466, 1.5, '#dde2ea');
  stroke(c, p.head, 6, points);
  points.forEach(([x, y]) => disc(c, x, y, 7, p.head));
};

const writing: Draw = (c, t, seed, p) => {
  box(c, 0, 0, W, H, '#d9d6ce');
  box(c, 0, 0, W, 28, p.head);
  for (let i = 0; i < 7; i++) box(c, 14 + i * 30, 7, 20, 14, '#ffffff55', 4);
  box(c, 46, 38, 420, 310, '#fffdf8', 4);
  const per = 2.4;
  const line = Math.floor(t / per);
  const first = Math.max(0, line - 11);
  words(c, seed, 1000 + Math.floor(first / 30), 72, 56, 250, 600, p.head, 16);
  for (let n = first; n <= line; n++) {
    const y = 90 + (n - first) * 20;
    const full = n % 6 === 5 ? 160 : 368;
    const typed = n === line ? (t / per - line) * 420 : 600;
    // now and then a sentence is struck out and written again
    const redo = hash(n, seed) > 0.8 && line - n === 2;
    const phase = t / per - line;
    if (redo && phase < 0.35) {
      words(c, seed + 1, n, 72, y, full, 600, '#6f7787', 9);
      box(c, 72, y + 3, full * (phase / 0.35), 3, '#d6455d');
    } else if (redo) {
      words(c, seed + 9, n, 72, y, full, (phase - 0.35) * 600, p.head, 9);
    } else {
      const end = words(c, seed + 1, n, 72, y, full, Math.min(typed, full), '#6f7787', 9);
      if (n === line && Math.floor(t * 3) % 2 === 0) box(c, end + 3, y - 3, 3, 15, '#20242a');
    }
  }
};

const reviewing: Draw = (c, t, seed, p) => {
  const file = Math.floor(t / 13);
  const into = t - file * 13;
  box(c, 0, 0, W, H, p.dark);
  box(c, 0, 0, W, 28, p.bar);
  words(c, seed, file, 16, 10, 200, 600, p.accent, 9);
  for (let side = 0; side < 2; side++) {
    const x = 10 + side * 252;
    box(c, x, 38, 240, 300, '#ffffff0c', 6);
    for (let i = 0; i < 14; i++) {
      const y = 50 + i * 20;
      const changed = hash(file * 17 + i, seed) > 0.68;
      if (changed) box(c, x + 4, y - 5, 232, 18, side ? '#2f8f5a55' : '#a3394855', 3);
      words(c, seed + (changed ? side * 4 : 0), file * 14 + i, x + 18, y, 70 + hash(i, file) * 140, 600, '#aab2c5', 8);
    }
  }
  // comments and ticks arrive as the reading goes on
  const reading = Math.min(13, into * 1.15);
  box(c, 8, 45 + Math.floor(reading) * 20, 496, 18, '#ffffff1f', 3);
  for (let i = 0; i < reading; i++) {
    if (hash(file * 17 + i, seed) <= 0.68) continue;
    const y = 54 + i * 20;
    if (hash(i, file + seed) > 0.45) stroke(c, '#5fd98a', 5, [[474, y - 2], [480, y + 4], [492, y - 9]]);
    else {
      box(c, 462, y - 11, 34, 20, '#ffc75f', 6);
      box(c, 468, y - 4, 22, 4, p.dark, 2);
    }
  }
};

const thinking: Draw = (c, t, _seed, p) => {
  box(c, 0, 0, W, H, p.dark);
  for (let i = 0; i < 3; i++) {
    const k = 0.5 + 0.5 * Math.sin(t * 3 - i * 0.9);
    disc(c, 196 + i * 60, 174, 13 + k * 9, p.accent);
  }
};

const waiting: Draw = (c, t, seed, p) => {
  writing(c, 4 + seed, seed, p);
  box(c, 0, 0, W, H, '#10131fb0');
  box(c, 106, 92, 300, 164, '#fffdf8', 16);
  words(c, seed, 3, 134, 122, 250, 600, p.head, 12);
  words(c, seed, 4, 134, 148, 190, 600, '#a7adba', 9);
  const glow = 0.5 + 0.5 * Math.sin(t * 2.4);
  box(c, 134 - glow * 3, 196 - glow * 3, 112 + glow * 6, 36 + glow * 6, '#57b847', 10);
  box(c, 266, 196, 112, 36, '#c9ced8', 10);
};

const done: Draw = (c, t, _seed, p) => {
  box(c, 0, 0, W, H, p.paper);
  const pop = 1 + 0.03 * Math.sin(t * 3);
  disc(c, 256, 174, 96 * pop, '#57b847');
  stroke(c, '#ffffff', 26, [[206, 176], [242, 212], [310, 138]]);
};

const error: Draw = (c, t, seed, p) => {
  coding(c, 3 + seed, seed, p);
  box(c, 0, 0, W, H, '#3a0d12c0');
  c.fillStyle = Math.floor(t * 1.5) % 2 ? '#ffc75f' : '#ffb13d';
  c.beginPath();
  c.moveTo(256, 74);
  c.lineTo(368, 262);
  c.lineTo(144, 262);
  c.closePath();
  c.fill();
  box(c, 244, 136, 24, 74, '#3a0d12', 10);
  disc(c, 256, 234, 14, '#3a0d12');
};

/** A lock screen: switched on, and plainly not work. A quiet sky in the colours of the desk, the time and a small padlock. */
const idle: Draw = (c, t, seed, p) => {
  const sky = c.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, p.dark);
  sky.addColorStop(1, p.head);
  c.fillStyle = sky;
  c.fillRect(0, 0, W, H);
  c.globalAlpha = 0.16;
  for (let i = 0; i < 3; i++) disc(c, 256 + Math.sin(t * (0.05 + i * 0.013) + seed * 2 + i * 2.1) * 210, 318 + i * 22, 150 - i * 26, p.accent);
  c.globalAlpha = 0.9;
  const time = new Date(now());
  c.fillStyle = '#ffffff';
  c.textAlign = 'center';
  c.font = "600 92px 'Vazirmatn Variable', 'Segoe UI', sans-serif";
  c.fillText(`${time.getHours()}:${String(time.getMinutes()).padStart(2, '0')}`, 256, 196);
  stroke(c, '#ffffff', 7, [[244, 82], [244, 70], [250, 61], [262, 61], [268, 70], [268, 82]]);
  box(c, 235, 80, 42, 32, '#ffffff', 7);
  c.globalAlpha = 1;
};

const DRAW: Record<Activity, Draw> = { idle, thinking, coding, researching, designing, data, writing, reviewing, waiting, done, error };

export class LiveScreen {
  readonly texture: CanvasTexture;
  private ctx: Ctx;
  private shown: Activity | null | undefined;
  private drawn = -Infinity;

  constructor(private index: number) {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas is unavailable');
    this.ctx = ctx;
    this.texture = new CanvasTexture(canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.texture.flipY = false;
  }

  /** `activity` null means switched off; `rate` is redraws per second, 0 while unseen. */
  update(activity: Activity | null, time: number, rate: number): void {
    const changed = activity !== this.shown;
    if (!changed && (activity === null || rate === 0)) return;
    const slow = activity === 'idle' ? Math.min(rate, 4) : rate;
    if (!changed && time - this.drawn < 1 / slow) return;
    this.shown = activity;
    this.drawn = time;
    const c = this.ctx;
    c.globalAlpha = 1;
    if (activity === null) box(c, 0, 0, W, H, '#05060a');
    else {
      // each desk has its own colours and its own place in the stream
      const palette = PALETTES[this.index % PALETTES.length]!;
      DRAW[activity](c, time + this.index * 37.3, this.index + 1, palette);
    }
    this.texture.needsUpdate = true;
  }
}
