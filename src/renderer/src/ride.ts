// The ride from one floor to another. The room is the same on every floor, so it is drawn once: a still picture of the old
// floor moves out, the edge of the slab after it, and the living office, which already has the new people, moves in. It
// only shows a change that has happened; the chat and the work never wait for it.
import type { RootState } from '@react-three/fiber';
import { Ride, wayTo } from '../../shared/office/floors';
import { NOWHERE } from '../../shared/engine-types';
import { light } from './scene/light';
import type { useOffice, View } from './store';

type Office = ReturnType<typeof useOffice.getState>;

/** The scene writes itself here when it stands. */
export const drawing: { get: (() => RootState) | null; /** Without a graphics chip a ride would only stutter. */ slow: boolean } = { get: null, slow: false };
/** The two things that only a ride shows, given by the component below the menu. */
export const shown: { still: HTMLCanvasElement | null; slab: HTMLElement | null } = { still: null, slab: null };

let ride: Ride | null = null;
let left = { id: '', index: 0 };
let frame = 0;
let last = 0;

const living = (): HTMLElement[] => {
  const stage = shown.still?.closest('.stage');
  const canvas = drawing.get?.().gl.domElement;
  const box = stage && [...stage.children].find((one) => canvas && one !== shown.still && one.contains(canvas));
  return [box, stage?.querySelector('.labels')].filter((one): one is HTMLElement => one instanceof HTMLElement);
};

function place(): void {
  const { still, slab } = shown;
  if (!ride || !still || !slab) return;
  const { clientHeight: high } = still.parentElement!, edge = slab.offsetHeight, way = high + edge;
  const at = ride.place * way;
  // what comes stands above while the old floor goes down, and below while it goes up
  const above = ride.place > 0 || (ride.place === 0 && ride.to > 0);
  still.style.transform = `translateY(${at}px)`;
  slab.style.transform = `translateY(${above ? at - edge : at + high}px)`;
  for (const one of living()) one.style.transform = `translateY(${at + (above ? -way : way)}px)`;
}

export function endRide(): void {
  if (!ride) return;
  ride = null;
  cancelAnimationFrame(frame);
  for (const one of living()) one.style.transform = '';
  const { still, slab } = shown;
  if (slab) slab.hidden = true;
  if (!still) return;
  still.hidden = true;
  // gives its memory back
  still.width = still.height = 0;
}

function tick(now: number): void {
  // the first pictures of a ride are never skipped, whatever else happens at that moment
  const passed = Math.min(0.04, (now - last) / 1000);
  last = now;
  if (!ride) return;
  const goes = ride.step(passed);
  place();
  if (goes) frame = requestAnimationFrame(tick); else endRide();
}

/** The old floor as it is on the screen at this moment. */
function picture(still: HTMLCanvasElement): boolean {
  const { advance, clock, gl } = drawing.get!();
  const { domElement: from } = gl;
  if (!from.width || !from.height) return false;
  // what was drawn is only there until the browser has shown it, so it is drawn once more
  advance(clock.elapsedTime);
  still.width = from.width;
  still.height = from.height;
  const c = still.getContext('2d', { alpha: false });
  c?.drawImage(from, 0, 0);
  return c !== null;
}

/** Called when another project is in front, before the scene hears of it. */
export function changeFloor(now: Office, before: Office, reduced: boolean): void {
  const from: View = before.state, to: View = now.state;
  const { still, slab } = shown;
  if (!still || !slab || !drawing.get || drawing.slow || reduced || !now.seen || !before.seen || now.flow || before.flow || document.hidden || from.home === NOWHERE || to.home === NOWHERE) return endRide();
  if (ride) {
    ride.turn(to.home === left.id ? 0 : wayTo(left, to.home, to.projects));
    return;
  }
  if (!picture(still)) return;
  left = { id: from.home, index: from.projects.findIndex((one) => one.id === from.home) };
  ride = new Ride(wayTo(left, to.home, to.projects));
  still.hidden = slab.hidden = false;
  // as dark as the room it lies between
  slab.style.filter = `brightness(${(0.42 + 0.58 * Math.min(1, light.dayLight.value.g)).toFixed(2)})`;
  place();
  last = performance.now();
  frame = requestAnimationFrame(tick);
}
export const riding = (): boolean => ride !== null;
/** What hides the office ends a ride at once. */
document.addEventListener('visibilitychange', () => { if (document.hidden) endRide(); });
