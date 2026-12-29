// The order of the list of chats: forks lie under the chat they came from, families stand together.
import type { Conversation } from './engine-types';

/** Deeper than this the indent no longer grows. */
export const DEEPEST = 3;

export interface Placed {
  chat: Conversation;
  /** 0 for a chat of its own; 1 for its forks, and so on. */
  depth: number;
  /** Only there to show where a fork that was found belongs. */
  soft?: true;
}
/** A chat with all that lies under it, in the order in which they are shown. */
export type Family = Placed[];

/** Where a chat lies now, whether or not that one can be seen. */
export const aboveOf = (one: Conversation): string | undefined => (one.out ? undefined : one.under);

/** All that lies under this chat, at any depth. */
export function below(id: string, all: Conversation[]): Conversation[] {
  const found: Conversation[] = [];
  const look = (at: string): void => { for (const one of all) if (aboveOf(one) === at && one.id !== id && !found.includes(one)) { found.push(one); look(one.id); } };
  look(id);
  return found;
}

/** When the CEO last wrote there. Only that moves a chat in the list, so nothing jumps while people work. */
export const askedIn = (one: Conversation | undefined): number => one?.askedAt ?? one?.createdAt ?? 0;

/**
 * The families of those in `shown`, the one the CEO wrote in last first, and before them the pinned ones in the order of their pins.
 * Whoever lies under a chat that is not shown moves up to the next one above that is. `all` knows also those that are not shown;
 * with `soft` the chats above are shown too, so that one sees where a fork belongs.
 */
export function families(shown: Conversation[], all: Conversation[], soft = false): { pinned: Family[]; rest: Family[] } {
  const known = new Map(all.map((one) => [one.id, one]));
  const here = new Map<string, Placed>(shown.map((chat) => [chat.id, { chat, depth: 0 }]));
  if (soft) for (const one of shown) for (let up = known.get(aboveOf(one) ?? ''); up; up = known.get(aboveOf(up) ?? '')) if (!here.has(up.id)) here.set(up.id, { chat: up, depth: 0, soft: true });
  const under = new Map<string | null, Placed[]>();
  for (const one of here.values()) {
    let up = one.chat.pinned ? undefined : aboveOf(one.chat);
    while (up !== undefined && !here.has(up)) { const next = known.get(up); up = next && aboveOf(next); }
    under.set(up ?? null, [...(under.get(up ?? null) ?? []), one]);
  }
  const gather = (one: Placed, depth: number): Family => [{ ...one, depth }, ...(under.get(one.chat.id) ?? []).toSorted((a, b) => (a.chat.createdAt - b.chat.createdAt)).flatMap((next) => gather(next, depth + 1))];
  const last = (family: Family): number => Math.max(...family.map(({ chat }) => askedIn(chat)));
  const roots = (under.get(null) ?? []).map((one) => gather(one, 0));
  return {
    pinned: roots.filter(([first]) => first!.chat.pinned).toSorted(([a], [b]) => a!.chat.pinned! - b!.chat.pinned!),
    rest: roots.filter(([first]) => !first!.chat.pinned).toSorted((a, b) => last(b) - last(a)),
  };
}
