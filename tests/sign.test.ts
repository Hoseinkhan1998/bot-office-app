import { describe, expect, it } from 'vitest';
import { plain, write } from '../src/shared/office/sign';

/** Every sign as wide as six tenths of its height. */
const measure = (text: string, size: number): number => [...new Intl.Segmenter().segment(text)].length * size * 0.6;
const sizes = { one: 100, two: 70, least: 40 };
const on = (name: string) => write(name, measure, 600, sizes);

describe('the sign of an office', () => {
  it('writes a short name large in one line and a longer one in two', () => {
    expect(on('shop')).toEqual({ lines: ['shop'], size: 100, cut: false });
    expect(on('a')).toEqual({ lines: ['a'], size: 100, cut: false });
    expect(on('فروشگاه چای')).toMatchObject({ lines: ['فروشگاه چای'], size: 90 });
    expect(on('my very own tea shop')).toMatchObject({ lines: ['my very', 'own tea shop'], size: 70 });
    expect(on('tea-shop_website.next')).toMatchObject({ lines: ['tea-shop_', 'website.next'], cut: false });
  });

  it('never has more than two lines, stays inside and says when something is missing', () => {
    for (const name of ['word '.repeat(60), 'x'.repeat(300), 'خیلی دراز '.repeat(30), '👩‍👩‍👧‍👦'.repeat(80), `short ${'y'.repeat(200)}`]) {
      const { lines, size, cut } = on(name);
      expect(lines).toHaveLength(2);
      expect(size).toBe(40);
      expect(cut).toBe(true);
      expect(lines[1]!.endsWith('…')).toBe(true);
      for (const line of lines) expect(measure(line, size)).toBeLessThanOrEqual(600);
    }
    // a family is one sign and is never cut in the middle
    expect(on('👩‍👩‍👧‍👦'.repeat(80)).lines[1]!.replace(/👩‍👩‍👧‍👦/gu, '')).toBe('…');
  });

  it('takes a name as it is: no markup, no breaks, no hidden turns of direction', () => {
    expect(on('<b>&amp;</b>').lines.join('')).toBe('<b>&amp;</b>');
    expect(plain(' a\n\tb \u202ec\u2066 ')).toBe('a b c');
    // the joiners of Persian words and of emoji stay
    expect(plain('نیم‌فاصله')).toBe('نیم‌فاصله');
    expect(on('   ').lines).toEqual(['…']);
  });
});
