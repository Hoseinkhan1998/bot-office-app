import { describe, expect, it } from 'vitest';
import { columns, LEAST, type Columns } from '../src/shared/columns';

const NONE = { list: null, talk: null, browser: null };
const at = (width: number, chat: 'closed' | 'beside' | 'full', browser: boolean, more: { folded?: boolean; sizes?: Partial<Record<'list' | 'talk' | 'browser', number>> } = {}): Columns =>
  columns(width, { chat, browser, folded: more.folded ?? false, sizes: { ...NONE, ...more.sizes } });
const shown = (one: Columns): string => (['list', 'talk', 'office', 'browser'] as const).filter((which) => one[which] > 0).join(' ');

describe('columns', () => {
  it('has the arrangement of the page for each state', () => {
    expect(shown(at(1600, 'full', true))).toBe('list talk browser');
    expect(shown(at(1600, 'full', false))).toBe('list talk');
    expect(shown(at(1600, 'beside', true))).toBe('talk office browser');
    expect(shown(at(1600, 'beside', false))).toBe('talk office');
    expect(shown(at(1600, 'closed', true))).toBe('office browser');
    expect(shown(at(1600, 'closed', false))).toBe('office');
  });

  it('gives up the list first, then the office, and the talk last', () => {
    expect(shown(at(960, 'full', true))).toBe('talk browser');
    expect(at(960, 'full', true).roomy).toBe(false);
    expect(shown(at(1159, 'beside', true))).toBe('talk browser');
    expect(at(1159, 'beside', true).covers).toBe('office');
    expect(shown(at(880, 'beside', true))).toBe('talk browser');
    expect(at(700, 'beside', true)).toMatchObject({ browser: 700, talk: 0, covers: 'talk' });
    expect(at(700, 'closed', true)).toMatchObject({ browser: 700, covers: 'office' });
  });

  it('lets the browser fill the window over every arrangement', () => {
    for (const chat of ['closed', 'beside', 'full'] as const) {
      const one = columns(1600, { chat, browser: true, folded: false, sizes: NONE, whole: true });
      expect(shown(one)).toBe('browser');
      expect(one).toMatchObject({ browser: 1600, edges: {}, covers: chat === 'closed' ? 'office' : 'talk' });
      // nothing to fill it with
      expect(columns(1600, { chat, browser: false, folded: false, sizes: NONE, whole: true })).toEqual(at(1600, chat, false));
    }
  });

  it('fills every window exactly and never makes a column too narrow, whatever was dragged', () => {
    const wild = [{}, { list: 5000, talk: 5000, browser: 5000 }, { list: 1, talk: 1, browser: 1 }, { browser: 5000 }, { talk: 5000 }];
    for (let width = 780; width <= 3840; width += 7) for (const chat of ['closed', 'beside', 'full'] as const) for (const browser of [true, false]) for (const folded of [true, false]) for (const sizes of wild) {
      const one = at(width, chat, browser, { folded, sizes });
      expect(one.list + one.talk + one.office + one.browser).toBe(width);
      for (const which of ['list', 'talk', 'office', 'browser'] as const) if (one[which]) expect(one[which]).toBeGreaterThanOrEqual(LEAST[which]);
      for (const edge of Object.values(one.edges)) { expect(edge.value).toBeGreaterThanOrEqual(edge.min); expect(edge.value).toBeLessThanOrEqual(edge.max); }
    }
  });

  it('keeps what was dragged as long as there is room', () => {
    expect(at(1800, 'beside', true, { sizes: { talk: 450, browser: 700 } })).toMatchObject({ talk: 450, browser: 700, office: 650 });
    expect(at(1800, 'full', true, { sizes: { list: 300, browser: 700 } })).toMatchObject({ list: 300, browser: 700, talk: 800 });
    expect(at(1800, 'full', true, { folded: true })).toMatchObject({ list: 0, roomy: true });
  });
});
