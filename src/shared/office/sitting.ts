// How a body gets from a seat onto its feet and back, shared by the world (which moves
// it) and the skeleton (which bends it). Lengths are in the robot's own units.

/** Hips this far in front of the seat stand right above the feet that were on the floor. */
export const RISE = 0.25;
/** From there one step forward before there is room to turn round. */
export const CLEAR = 0.3;

const clamp = (p: number) => Math.max(0, Math.min(1, p));
const ease = (p: number) => p * p * (3 - 2 * p);

/** How far the hips have come forward: 0 on the seat, 1 above the feet. `sit` goes from 1 to 0. */
export const forwardOf = (sit: number) => ease(clamp((1 - sit) / 0.8));
/** How far they are still down: the weight comes forward first, then up. */
export const downOf = (sit: number) => 1 - ease(clamp((1 - sit - 0.2) / 0.8));
/** How far the body leans over its feet meanwhile. */
export const leanOf = (sit: number) => Math.sin(Math.PI * clamp((1 - sit) * 1.05)) ** 1.3;
