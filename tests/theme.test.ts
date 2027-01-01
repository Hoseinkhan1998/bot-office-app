import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const UI = join('src', 'renderer', 'src', 'ui');
const read = (file: string): string => readFileSync(file, 'utf8');
const COLOR = /#[0-9a-f]{3,8}\b(?![\w-])|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|color-mix|hwb)\(|(?<=[:\s,(])(?:white|black|red|green|blue|gray|grey|orange|yellow|brown|beige|ivory)(?=[;\s,)}!])/gi;
/** Colours of the robots themselves, which are the same in every light. */
const ROBOTS = [/^const COLORS = .*$/m, /export (?:const|function) Face\b[\s\S]*?\n\}/];

describe('the colours of the interface', () => {
  const colors = read(join(UI, 'colors.css'));
  const names = (text: string): string[] => [...text.matchAll(/--([\w-]+):/g)].map((one) => one[1]!).sort();
  const [light, dark] = colors.split('@media (prefers-color-scheme: dark)') as [string, string];

  it('has every colour in both themes', () => {
    expect(names(dark)).toEqual(names(light));
  });

  /** The colour of a name in the dark, laid over `under` when it lets something through. */
  const value = (name: string): string => new RegExp(`--${name}: ([^;]+);`).exec(dark)![1]!;
  const rgb = (name: string, under?: string): number[] => {
    const text = value(name);
    if (text.startsWith('#')) return [1, 3, 5].map((at) => parseInt(text.slice(at, at + 2), 16));
    const [r, g, b, a] = [...text.matchAll(/[\d.]+/g)].map(Number) as [number, number, number, number];
    const below = under ? rgb(under) : [0, 0, 0];
    return [r, g, b].map((one, i) => (under ? one * (a / 100) + below[i]! * (1 - a / 100) : one));
  };
  const ratio = (one: number[], other: number[]): number => {
    const [high, low] = [one, other].map((color) => {
      const [r, g, b] = color.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }).sort((a, b) => b - a) as [number, number];
    return (high + 0.05) / (low + 0.05);
  };

  it('has neutral surfaces in the dark', () => {
    const surfaces = ['paper', 'raised', 'line', 'edge', 'ink', 'soft', 'hover', 'touch', 'touch-soft', 'chip', 'chip-ink', 'mark-still', 'faint', 'label', 'command', 'word', 'head', 'code', 'console', 'on-console',
      'tell', 'on-tell', 'on-dark', 'ground', 'edge-warm', 'tone-plain', 'tone-back', 'on-tone', 'tab', 'room', 'behind', 'unlit', 'bar'];
    expect(surfaces.filter((name) => { const color = rgb(name); return Math.max(...color) - Math.min(...color) > 3; })).toEqual([]);
    const inside = [...dark.matchAll(/--(?:shadow[\w-]*|arrow): ([^;]+(?:;utf8)?[^;]*);/g)].flatMap((one) => [...one[1]!.matchAll(/rgb\((\d+) (\d+) (\d+)|%23(\w\w)(\w\w)(\w\w)/g)]);
    expect(inside.length).toBeGreaterThan(6);
    for (const one of inside) { const color = one[1] ? one.slice(1, 4).map(Number) : one.slice(4, 7).map((part) => parseInt(part, 16)); expect(Math.max(...color) - Math.min(...color)).toBeLessThanOrEqual(3); }
  });

  it('can be read in the dark', () => {
    const pairs: [string, string[]][] = [
      ['ink', ['paper', 'raised', 'hover', 'chip', 'head', 'word', 'code', 'command', 'elsewhere', 'wash', 'amber-card', 'red-card', 'plus-wash', 'minus-wash']], ['soft', ['paper', 'raised', 'hover', 'code', 'ground', 'wash', 'amber-card', 'red-card']],
      ['accent', ['paper', 'raised', 'code', 'amber-card']], ['accent-dark', ['wash', 'paper']], ['on-fill', ['fill', 'fill-dark', 'red-fill']], ['amber', ['amber-wash', 'amber-card', 'paper', 'raised']],
      ['red', ['red-wash', 'red-card', 'paper', 'raised']], ['good', ['good-wash', 'paper', 'raised']], ['chip-ink', ['chip']], ['wash-soft', ['wash']], ['on-console', ['console']], ['on-tell', ['tell']],
      ['plus', ['plus-wash']], ['minus', ['minus-wash']], ...['key', 'text', 'number', 'name', 'comment'].map((one): [string, string[]] => [`syntax-${one}`, ['code']]), ['on-tone', ['tone-plain', 'tone-back', 'tone-always', 'tone-success', 'tone-failure']],
    ];
    const weak = pairs.flatMap(([text, grounds]) => grounds.map((ground) => [text, ground, ratio(rgb(text), rgb(ground))] as const));
    for (const touch of ['touch', 'touch-soft']) for (const under of ['paper', 'raised']) for (const text of ['ink', 'soft']) weak.push([text, `${touch} on ${under}`, ratio(rgb(text), rgb(touch, under))]);
    expect(weak.filter(([, , contrast]) => contrast < 4.5).map(([text, ground, contrast]) => `${text} on ${ground}: ${contrast.toFixed(2)}`)).toEqual([]);
    expect(ratio(rgb('edge'), rgb('raised'))).toBeGreaterThanOrEqual(3);
  });

  it('starts the window in the colour of its first page, and the popup of the extension wears the same black', () => {
    const unlit = [light, dark].map((block) => /--unlit: (#\w+)/.exec(block)![1]!);
    expect(read(join('src', 'main', 'theme.ts'))).toContain(`shouldUseDarkColors ? '${unlit[1]}' : '${unlit[0]}'`);
    const popup = read(join('extension', 'popup.css')).split('\n')[1]!;
    for (const [mine, theirs] of Object.entries({ paper: 'paper', raised: 'raised', line: 'line', ink: 'ink', soft: 'soft', accent: 'accent', fill: 'fill', wash: 'wash', red: 'red', 'red-fill': 'red-fill', 'red-line': 'red-line', 'fill-dark': 'fill-dark', hover: 'hover', edge: 'edge', amber: 'amber', 'amber-wash': 'amber-wash', 'amber-line': 'amber-line' })) expect(popup).toContain(`--${mine}: ${value(theirs)};`);
  });

  it('names no colour outside the list', () => {
    const found = [...readdirSync(UI).filter((file) => file !== 'colors.css').map((file) => join(UI, file)), join(UI, '..', 'App.tsx')].flatMap((file) => {
      const text = file.endsWith('.css') ? read(file).replace(/\/\*[\s\S]*?\*\//g, '') : ROBOTS.reduce((left, part) => left.replace(part, ''), read(file));
      return [...text.matchAll(COLOR)].map((one) => `${file}: ${text.slice(Math.max(0, one.index - 30), one.index + 20).replace(/\s+/g, ' ')}`);
    });
    expect(found).toEqual([]);
  });

  it('uses only colours that exist', () => {
    const known = new Set(names(light));
    const used = [...read(join(UI, 'ui.css')).matchAll(/var\(--([\w-]+)\)/g)].map((one) => one[1]!);
    // set by the drawing on each line
    expect(used.filter((name) => !known.has(name) && name !== 'tone')).toEqual([]);
  });
});
