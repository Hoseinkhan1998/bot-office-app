// The one clock of the window: the wall clock, the clocks on the screens and the light outside all read it.
let shift = 0;

/** This moment, in the computer's own time. */
export const now = (): number => Date.now() + shift;

/** For check scripts only: another time that goes on from there; null is the real one again. Main offers it in no finished app. */
export function pretend(time: string | null): void {
  shift = time ? new Date(time).getTime() - Date.now() : 0;
}

const given = new URLSearchParams(location.search).get('time');
if (given) pretend(given);
