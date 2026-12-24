// The one office: where its robots come from and the world that acts it out.
import { DemoSource } from '../../shared/office/demo';
import { Flights, passedBy } from '../../shared/office/flight';
import { LiveSource } from '../../shared/office/live';
import { World } from '../../shared/office/world';
import { engine, useOffice } from './store';

const query = matchMedia('(prefers-reduced-motion: reduce)');
const seed = (Date.now() % 100000) + 1;

/** Only behind a developer switch; its label is always on screen. */
export const demo = new URLSearchParams(location.search).has('demo') ? new DemoSource(seed) : null;
const live = new LiveSource();
live.follow(useOffice.getState().state);
useOffice.subscribe((now, before) => { if (now.state !== before.state) live.follow(now.state); });

export const source = demo ?? live;
export const world = new World(source, { seed, reduced: query.matches });
// what really passed from one person to another flies through the room; the work itself never waits for it
export const flights = new Flights(world);
if (demo) demo.onPassed = (passed) => flights.send(passed);
else engine.subscribe((event) => { const passed = passedBy(event); if (passed) flights.send(passed); });
useOffice.subscribe((now, before) => {
  world.calm = now.flow || now.browser;
  if (now.flow !== before.flow || now.browser !== before.browser || now.chat !== before.chat) flights.watch(demo !== null || !(now.flow || now.browser || now.chat === 'full'));
});
query.addEventListener('change', () => (world.reduced = query.matches));

export const runtime = {
  /** Set by test scripts, which then move time on by hand. */
  paused: false,
  advance(seconds: number) {
    source.tick(seconds);
    world.step(seconds);
    flights.step(seconds);
  },
};
