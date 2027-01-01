// When the tab of an employee comes to the front by itself.
import { describe, expect, it } from 'vitest';
import { comes, QUIET, type Around } from '../src/shared/comes';

const free: Around = { open: true, front: false, quiet: QUIET, busy: false, left: false, other: false };
describe('the tab an employee works in', () => {
  it('comes when the browser is open and the user is quiet', () => { expect(comes(free)).toBe(true); expect(comes({ ...free, quiet: Infinity })).toBe(true); });
  it.each<[string, Partial<Around>]>([
    ['the browser is closed', { open: false }], ['it is there already', { front: true }], ['the user was just busy there', { quiet: QUIET - 1 }], ['a page or a field is in their hands', { busy: true }],
    ['the user went elsewhere during this work', { left: true }], ['a colleague works in front', { other: true }],
  ])('stays where it is when %s', (_why, more) => expect(comes({ ...free, ...more })).toBe(false));
});
