import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { folds, SHOWN } from '../src/shared/folds';

describe('a long message of the user', () => {
  it('is folded only when more than two lines would be hidden', () => {
    for (const lines of [0, 1, SHOWN, SHOWN + 1, SHOWN + 2]) expect(folds(lines * 24.5, 24.5), String(lines)).toBe(false);
    for (const lines of [SHOWN + 3, 200]) expect(folds(lines * 24.5, 24.5), String(lines)).toBe(true);
    expect(folds(500, NaN)).toBe(false);
  });
  it('shows as many lines as the style sheet does', () => {
    expect(readFileSync('src/renderer/src/ui/ui.css', 'utf8')).toContain(`max-height: ${SHOWN}lh`);
  });
});
