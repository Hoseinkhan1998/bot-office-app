// Whether the thing under the mouse is still the one that was decided on, from the first event of our own press on. A press
// changes things by itself: a browser turns a box before it says "click", and many pages add a mark to a link as it goes down.

export interface Pressed {
  tag: string; type: string; role: string; text: string; names: string; href: string; download: boolean;
  form: null | { action: string; method: string; role: string; button: string; fields: { name: string; type: string; value: string; hidden?: true }[] };
}

/** `turns`: which fields of the form this press itself turns, the box or the radio buttons of one group. The page uses it as text, so nothing from outside. */
export function still(before: Pressed, now: Pressed, turns: readonly number[]): boolean {
  const way = (href: string): string => { try { const url = new URL(href); return url.origin + url.pathname; } catch { return href; } };
  if ((['tag', 'type', 'role', 'text', 'names', 'download'] as const).some((key) => before[key] !== now[key])) return false;
  // what stands after "?" or "#" may change; a link that gets or loses its address is another thing
  if (!before.href !== !now.href || way(before.href) !== way(now.href)) return false;
  const a = before.form, b = now.form;
  if (!a || !b) return a === b;
  return a.action === b.action && a.method === b.method && a.role === b.role && a.button === b.button && a.fields.length === b.fields.length
    && a.fields.every((one, i) => { const other = b.fields[i]!; return one.name === other.name && one.type === other.type && (turns.includes(i) || (one.value === other.value && one.hidden === other.hidden)); });
}
