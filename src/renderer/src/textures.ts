// Every surface picture is drawn here with the 2D canvas, so the app ships no third-party images.
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import type { FaceStyle } from '../../shared/office/types';

type Ctx = CanvasRenderingContext2D;

function random(seed: number) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

function canvas(width: number, height: number, draw: (ctx: Ctx) => void): CanvasTexture {
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  const ctx = element.getContext('2d');
  if (!ctx) throw new Error('2D canvas is unavailable');
  draw(ctx);
  const texture = new CanvasTexture(element);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  // GLB UVs have their origin at the top left, like the canvas itself.
  texture.flipY = false;
  return texture;
}

function box(ctx: Ctx, x: number, y: number, w: number, h: number, color: string, radius = 0) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
}

function disc(ctx: Ctx, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** Honey-coloured planks. One tile covers 2.4 m x 2.4 m. */
export function woodTexture(): CanvasTexture {
  const texture = canvas(1024, 1024, (ctx) => {
    const rnd = random(7);
    const planks = 16;
    const width = 1024 / planks;
    for (let i = 0; i < planks; i++) {
      let y = -rnd() * 500;
      while (y < 1024) {
        const length = 320 + rnd() * 520;
        const hue = 25 + rnd() * 4;
        const light = 27 + rnd() * 7;
        box(ctx, i * width, y, width, length, `hsl(${hue} 37% ${light + 2}%)`);
        for (let grain = 0; grain < 26; grain++) {
          const x = i * width + rnd() * width;
          ctx.strokeStyle = `hsla(${hue - 4} 60% ${light + (rnd() - 0.55) * 22}% / 0.45)`;
          ctx.lineWidth = 0.6 + rnd() * 1.8;
          ctx.beginPath();
          ctx.moveTo(x, y + 2);
          ctx.bezierCurveTo(x + rnd() * 8 - 4, y + length * 0.3, x + rnd() * 8 - 4, y + length * 0.7, x + rnd() * 6 - 3, y + length - 2);
          ctx.stroke();
        }
        box(ctx, i * width, y, width, 2.5, 'rgba(50,22,6,0.55)');
        y += length;
      }
      box(ctx, i * width, 0, 2, 1024, 'rgba(50,22,6,0.5)');
    }
  });
  texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}

/**
 * Broad flowing swirls. Every band is part of a set of nested curves, so they
 * run side by side, taper away and never cross.
 */
export function rugTexture(): CanvasTexture {
  return canvas(1024, 1024, (ctx) => {
    box(ctx, 0, 0, 1024, 1024, '#cdbfa6');
    /** A band along a circular arc, fat in the middle and drawn out to thin ends. */
    const band = (color: string, cx: number, cy: number, radius: number, from: number, to: number, width: number) => {
      const outer: [number, number][] = [];
      const inner: [number, number][] = [];
      for (let i = 0; i <= 90; i++) {
        const t = i / 90;
        const angle = from + (to - from) * t;
        const r = radius + Math.sin(t * Math.PI * 1.6) * 26;
        const half = (width / 2) * Math.sin(Math.PI * (0.02 + t * 0.96)) ** 0.8;
        outer.push([cx + Math.cos(angle) * (r + half), cy + Math.sin(angle) * (r + half)]);
        inner.push([cx + Math.cos(angle) * (r - half), cy + Math.sin(angle) * (r - half)]);
      }
      ctx.fillStyle = color;
      ctx.beginPath();
      [...outer, ...inner.reverse()].forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.fill();
    };
    const PI = Math.PI;
    band('#6f8b84', -60, 1120, 560, -0.56 * PI, 0.0, 120);
    band('#c99a37', -60, 1120, 410, -0.5 * PI, -0.02 * PI, 88);
    band('#9aaea1', -60, 1120, 700, -0.42 * PI, -0.08 * PI, 54);
    band('#6f8b84', 1110, -90, 540, 0.48 * PI, 1.04 * PI, 100);
    band('#c99a37', 1110, -90, 680, 0.56 * PI, 0.96 * PI, 74);
    band('#9aaea1', 1110, -90, 390, 0.52 * PI, 0.98 * PI, 50);
    const rnd = random(3);
    for (let i = 0; i < 30000; i++) {
      disc(ctx, rnd() * 1024, rnd() * 1024, 0.8 + rnd() * 1.8, rnd() > 0.5 ? 'rgba(255,250,238,0.28)' : 'rgba(110,85,55,0.14)');
    }
  });
}

/**
 * Rooftops and tree crowns seen through the windows. The first two thirds are
 * the side windows, the last third the high windows behind the counter.
 */
/** A colour seen by moonlight: mostly the blue of the night, with a trace of its own. */
const moonlit = (color: string, light = 1) => `color-mix(in srgb, color-mix(in srgb, ${color} 16%, #18244a), black ${Math.round((1 - light) * 100)}%)`;
const LIT = ['#ffd98a', '#ffc46b', '#ffe7b4', '#ffb457', '#fff0cf'];

/** The town outside. By night it is the same town, house by house, with light in some of its windows. */
export function cityTexture(night: boolean): CanvasTexture {
  // the picture is out of focus anyway, so the second one needs a quarter of the room
  const scale = night ? 0.5 : 1;
  return canvas(3072 * scale, 1024 * scale, (ctx) => {
    ctx.scale(scale, scale);
    const sharp = document.createElement('canvas');
    sharp.width = 3072;
    sharp.height = 1024;
    const paint = sharp.getContext('2d');
    if (!paint) throw new Error('2D canvas is unavailable');
    const sky = paint.createLinearGradient(0, 0, 0, 640);
    sky.addColorStop(0, night ? '#0b1433' : '#7fb2ea');
    if (night) sky.addColorStop(0.55, '#1f2d5e');
    sky.addColorStop(1, night ? '#5a4f73' : '#fbf1e2');
    paint.fillStyle = sky;
    paint.fillRect(0, 0, 3072, 1024);
    const rnd = random(19);
    for (let i = 0; i < 170; i++) {
      disc(paint, rnd() * 3072, 110 + rnd() * 230 * rnd() + 40, 14 + rnd() * 44, night ? 'rgba(86,104,160,0.05)' : 'rgba(255,255,255,0.3)');
    }
    const rows: { top: number; spread: number; colors: string[]; haze: number; trees: number }[] = [
      { top: 430, spread: 170, colors: ['#8ea6c2', '#a9bbd0', '#98a9c6', '#b7b9c9'], haze: 0.3, trees: 0 },
      { top: 545, spread: 150, colors: ['#c59683', '#d9bea4', '#b58678', '#cfc0ae', '#a99aa0'], haze: 0.18, trees: 30 },
      { top: 660, spread: 150, colors: ['#ad6a55', '#d3a983', '#96665a', '#e3cdae', '#bd8468'], haze: 0.06, trees: 46 },
    ];
    const crown = (cx: number, cy: number, r: number, hue: number) => {
      disc(paint, cx, cy + r * 0.3, r * 0.78, night ? '#0b1a20' : `hsl(${hue} 34% 34%)`);
      for (let i = 0; i < r * 3.2; i++) {
        const angle = rnd() * Math.PI * 2;
        const reach = Math.sqrt(rnd()) * r;
        const up = -Math.sin(angle) * reach;
        const light = 40 + (up / r) * 20 + rnd() * 15;
        disc(paint, cx + Math.cos(angle) * reach, cy - up, 3 + rnd() * 8, night ? `hsl(${hue + 90 + rnd() * 22} ${20 + rnd() * 14}% ${light * 0.24}%)` : `hsl(${hue + rnd() * 22} ${38 + rnd() * 24}% ${light}%)`);
      }
    };
    for (const { top, spread, colors, haze, trees } of rows) {
      for (let x = -40; x < 3072; ) {
        const w = 40 + rnd() * rnd() * 190;
        const y = top + (rnd() - 0.5) * spread;
        const roof = 10 + rnd() * 40;
        const inset = rnd() * 26;
        const wall = colors[Math.floor(rnd() * colors.length)]!;
        box(paint, x, y, w, 1024 - y, night ? moonlit(wall) : wall);
        const tiles = rnd() > 0.7 ? '#8a5f55' : '#6c6672';
        paint.fillStyle = night ? moonlit(tiles, 0.72) : tiles;
        paint.beginPath();
        paint.moveTo(x - 3, y);
        paint.lineTo(x + inset, y - roof);
        paint.lineTo(x + w - inset, y - roof);
        paint.lineTo(x + w + 3, y);
        paint.fill();
        if (rnd() > 0.5) box(paint, x + rnd() * w * 0.8, y - roof - 14, 8, 16, night ? moonlit('#8a5b4c', 0.7) : '#8a5b4c');
        if (rnd() > 0.9) box(paint, x + w * 0.35, y - roof - 50 - rnd() * 90, 16 + rnd() * 20, 150, night ? moonlit('#8494ad') : '#8494ad', 4);
        const gapX = 15 + rnd() * 10;
        const gapY = 22 + rnd() * 12;
        for (let wy = y + 12; wy < y + 210; wy += gapY) {
          for (let wx = x + 7; wx < x + w - 11; wx += gapX) {
            const chance = rnd();
            const lit = night ? chance > 0.7 : chance > 0.85;
            const pane = night ? (lit ? LIT[Math.floor(chance * 997) % LIT.length]! : '#111b38') : lit ? '#ffe6ac' : '#64748c';
            box(paint, wx, wy, gapX * 0.45, gapY * 0.55, pane);
          }
        }
        x += w + rnd() * 14;
      }
      for (let i = 0; i < trees; i++) crown(rnd() * 3072, top + spread * 0.4 + rnd() * 110, 24 + rnd() * 40, 68 + rnd() * 30);
      paint.fillStyle = night ? `rgba(46,58,110,${haze})` : `rgba(245,238,226,${haze})`;
      paint.fillRect(0, 0, 3072, 1024);
    }
    for (let x = 20; x < 3072; x += 60 + rnd() * 90) {
      crown(x, 770 + rnd() * 150 - (rnd() > 0.7 ? 120 : 0), 45 + rnd() * 75, 62 + rnd() * 36);
    }
    if (night) {
      // lamps in the streets between the trees
      for (let x = 90; x < 3072; x += 190 + rnd() * 260) {
        const y = 735 + rnd() * 90;
        const glow = paint.createRadialGradient(x, y, 2, x, y, 95);
        glow.addColorStop(0, 'rgba(255,214,140,0.9)');
        glow.addColorStop(0.12, 'rgba(255,184,96,0.42)');
        glow.addColorStop(1, 'rgba(255,160,70,0)');
        paint.fillStyle = glow;
        paint.fillRect(x - 95, y - 95, 190, 190);
        disc(paint, x, y, 7, '#fff1cd');
      }
    }
    // a little out of focus, as a view through glass is
    ctx.filter = `blur(${3.5 * scale}px)`;
    ctx.drawImage(sharp, 0, 0);
    ctx.filter = 'none';
    if (!night) box(ctx, 0, 0, 3072, 1024, 'rgba(255,243,218,0.12)');
  });
}

export type ScreenKind = 'charts' | 'code' | 'art' | 'cube' | 'ui' | 'brain';

export function screenTexture(kind: ScreenKind): CanvasTexture {
  return canvas(512, 348, (ctx) => {
    const rnd = random(kind.length * 977 + kind.charCodeAt(0));
    const colors = ['#ff6f91', '#ffc75f', '#5ad1e6', '#9b7bff', '#7bd88f'];
    const pick = () => colors[Math.floor(rnd() * colors.length)]!;
    if (kind === 'charts') {
      box(ctx, 0, 0, 512, 348, '#eef4fb');
      box(ctx, 0, 0, 512, 26, '#3c4a63');
      [70, 110, 90, 150, 185].forEach((h, i) => box(ctx, 30 + i * 46, 180 - h * 0.7, 32, h * 0.7, colors[i]!, 4));
      let start = 0;
      [0.42, 0.28, 0.18, 0.12].forEach((part, i) => {
        ctx.fillStyle = colors[(i + 3) % 5]!;
        ctx.beginPath();
        ctx.moveTo(390, 115);
        ctx.arc(390, 115, 76, start, start + part * Math.PI * 2);
        ctx.fill();
        start += part * Math.PI * 2;
      });
      ctx.strokeStyle = '#2f7fe0';
      ctx.lineWidth = 7;
      ctx.beginPath();
      const ys = [315, 280, 295, 250, 265, 225, 235, 200];
      ys.forEach((y, i) => (i ? ctx.lineTo(36 + i * 63, y) : ctx.moveTo(36, y)));
      ctx.stroke();
      ys.forEach((y, i) => disc(ctx, 36 + i * 63, y, 8, '#2f7fe0'));
    } else if (kind === 'code') {
      box(ctx, 0, 0, 512, 348, '#141a2e');
      box(ctx, 0, 0, 512, 24, '#232c47');
      for (let line = 0; line < 17; line++) {
        let x = 22 + (line % 5 > 1 ? 36 : 0) + (line % 5 > 2 ? 30 : 0);
        for (let token = 0; token < 1 + rnd() * 4; token++) {
          const w = 25 + rnd() * 80;
          box(ctx, x, 40 + line * 18, w, 8, pick(), 3);
          x += w + 12;
        }
      }
    } else if (kind === 'art') {
      box(ctx, 0, 0, 512, 348, '#2a2f45');
      box(ctx, 12, 30, 390, 300, '#8fd0f4');
      disc(ctx, 320, 95, 32, '#ffe27a');
      const hill = (color: string, points: number[]) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(12, 330);
        for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i]!, points[i + 1]!);
        ctx.lineTo(402, 330);
        ctx.fill();
      };
      hill('#7a6fc4', [12, 220, 110, 100, 200, 210, 290, 140, 402, 240]);
      hill('#4f9c55', [12, 260, 130, 220, 250, 270, 402, 225]);
      hill('#49a9e0', [190, 270, 240, 290, 160, 330, 300, 330, 270, 285]);
      disc(ctx, 460, 100, 36, '#ff8a5c');
      disc(ctx, 460, 100, 18, '#2a2f45');
      for (let i = 0; i < 12; i++) box(ctx, 420 + (i % 3) * 28, 170 + Math.floor(i / 3) * 28, 22, 22, pick(), 4);
    } else if (kind === 'ui') {
      box(ctx, 0, 0, 512, 348, '#f3eefc');
      box(ctx, 0, 0, 512, 40, '#7c5cd6');
      box(ctx, 26, 70, 150, 120, '#ff8fb1', 14);
      box(ctx, 190, 70, 150, 120, '#ffc75f', 14);
      box(ctx, 360, 70, 126, 250, '#e2dbf7', 14);
      box(ctx, 26, 210, 314, 110, '#ffffff', 14);
      for (let i = 0; i < 4; i++) box(ctx, 46, 232 + i * 20, 130 + rnd() * 130, 9, '#c9bfe8', 4);
      for (let i = 0; i < 3; i++) disc(ctx, 423, 120 + i * 70, 26, colors[i]!);
    } else if (kind === 'cube') {
      box(ctx, 0, 0, 512, 348, '#181d33');
      const face = (color: string, points: number[]) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(points[0]!, points[1]!);
        for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i]!, points[i + 1]!);
        ctx.fill();
      };
      face('#8fe6ff', [270, 60, 390, 125, 270, 190, 150, 125]);
      face('#7b6cf0', [150, 125, 270, 190, 270, 310, 150, 245]);
      face('#d46ad8', [390, 125, 270, 190, 270, 310, 390, 245]);
      for (let i = 0; i < 9; i++) box(ctx, 20, 40 + i * 30, 50 + rnd() * 50, 10, pick(), 4);
    } else {
      box(ctx, 0, 0, 512, 348, '#141a3c');
      const outline = new Path2D(
        'M96 172 C70 150 74 104 108 92 C104 62 140 40 170 52 C186 26 236 24 252 46 C280 24 328 34 336 62 ' +
          'C368 62 390 90 378 118 C404 138 396 182 366 188 C364 214 330 232 304 218 C292 236 262 238 246 222 ' +
          'L250 262 L222 262 L212 222 C184 236 148 226 142 204 C118 208 96 196 96 172 Z',
      );
      ctx.save();
      ctx.shadowColor = '#4aa8ff';
      ctx.shadowBlur = 18;
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#8fd4ff';
      ctx.stroke(outline);
      ctx.fillStyle = 'rgba(70,130,230,0.28)';
      ctx.fill(outline);
      ctx.restore();
      ctx.save();
      ctx.clip(outline);
      const nodes: [number, number][] = [];
      while (nodes.length < 60) nodes.push([90 + rnd() * 310, 30 + rnd() * 215]);
      ctx.strokeStyle = 'rgba(150,210,255,0.55)';
      ctx.lineWidth = 1.5;
      for (const [x, y] of nodes) {
        for (const [ox, oy] of nodes) {
          if (Math.hypot(x - ox, y - oy) < 52) {
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(ox, oy);
            ctx.stroke();
          }
        }
        disc(ctx, x, y, 3.6, '#d5f2ff');
      }
      ctx.restore();
      // the folds
      ctx.strokeStyle = '#bfe8ff';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      for (const fold of [
        'M110 130 C140 112 156 142 186 122 C204 108 196 82 222 74',
        'M140 178 C168 156 204 182 230 160 C252 142 236 118 262 104',
        'M236 58 C250 84 286 70 292 100 C298 126 334 110 352 136',
        'M262 204 C270 178 310 190 320 162 C326 148 350 156 368 148',
        'M108 92 C130 100 138 82 160 88',
      ]) {
        ctx.stroke(new Path2D(fold));
      }
      for (let i = 0; i < 9; i++) box(ctx, 60 + i * 24, 322 - rnd() * 46, 14, 50, '#5ad1e6', 3);
      for (let i = 0; i < 9; i++) box(ctx, 418, 40 + i * 30, 36 + rnd() * 48, 11, i % 3 ? '#8a6ae0' : '#ff6fb1', 4);
    }
  });
}

/** A wall poster: a little rocket leaving a hill, in the office's own colours. */
export function posterTexture(): CanvasTexture {
  return canvas(512, 720, (ctx) => {
    box(ctx, 0, 0, 512, 720, '#f1e4c9');
    disc(ctx, 360, 190, 96, '#e3a62c');
    ctx.fillStyle = '#3c7a7d';
    ctx.beginPath();
    ctx.moveTo(0, 520);
    ctx.bezierCurveTo(150, 390, 320, 620, 512, 470);
    ctx.lineTo(512, 720);
    ctx.lineTo(0, 720);
    ctx.fill();
    ctx.fillStyle = '#285c5e';
    ctx.beginPath();
    ctx.moveTo(0, 640);
    ctx.bezierCurveTo(180, 540, 330, 700, 512, 610);
    ctx.lineTo(512, 720);
    ctx.lineTo(0, 720);
    ctx.fill();
    ctx.save();
    ctx.translate(220, 300);
    ctx.rotate(0.5);
    box(ctx, -34, -86, 68, 150, '#fbf7ee', 34);
    disc(ctx, 0, -34, 17, '#3c7a7d');
    ctx.fillStyle = '#c9543c';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 32, 20);
      ctx.lineTo(side * 62, 76);
      ctx.lineTo(side * 30, 60);
      ctx.fill();
    }
    disc(ctx, 0, 90, 22, '#e3a62c');
    disc(ctx, 0, 124, 13, '#e3872c');
    ctx.restore();
    const rnd = random(61);
    for (let i = 0; i < 26; i++) disc(ctx, rnd() * 512, rnd() * 330, 2 + rnd() * 3, '#c9932f');
  });
}

export type LogoKind = 'robot' | 'leaf' | 'smile';

/** Printed decoration on the mugs; transparent around the drawing. */
export function logoTexture(kind: LogoKind): CanvasTexture {
  return canvas(256, 192, (ctx) => {
    if (kind === 'robot') {
      box(ctx, 62, 46, 132, 108, '#f7f2e8', 36);
      box(ctx, 80, 70, 96, 62, '#20242c', 22);
      disc(ctx, 106, 100, 11, '#59e6ff');
      disc(ctx, 150, 100, 11, '#59e6ff');
      box(ctx, 123, 20, 10, 28, '#f7f2e8');
      disc(ctx, 128, 22, 12, '#f7f2e8');
    } else if (kind === 'leaf') {
      ctx.fillStyle = '#f4f7df';
      ctx.beginPath();
      ctx.moveTo(72, 150);
      ctx.bezierCurveTo(52, 70, 120, 28, 196, 40);
      ctx.bezierCurveTo(200, 118, 148, 170, 72, 150);
      ctx.fill();
      ctx.strokeStyle = '#6f9a35';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(66, 162);
      ctx.quadraticCurveTo(110, 110, 162, 72);
      ctx.stroke();
    } else {
      ctx.strokeStyle = ctx.fillStyle = '#3a2a12';
      disc(ctx, 98, 76, 14, '#3a2a12');
      disc(ctx, 158, 76, 14, '#3a2a12');
      ctx.lineWidth = 13;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(128, 98, 48, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    }
  });
}

/** Midrib and side veins, drawn across one leaf blade. */
export function leafTexture(): CanvasTexture {
  return canvas(256, 512, (ctx) => {
    box(ctx, 0, 0, 256, 512, '#d9dccb');
    const rnd = random(41);
    for (let i = 0; i < 900; i++) {
      disc(ctx, rnd() * 256, rnd() * 512, 4 + rnd() * 16, rnd() > 0.5 ? 'rgba(255,255,235,0.12)' : 'rgba(60,90,30,0.08)');
    }
    const edge = ctx.createLinearGradient(0, 0, 256, 0);
    edge.addColorStop(0, 'rgba(40,70,10,0.3)');
    edge.addColorStop(0.3, 'rgba(40,70,10,0)');
    edge.addColorStop(0.7, 'rgba(40,70,10,0)');
    edge.addColorStop(1, 'rgba(40,70,10,0.3)');
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, 256, 512);
    ctx.strokeStyle = 'rgba(255,255,225,0.9)';
    ctx.lineCap = 'round';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(128, 0);
    ctx.lineTo(128, 500);
    ctx.stroke();
    ctx.lineWidth = 4;
    for (let y = 30; y < 430; y += 58) {
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(128, y);
        ctx.quadraticCurveTo(128 + side * 56, y + 34, 128 + side * 122, y + 92);
        ctx.stroke();
      }
    }
  });
}

export function signTexture(text: string): CanvasTexture {
  return canvas(768, 192, (ctx) => {
    box(ctx, 0, 0, 768, 192, '#f6eedb');
    ctx.fillStyle = '#20242a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${text.length > 6 ? 82 : 104}px "Segoe UI", sans-serif`;
    ctx.fillText(text, 384, 102, 720);
  });
}

export function ganttTexture(): CanvasTexture {
  return canvas(768, 512, (ctx) => {
    box(ctx, 0, 0, 768, 512, '#f8f6f0');
    ctx.strokeStyle = '#d2cfc6';
    ctx.lineWidth = 3;
    for (let x = 60; x < 768; x += 88) {
      ctx.beginPath();
      ctx.moveTo(x, 40);
      ctx.lineTo(x, 480);
      ctx.stroke();
    }
    box(ctx, 40, 40, 700, 26, '#9aa3b2');
    const bars: [number, number, string][] = [
      [70, 240, '#3d86e0'],
      [180, 250, '#8a62d8'],
      [280, 190, '#f0b21f'],
      [420, 260, '#57b847'],
    ];
    bars.forEach(([x, w, color], i) => box(ctx, x, 110 + i * 90, w, 46, color, 10));
  });
}

export function pictureTexture(): CanvasTexture {
  return canvas(256, 208, (ctx) => {
    box(ctx, 0, 0, 256, 208, '#efe0c0');
    disc(ctx, 128, 92, 48, '#d98b3a');
    box(ctx, 30, 140, 196, 40, '#4f7a62');
  });
}

export interface Expression {
  eyes: 'style' | 'open' | 'arc' | 'closed' | 'sleepy' | 'worried' | 'wide';
  mouth: 'style' | 'smile' | 'laugh' | 'flat' | 'frown' | 'o';
  /** Where the eyes point, -1..1. */
  x: number;
  y: number;
}

export interface Face {
  texture: CanvasTexture;
  /** Redraws only when something visible changed. */
  draw: (expression: Expression) => void;
}

/** Glowing cyan eyes and mouth on the dark visor. */
export function faceTexture(style: FaceStyle): Face {
  const width = 512;
  const height = 384;
  let ctx: Ctx | null = null;
  let shown = '';
  const paint = ({ eyes, mouth, x: lookX, y: lookY }: Expression) => {
    if (!ctx) return;
    const c = ctx;
    box(c, 0, 0, width, height, '#05070c');
    c.save();
    c.strokeStyle = c.fillStyle = '#4ff0ff';
    c.shadowColor = '#19c8ff';
    c.shadowBlur = 26;
    c.lineCap = 'round';
    c.lineWidth = 30;
    const arc = (x: number, y: number) => {
      c.beginPath();
      c.arc(x, y + 22, 46, Math.PI * 1.13, Math.PI * 1.87);
      c.stroke();
    };
    const oval = (x: number, y: number, rx: number, ry: number) => {
      c.beginPath();
      c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      c.fill();
    };
    const line = (x1: number, y1: number, x2: number, y2: number) => {
      c.beginPath();
      c.moveTo(x1, y1);
      c.lineTo(x2, y2);
      c.stroke();
    };
    [150, 362].forEach((centre, i) => {
      const x = centre + lookX * 26;
      const y = 158 + lookY * 22;
      const kind = eyes === 'style' ? (style === 'happy' || style === 'laugh' || (style === 'wink' && i === 1) ? 'arc' : 'open') : eyes;
      if (kind === 'closed') line(x - 36, y + 2, x + 36, y + 2);
      else if (kind === 'arc') arc(x, y + 2);
      else if (kind === 'sleepy') oval(x, y + 20, 34, 16);
      else if (kind === 'wide') oval(x, y, 40, 56);
      else if (kind === 'worried') {
        oval(x, y + 10, 30, 36);
        c.lineWidth = 16;
        line(x - 34, y - 36 - (i ? 22 : 0), x + 34, y - 36 - (i ? 0 : 22));
        c.lineWidth = 30;
      } else oval(x, y, 34, 50);
    });
    c.lineWidth = 18;
    const kind = mouth === 'style' ? (style === 'laugh' ? 'laugh' : 'smile') : mouth;
    const mx = 256 + lookX * 10;
    c.beginPath();
    if (kind === 'laugh') {
      c.moveTo(mx - 52, 248);
      c.quadraticCurveTo(mx, 342, mx + 52, 248);
      c.closePath();
      c.fill();
    } else if (kind === 'o') {
      c.arc(mx, 275, 22, 0, Math.PI * 2);
      c.stroke();
    } else {
      const bend = kind === 'smile' ? 42 : kind === 'frown' ? -34 : 0;
      const base = kind === 'frown' ? 290 : 262;
      c.moveTo(mx - 44, base);
      c.quadraticCurveTo(mx, base + bend, mx + 44, base);
      c.stroke();
    }
    c.restore();
  };
  const texture = canvas(width, height, (context) => {
    ctx = context;
  });
  const draw = (expression: Expression) => {
    const key = `${expression.eyes} ${expression.mouth} ${expression.x.toFixed(1)} ${expression.y.toFixed(1)}`;
    if (key === shown) return;
    shown = key;
    paint(expression);
    texture.needsUpdate = true;
  };
  draw({ eyes: 'style', mouth: 'style', x: 0, y: 0 });
  return { texture, draw };
}
