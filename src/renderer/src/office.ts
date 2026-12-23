// The one office: its demo source and the world that acts it out.
import { DemoSource } from '../../shared/office/demo';
import { World } from '../../shared/office/world';

const query = matchMedia('(prefers-reduced-motion: reduce)');
const seed = (Date.now() % 100000) + 1;

export const source = new DemoSource(seed);
export const world = new World(source, { seed, reduced: query.matches });
query.addEventListener('change', () => (world.reduced = query.matches));

export const runtime = {
  /** Set by test scripts, which then move time on by hand. */
  paused: false,
  advance(seconds: number) {
    source.tick(seconds);
    world.step(seconds);
  },
};
