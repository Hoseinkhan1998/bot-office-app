/** So many lines of a long message are shown. The style sheet has the same number (`.me > p[data-folded]`). */
export const SHOWN = 10;
/** Fewer hidden lines than this are not worth a button. */
const WORTH = 3;

/** Whether a text of this height is folded, for lines of that height. */
export function folds(height: number, line: number): boolean {
  return line > 0 && Math.round(height / line) >= SHOWN + WORTH;
}
