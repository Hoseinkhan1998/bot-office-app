// What the drawn lines mean, as sentences.
import type { Route } from '../../../shared/engine-types';
import { number, type Words } from '../text';

export const join = (names: string[], text: Words): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(text.comma)} ${text.and} ${names.at(-1)}`);

/** The whole drawing as sentences, in the order work moves. */
export function meaningOf(routes: Route[], name: (id: string) => string, text: Words): string[] {
  const said: string[] = [];
  const mine = routes.filter((one) => one.from === 'pm');
  const names = (some: Route[]): string => join(some.map((one) => name(one.to)), text);
  const together = mine.filter((one) => one.together);
  const single = mine.filter((one) => !one.together || together.length < 2);
  if (together.length > 1) said.push(text.meansTogether(names(together)));
  if (single.length) said.push(text.meansGives(names(single), single.length > 1));
  const asked = mine.filter((one) => one.approval);
  if (asked.length) said.push(text.meansAsked(names(asked)));
  for (const line of routes.filter((one) => one.from !== 'pm').sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'pass' ? -1 : 1))) {
    const [from, to] = [name(line.from), name(line.to)];
    said.push([line.kind === 'assign' ? text.meansHelps(from, to) : text.meansPasses[line.when](from, to), line.approval && text.meansYes, line.retry !== null && text.meansLimit(number(line.retry))].filter(Boolean).join(' '));
  }
  if (routes.some((one) => one.kind === 'pass')) said.push(text.meansEnd);
  return said;
}
