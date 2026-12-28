// The one office: where its robots come from and the world that acts it out.
import { changeFloor, endRide } from './ride';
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
live.follow(useOffice.getState().state, useOffice.getState().state.home);

export const source = demo ?? live;
export const world = new World(source, { seed, reduced: query.matches });
// what really passed from one person to another flies through the room; the work itself never waits for it
export const flights = new Flights(world);
// before the scene is told that its people changed: those of another project sit there already, and nobody walks out for it
if (!demo) useOffice.subscribe((now, before) => {
  if (now.state === before.state) return;
  const moved = now.state.home !== before.state.home;
  if (moved) changeFloor(now, before, world.reduced);
  live.follow(now.state, now.state.home);
  if (moved) { flights.clear(); world.swap(); }
});
if (demo) demo.onPassed = (passed) => flights.send(passed);
else engine.subscribe((event) => {
  const { state } = useOffice.getState();
  if (state.conversations.find((one) => one.id === event.conversationId)?.projectId !== state.home) return;
  const passed = passedBy(event);
  if (passed) flights.send(passed);
});
useOffice.subscribe((now, before) => {
  world.calm = now.flow || !now.seen;
  if (world.calm) endRide();
  if (now.flow !== before.flow || now.seen !== before.seen) flights.watch(demo !== null || (now.seen && !now.flow));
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
