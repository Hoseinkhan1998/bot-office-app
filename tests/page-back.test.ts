// When a page goes back by itself from the hands of the user, and when it never does.
import { describe, expect, it } from 'vitest';
import { differs, DONE, goesBack, LOOK, MOST_RETURNS, PASSED, placeOf, type Known } from '../src/engine/page-back';

const known = (more: Partial<Known>): Known => ({ why: 'asked', returns: 0, quiet: LOOK, did: true, loading: false, moved: false, changed: false, gone: false, chosen: false, open: false, half: false, ...more });
const back = (more: Partial<Known>): boolean => goesBack(known(more));

describe('a page in the hands of the user', () => {
  it('goes back when the thing is done and it is quiet', () => {
    for (const why of ['secret', 'captcha'] as const) for (const how of [{ gone: true }, { moved: true }]) {
      expect(back({ why, ...how, quiet: DONE })).toBe(true);
      expect(back({ why, ...how, quiet: DONE - 1 })).toBe(false);
    }
    for (const why of ['secret', 'captcha'] as const) expect(back({ why, quiet: 10 * LOOK })).toBe(false);
    expect(back({ why: 'upload', chosen: true, quiet: DONE })).toBe(true);
    expect(back({ why: 'upload', quiet: 10 * LOOK })).toBe(false);
  });
  it('what was asked in words is done when the user did something and the page went on, or after a longer quiet', () => {
    expect(back({ moved: true, quiet: DONE })).toBe(true);
    expect(back({ changed: true, quiet: DONE })).toBe(true);
    expect(back({ quiet: LOOK - 1 })).toBe(false);
    expect(back({ quiet: LOOK })).toBe(true);
    // nobody was there yet
    expect(back({ did: false, moved: true, changed: true, quiet: 10 * LOOK })).toBe(false);
  });
  it('waits longer when the next page wants a code', () => {
    expect(back({ why: 'secret', moved: true, open: true, quiet: DONE })).toBe(false);
    expect(back({ why: 'secret', moved: true, open: true, quiet: LOOK })).toBe(true);
    expect(back({ moved: true, open: true, quiet: DONE })).toBe(false);
  });
  it('never with something in a field for a password or a code, and never while it loads', () => {
    for (const why of ['touch', 'secret', 'captcha', 'upload', 'asked'] as const) for (const more of [{ half: true }, { loading: true }]) expect(back({ why, ...more, gone: true, moved: true, chosen: true, quiet: 10 * LOOK })).toBe(false);
  });
  it('after a click in passing it goes back soon, as often as that happens', () => {
    expect(back({ why: 'touch', quiet: PASSED })).toBe(true);
    expect(back({ why: 'touch', quiet: PASSED - 1 })).toBe(false);
    expect(back({ why: 'touch', quiet: PASSED, returns: 9 })).toBe(true);
  });
  it('stays when the user paused or took it', () => { expect(back({ why: 'kept', gone: true, moved: true, chosen: true, quiet: 10 * LOOK })).toBe(false); });
  it('goes back at most twice for the same reason', () => {
    expect(back({ moved: true, returns: MOST_RETURNS - 1 })).toBe(true);
    for (const why of ['secret', 'captcha', 'upload', 'asked'] as const) expect(back({ why, gone: true, moved: true, chosen: true, returns: MOST_RETURNS, quiet: 10 * LOOK })).toBe(false);
  });
});

it('a clear change is half of the page, and not one word', () => {
  expect(differs([1, 2, 3, 4], [1, 2, 3, 4, 5])).toBe(false);
  expect(differs([1, 2, 3, 4], [1, 7, 8, 9])).toBe(true);
  expect(differs([], [])).toBe(false);
  expect(placeOf('https://a.example/x?y#z')).toBe('https://a.example/x?y');
});
