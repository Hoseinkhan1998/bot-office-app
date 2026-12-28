// Decides how often the office is drawn. Fast screens show up to 240 pictures a second, which nobody needs from robots at
// their desks and which cost two processor cores; so a fast screen shows every second or third one. While the user works in
// another program and only sees the office beside it, about 30 are enough. While the camera moves every picture is drawn. A window that is hidden or covered gets no turn from the browser, so nothing is drawn there.
import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { drawing } from '../ride';
import { live, useView } from '../view';

/** A picture is due after this many ms: 60 a second or a little more, whatever the screen can do evenly. */
const DUE = 12.6;
/** The same while another program has the keyboard: about 30 a second. */
const DUE_BESIDE = 26;
/** A picture that takes longer than this comes from a computer without a graphics chip. The chat matters more there. */
const SLOW = 90;
export const pace = { everyFrame: false };

const moving = (): boolean => {
  const { goal } = useView.getState();
  return (Object.keys(goal) as (keyof typeof goal)[]).some((key) => Math.abs(goal[key] - live.view[key]) > 1e-4);
};

export function Pace({ drawn }: { drawn: boolean }) {
  const get = useThree((state) => state.get);
  useEffect(() => {
    if (!drawn) return;
    let next = 0;
    let last = -Infinity;
    // what one picture takes, from the turn that drew it to the next one
    let took = 0;
    let drew = false;
    const tick = (now: number): void => {
      next = requestAnimationFrame(tick);
      // one slow picture says nothing, a few quick ones say that it is over, and a longer gap means that the window was away
      if (drew && now - last < 1000) took += (now - last - took) * (now - last < SLOW / 2 ? 0.5 : 0.1);
      drew = false;
      drawing.slow = took > SLOW;
      const due = took > SLOW ? took * 4 : document.hasFocus() ? DUE : DUE_BESIDE;
      if (now - last < due && !pace.everyFrame && !moving()) return;
      drew = true;
      // after a pause the clock goes on from where it stood
      const { clock, advance } = get();
      const passed = Number.isFinite(last) ? (now - last) / 1000 : 0;
      last = now;
      advance(clock.elapsedTime + passed);
    };
    next = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(next);
  }, [drawn, get]);
  return null;
}
