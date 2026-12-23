// Every surface picture is drawn here with the 2D canvas, so the app ships no third-party images.
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import type { FaceStyle } from '../../shared/robots';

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
        const hue = 21 + rnd() * 6;
        const light = 31 + rnd() * 12;
        box(ctx, i * width, y, width, length, `hsl(${hue} 50% ${light}%)`);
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

export function rugTexture(): CanvasTexture {
  return canvas(1024, 1024, (ctx) => {
    box(ctx, 0, 0, 1024, 1024, '#eee2ca');
    const swirl = (color: string, width: number, points: number[]) => {
      const [x0, y0, x1, y1, x2, y2, x3, y3] = points as [number, number, number, number, number, number, number, number];
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.bezierCurveTo(x1, y1, x2, y2, x3, y3);
      ctx.stroke();
    };
    swirl('#6f8f86', 62, [-40, 640, 220, 520, 300, 800, 430, 1060]);
    swirl('#d9a62e', 80, [190, 1060, 250, 760, 470, 700, 660, 560]);
    swirl('#6f8f86', 54, [380, 1060, 470, 840, 760, 800, 1060, 500]);
    swirl('#d9a62e', 48, [1060, 400, 860, 420, 800, 250, 640, -40]);
    swirl('#8ba59b', 42, [-40, 330, 200, 360, 330, 230, 330, -40]);
    const rnd = random(3);
    for (let i = 0; i < 26000; i++) {
      disc(ctx, rnd() * 1024, rnd() * 1024, 1 + rnd() * 2.2, rnd() > 0.5 ? 'rgba(255,250,238,0.35)' : 'rgba(120,95,60,0.16)');
    }
  });
}

/** Rooftops and tree crowns seen through the windows. Only rows 250-800 are on screen. */
export function cityTexture(): CanvasTexture {
  return canvas(2048, 1024, (ctx) => {
    const sky = ctx.createLinearGradient(0, 0, 0, 640);
    sky.addColorStop(0, '#9cc6ee');
    sky.addColorStop(1, '#f7eee0');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 2048, 1024);
    const rnd = random(19);
    for (let i = 0; i < 150; i++) {
      disc(ctx, (Math.floor(rnd() * 9) * 240 + rnd() * 150) % 2048, 150 + rnd() * 110, 16 + rnd() * 36, 'rgba(255,255,255,0.4)');
    }
    const rows: { top: number; spread: number; colors: string[]; haze: number }[] = [
      { top: 450, spread: 180, colors: ['#8ea6c2', '#a3b7cc', '#98a9c6'], haze: 0.28 },
      { top: 560, spread: 140, colors: ['#c59683', '#d9bea4', '#b58678', '#cfc0ae'], haze: 0.14 },
      { top: 670, spread: 130, colors: ['#ad6a55', '#d3a983', '#96665a', '#e3cdae'], haze: 0 },
    ];
    for (const { top, spread, colors, haze } of rows) {
      for (let x = -40; x < 2048; ) {
        const w = 55 + rnd() * 95;
        const y = top + (rnd() - 0.5) * spread;
        const roof = 16 + rnd() * 30;
        box(ctx, x, y, w, 1024 - y, colors[Math.floor(rnd() * colors.length)]!);
        ctx.fillStyle = '#66606c';
        ctx.beginPath();
        ctx.moveTo(x - 4, y);
        ctx.lineTo(x + 14, y - roof);
        ctx.lineTo(x + w - 14, y - roof);
        ctx.lineTo(x + w + 4, y);
        ctx.fill();
        for (let c = 0; c < 2; c++) box(ctx, x + 14 + rnd() * (w - 34), y - roof - 14, 9, 16, '#8a5b4c');
        if (rnd() > 0.85) box(ctx, x + w * 0.35, y - roof - 90, w * 0.24, 92, '#8494ad', 4);
        for (let wy = y + 14; wy < y + 190; wy += 27) {
          for (let wx = x + 9; wx < x + w - 12; wx += 19) {
            box(ctx, wx - 2, wy - 2, 12, 19, '#efe3d0');
            box(ctx, wx, wy, 8, 15, rnd() > 0.82 ? '#ffe2a0' : '#5d6e87');
          }
        }
        x += w + rnd() * 10;
      }
      box(ctx, 0, 0, 2048, 1024, `rgba(236,232,226,${haze})`);
    }
    const crowns: [number, number, number][] = [];
    for (let i = 0; i < 26; i++) crowns.push([i * 84 + rnd() * 50, 750 + rnd() * 130 - (i % 3 === 0 ? 90 : 0), 55 + rnd() * 70]);
    for (const [cx, cy, r] of crowns) {
      disc(ctx, cx, cy + r * 0.35, r * 0.85, '#5d7d34');
      for (let i = 0; i < 230; i++) {
        const angle = rnd() * Math.PI * 2;
        const reach = Math.sqrt(rnd()) * r;
        const up = -Math.sin(angle) * reach;
        const light = 36 + (up / r) * 18 + rnd() * 16;
        disc(ctx, cx + Math.cos(angle) * reach, cy - up, 4 + rnd() * 7, `hsl(${66 + rnd() * 40} ${44 + rnd() * 22}% ${light}%)`);
      }
    }
    box(ctx, 0, 0, 2048, 1024, 'rgba(255,244,222,0.1)');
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
      box(ctx, 0, 0, 512, 348, '#121a3a');
      const nodes: [number, number][] = [];
      while (nodes.length < 46) {
        const x = 70 + rnd() * 270;
        const y = 40 + rnd() * 200;
        if (((x - 205) / 140) ** 2 + ((y - 135) / 100) ** 2 < 1) nodes.push([x, y]);
      }
      ctx.strokeStyle = 'rgba(120,190,255,0.75)';
      ctx.lineWidth = 2;
      for (const [x, y] of nodes) {
        for (const [ox, oy] of nodes) {
          if (Math.hypot(x - ox, y - oy) < 62) {
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(ox, oy);
            ctx.stroke();
          }
        }
        disc(ctx, x, y, 5, '#bfeaff');
      }
      for (let i = 0; i < 9; i++) box(ctx, 60 + i * 24, 320 - rnd() * 60, 14, 60, '#5ad1e6', 3);
      for (let i = 0; i < 10; i++) box(ctx, 370, 40 + i * 28, 60 + rnd() * 70, 12, i % 3 ? '#8a6ae0' : '#ff6fb1', 4);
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

export interface Face {
  texture: CanvasTexture;
  draw: (blink: boolean) => void;
}

/** Glowing cyan eyes and mouth on the dark visor. */
export function faceTexture(style: FaceStyle): Face {
  const width = 512;
  const height = 384;
  let ctx: Ctx | null = null;
  const draw = (blink: boolean) => {
    if (!ctx) return;
    box(ctx, 0, 0, width, height, '#05070c');
    ctx.save();
    ctx.strokeStyle = ctx.fillStyle = '#4ff0ff';
    ctx.shadowColor = '#19c8ff';
    ctx.shadowBlur = 26;
    ctx.lineCap = 'round';
    ctx.lineWidth = 30;
    const c = ctx;
    const arc = (x: number, y: number) => {
      c.beginPath();
      c.arc(x, y + 22, 46, Math.PI * 1.13, Math.PI * 1.87);
      c.stroke();
    };
    const eye = (x: number, y: number) => {
      c.beginPath();
      c.ellipse(x, y, 34, 50, 0, 0, Math.PI * 2);
      c.fill();
    };
    const line = (x: number, y: number) => {
      c.beginPath();
      c.moveTo(x - 36, y);
      c.lineTo(x + 36, y);
      c.stroke();
    };
    [150, 362].forEach((x, i) => {
      if (blink) line(x, 160);
      else if (style === 'happy' || style === 'laugh' || (style === 'wink' && i === 1)) arc(x, 160);
      else eye(x, 158);
    });
    ctx.lineWidth = 18;
    ctx.beginPath();
    if (style === 'laugh') {
      ctx.moveTo(204, 248);
      ctx.quadraticCurveTo(256, 342, 308, 248);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.moveTo(212, 260);
      ctx.quadraticCurveTo(256, 302, 300, 260);
      ctx.stroke();
    }
    ctx.restore();
  };
  const texture = canvas(width, height, (context) => {
    ctx = context;
  });
  draw(false);
  return { texture, draw };
}
