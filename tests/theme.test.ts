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
    expect(names(dark)).toEqual(names(light).filter((name) => name !== 'unlit'));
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
