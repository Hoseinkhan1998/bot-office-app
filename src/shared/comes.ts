// Whether the tab an employee works in comes to the front by itself. The browser of the office and the extension in Chrome ask the same.

/** So long the user has to leave the browser alone first. */
export const QUIET = 20_000;

export interface Around {
  /** The browser can be seen and nobody sits in it; a closed one stays closed. */
  open: boolean;
  /** It is in front already. */
  front: boolean;
  /** Milliseconds since the user clicked, typed or scrolled there. */
  quiet: number;
  /** A page is in the hands of the user, or a field is half filled. */
  busy: boolean;
  /** The user went to another tab during this piece of work. */
  left: boolean;
  /** Another employee works in the tab in front. */
  other: boolean;
}
export const comes = ({ open, front, quiet, busy, left, other }: Around): boolean => open && !front && quiet >= QUIET && !busy && !left && !other;
