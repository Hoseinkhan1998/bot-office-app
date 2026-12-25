/** Angles of the wall clock's hands, in radians clockwise from twelve. */
export function handAngles(time: { getHours: () => number; getMinutes: () => number; getSeconds: () => number }) {
  const second = time.getSeconds();
  const minute = time.getMinutes() + second / 60;
  const hour = (time.getHours() % 12) + minute / 60;
  return {
    hour: (hour / 12) * Math.PI * 2,
    minute: (minute / 60) * Math.PI * 2,
    // whole seconds only: the hand moves in small ticks
    second: (second / 60) * Math.PI * 2,
  };
}
