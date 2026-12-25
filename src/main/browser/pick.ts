// Runs in an isolated world of the page: it sees the same elements, but nothing the page's own scripts changed.
// It only answers "what is at this point"; that a person clicked there is known from the window, never from the page.
import { MOST_TEXT, seen } from '../../shared/page-item';

export interface Found { rect: { x: number; y: number; width: number; height: number }; selector: string; text: string }

/** What every script here needs to know about elements. Like the scripts themselves it may use nothing from outside. */
export function helpers() {
  /** A page and its forms answer to names: <img name="URL"> or <input name="closest"> would take the place of the real thing. This asks the real one. */
  const safe = <T extends object>(one: T): T => (!(one instanceof Document || one instanceof HTMLFormElement) ? one : new Proxy({} as T, { get: (_none, name) => {
    for (let type = Object.getPrototypeOf(one) as object | null; type; type = Object.getPrototypeOf(type) as object | null) {
      const found = Object.getOwnPropertyDescriptor(type, name);
      if (found) return found.get ? found.get.call(one) as unknown : typeof found.value === 'function' ? (found.value as (...all: unknown[]) => unknown).bind(one) : found.value as unknown;
    }
    return undefined;
  } }));
  const document = safe(globalThis.document);
  // a form with a field named "parentElement" would answer with that field, so the real getters are asked
  const get = (type: { prototype: object }, name: string) => { const { get: read } = Object.getOwnPropertyDescriptor(type.prototype, name)!; return (one: unknown) => read!.call(one) as unknown; };
  const parent = get(Node, 'parentElement') as (one: Element) => Element | null;
  const root = get(Element, 'shadowRoot') as (one: Element) => ShadowRoot | null;
  const tagOf = get(Element, 'localName') as (one: Element) => string;
  const children = get(Element, 'children') as (one: Element) => HTMLCollection;
  const attribute = (one: Element, name: string): string => Element.prototype.getAttribute.call(one, name) ?? '';
  const box = (one: Element): DOMRect => Element.prototype.getBoundingClientRect.call(one);
  const only = (selector: string, one: Element, scope: ParentNode): boolean => { try { const all = scope.querySelectorAll(selector); return all.length === 1 && all[0] === one; } catch { return false; } };
  const short = (text: string): boolean => text.length > 0 && text.length <= 60;
  const name = (one: Element, scope: ParentNode): string => {
    const id = attribute(one, 'id');
    if (short(id) && only(`#${CSS.escape(id)}`, one, scope)) return `#${CSS.escape(id)}`;
    const test = attribute(one, 'data-testid');
    if (short(test) && only(`[data-testid="${CSS.escape(test)}"]`, one, scope)) return `[data-testid="${CSS.escape(test)}"]`;
    const classes = attribute(one, 'class').split(/\s+/).filter((word) => short(word) && !/[:[\]/]/.test(word)).slice(0, 2);
    return tagOf(one) + classes.map((word) => `.${CSS.escape(word)}`).join('');
  };
  const selectorOf = (wanted: Element, scope: ParentNode = document): string => {
    let selector = '';
    for (let one: Element | null = wanted, depth = 0; one && depth < 6; one = parent(one), depth++) {
      const plain = name(one, scope);
      if (only(selector ? `${plain} > ${selector}` : plain, wanted, scope)) { selector = selector ? `${plain} > ${selector}` : plain; break; }
      const above = parent(one);
      const same = above ? [...children(above)].filter((other) => tagOf(other) === tagOf(one!)) : [];
      const exact = same.length > 1 ? `${plain}:nth-of-type(${same.indexOf(one) + 1})` : plain;
      selector = selector ? `${exact} > ${selector}` : exact;
      if (only(selector, wanted, scope)) break;
    }
    return selector;
  };

  // only what a person can read: no hidden, transparent, tiny, far away or same-coloured words
  const colour = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const colours = new Map<string, number[]>();
  const rgba = (value: string): number[] => { const known = colours.get(value); if (known) return known; const found = pixel(value); if (colours.size < 500) colours.set(value, found); return found; };
  const pixel = (value: string): number[] => { if (!colour) return [0, 0, 0, 255]; colour.clearRect(0, 0, 1, 1); colour.fillStyle = '#000'; colour.fillStyle = value; colour.fillRect(0, 0, 1, 1); return [...colour.getImageData(0, 0, 1, 1).data]; };
  const readable = (one: Element, rect: DOMRect): boolean => {
    if (!Element.prototype.checkVisibility.call(one, { opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true })) return false;
    const style = getComputedStyle(one);
    if (parseFloat(style.fontSize) < 6 || rect.width < 2 || rect.height < 2) return false;
    if (rect.right + scrollX <= 0 || rect.bottom + scrollY <= 0) return false;
    let shown = 1;
    let back: number[] | null = null;
    for (let up: Element | null = one; up; up = parent(up)) {
      const outer = getComputedStyle(up);
      shown *= parseFloat(outer.opacity);
      if (outer.clipPath !== 'none' && /inset\((?:50|100)%/.test(outer.clipPath)) return false;
      if (outer.overflowX !== 'visible' || outer.overflowY !== 'visible') {
        const hole = box(up);
        if (hole.width < 3 || hole.height < 3) return false;
        const scrolls = /auto|scroll/.test(outer.overflowX + outer.overflowY);
        if (!scrolls && up !== document.body && up !== document.documentElement && (rect.right <= hole.left || rect.left >= hole.right || rect.bottom <= hole.top || rect.top >= hole.bottom)) return false;
      }
      if (!back && outer.backgroundImage !== 'none') back = [];
      if (!back) { const ground = rgba(outer.backgroundColor); if (ground[3]! > 200) back = ground; }
    }
    if (shown < 0.15) return false;
    const ink = rgba(style.webkitTextFillColor || style.color);
    if (ink[3]! < 40) return false;
    const ground = back ?? [255, 255, 255];
    return ground.length === 0 || Math.abs(ink[0]! - ground[0]!) + Math.abs(ink[1]! - ground[1]!) + Math.abs(ink[2]! - ground[2]!) > 24;
  };
  return { safe, parent, root, tagOf, attribute, box, selectorOf, readable };
}

/** The body becomes the text of a script, so it may use nothing from outside. */
function look({ parent, root, tagOf, box, selectorOf, readable }: ReturnType<typeof helpers>, x: number, y: number, most: number, width: number, height: number): unknown {
  const hit = (left: number, top: number): Element | null => {
    let one = document.elementFromPoint(left, top);
    while (one) {
      const inside = root(one)?.elementFromPoint(left, top);
      if (!inside || inside === one) break;
      one = inside;
    }
    return one;
  };
  let at = hit(x + width / 2, y + height / 2);
  if (width > 0 || height > 0) {
    // somebody drew around it: the largest thing that lies in the drawing, with a little room for an unsteady hand
    let most = 0;
    const near = 10;
    const inside = (one: Element): DOMRect | null => { const rect = box(one); return rect.left >= x - near && rect.top >= y - near && rect.right <= x + width + near && rect.bottom <= y + height + near ? rect : null; };
    for (const across of [0.5, 0.2, 0.8, 0.35, 0.65]) for (const down of [0.5, 0.2, 0.8, 0.35, 0.65]) {
      for (let one = hit(x + width * across, y + height * down); one; one = parent(one)) {
        const rect = inside(one);
        if (!rect) break;
        if (rect.width * rect.height > most) { most = rect.width * rect.height; at = one; }
      }
    }
  }
  if (!at) return null;
  const selector = selectorOf(at);

  const words: string[] = [];
  let length = 0;
  const walker = document.createTreeWalker(at, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(), steps = 0; node && length <= most && steps < 3000; node = walker.nextNode(), steps++) {
    const text = (node as Text).data.trim();
    const holder = parent(node as unknown as Element);
    if (!text || !holder || /^(script|style|noscript|template)$/.test(tagOf(holder))) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    if (!readable(holder, range.getBoundingClientRect())) continue;
    words.push(text);
    length += text.length;
  }
  const rect = box(at);
  return { rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height }, selector, text: words.join('\n').slice(0, most + 50) };
}

export const lookScript = (x: number, y: number, width = 0, height = 0): string => `(${look.toString()})((${helpers.toString()})(), ${Math.round(x)}, ${Math.round(y)}, ${MOST_TEXT}, ${Math.round(width)}, ${Math.round(height)})`;

const scrolled = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? Math.max(-1e7, Math.min(1e7, value)) : 0);
export const scrollScript = '({ x: scrollX, y: scrollY })';
export const scrollOf = (value: unknown): { scrollX: number; scrollY: number } => { const { x, y } = (value ?? {}) as Record<string, unknown>; return { scrollX: scrolled(x), scrollY: scrolled(y) }; };

/** The page's process is not trusted, so its answer is checked like any other input. */
export function foundOf(value: unknown): Found | null {
  const { rect, selector, text } = (value ?? {}) as Partial<Found>;
  if (typeof selector !== 'string' || typeof text !== 'string' || !rect) return null;
  const numbers = [rect.x, rect.y, rect.width, rect.height];
  if (!numbers.every((one) => typeof one === 'number' && Number.isFinite(one) && Math.abs(one) < 1e7)) return null;
  return { rect: { x: rect.x, y: rect.y, width: Math.max(0, rect.width), height: Math.max(0, rect.height) }, selector: seen(selector, 300).replaceAll('\n', ' '), text: seen(text, MOST_TEXT) };
}

/** What can be read and used on the whole page, one entry per element, in the order of the page. */
function outline({ parent, tagOf, attribute, box, selectorOf, readable }: ReturnType<typeof helpers>, most: number): unknown {
  const lines: { selector: string; text: string; x: number; y: number; width: number; height: number }[] = [];
  const done = new Set<Element>();
  let more = 0;
  let steps = 0;
  const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_ELEMENT);
  for (let node = walker.nextNode() as Element | null; node && steps < 20_000; node = walker.nextNode() as Element | null, steps++) {
    const tag = tagOf(node);
    if (/^(head|script|style|noscript|template|title|meta|link|br|option)$/.test(tag)) continue;
    const field = /^(input|textarea|select)$/.test(tag);
    const use = field || /^(a|button|summary)$/.test(tag) || attribute(node, 'role') === 'button';
    let own = '';
    for (const child of node.childNodes) if (child.nodeType === 3) own += (child as Text).data;
    // words inside a button or a link belong to it
    let above = parent(node);
    while (above && !done.has(above)) above = parent(above);
    if (above || (!use && !own.trim() && !(tag === 'img' && attribute(node, 'alt')))) continue;
    const rect = box(node);
    if (!readable(node, rect) && !(use && rect.width > 2 && rect.height > 2 && Element.prototype.checkVisibility.call(node, { visibilityProperty: true }))) continue;
    if (use) done.add(node);
    if (lines.length >= most) { more++; continue; }
    const input = node as HTMLInputElement;
    const text = field ? `${tag === 'select' ? (node as HTMLSelectElement).selectedOptions[0]?.text ?? '' : /^(checkbox|radio)$/.test(input.type) ? (input.checked ? 'checked' : 'not checked') : input.type === 'password' ? '•'.repeat(input.value.length) : input.value}${attribute(node, 'placeholder') && !input.value ? ` (empty, says: ${attribute(node, 'placeholder')})` : ''}`
      : tag === 'img' ? attribute(node, 'alt') : use ? (node as HTMLElement).innerText : own;
    lines.push({ selector: selectorOf(node), text: String(text).trim().slice(0, 200) + ((input as { disabled?: unknown }).disabled === true ? ' (disabled)' : ''), x: rect.x + scrollX, y: rect.y + scrollY, width: rect.width, height: rect.height });
  }
  const page = document.scrollingElement ?? document.documentElement;
  return { lines, more, width: page.scrollWidth, height: page.scrollHeight };
}

export const outlineScript = (most: number): string => `(${outline.toString()})((${helpers.toString()})(), ${most})`;

const whole = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? Math.max(-99_999, Math.min(999_999, Math.round(value))) : 0);
const single = (value: unknown, most: number): string => seen(typeof value === 'string' ? value.slice(0, 4000) : '', most).replaceAll('\n', ' ');

/** At most so many letters of a page in one answer; the rest is only counted. */
const MOST_LETTERS = 4000;
export function outlineOf(value: unknown): { lines: string[]; width: number; height: number } {
  const { lines, more, width, height } = (value ?? {}) as { lines?: unknown; more?: unknown; width?: unknown; height?: unknown };
  const said: string[] = [];
  let left = MOST_LETTERS;
  let dropped = whole(more);
  for (const one of Array.isArray(lines) ? (lines as Record<string, unknown>[]) : []) {
    const line = `${single(one?.['selector'], 200)} "${single(one?.['text'], 120)}" ${whole(one?.['x'])},${whole(one?.['y'])} ${whole(one?.['width'])}x${whole(one?.['height'])}`;
    if ((left -= line.length) < 0) { dropped++; continue; }
    said.push(line);
  }
  if (!said.length) said.push('(nothing)');
  if (dropped > 0) said.push(`and ${dropped} more`);
  return { lines: said, width: whole(width), height: whole(height) };
}

/** Finds the one element a tool means, brings it into view and says where a mouse would hit it. */
function find({ tagOf, box, selectorOf, root }: ReturnType<typeof helpers>, selector: string): unknown {
  let all: Element[];
  try { all = [...document.querySelectorAll(selector)]; } catch { return { fault: 'syntax' }; }
  if (all.length !== 1) return { fault: all.length ? 'many' : 'none', count: all.length };
  const one = all[0]!;
  one.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
  const rect = box(one);
  if (rect.width < 1 || rect.height < 1 || !Element.prototype.checkVisibility.call(one, { visibilityProperty: true })) return { fault: 'hidden' };
  const x = Math.min(innerWidth - 1, Math.max(0, rect.x + rect.width / 2)), y = Math.min(innerHeight - 1, Math.max(0, rect.y + rect.height / 2));
  const hit = document.elementFromPoint(x, y);
  const label = hit?.closest('label') as HTMLLabelElement | null | undefined;
  if (!hit || !(one === hit || one.contains(hit) || hit.contains(one) || root(one) || label?.control === one)) return { fault: 'covered', by: hit ? selectorOf(hit) : '' };
  return { x, y, field: /^(input|textarea|select)$/.test(tagOf(one)) || (one as HTMLElement).isContentEditable };
}
export const findScript = (selector: string): string => `(${find.toString()})((${helpers.toString()})(), ${JSON.stringify(selector)})`;

/** Throws what the employee should hear when the element cannot be used. */
export function spotOf(value: unknown, selector: string): { x: number; y: number; field: boolean } {
  const { fault, count, by, x, y, field } = (value ?? { fault: 'silent' }) as Record<string, unknown>;
  const name = `"${single(selector, 200)}"`;
  if (fault === 'syntax') throw new Error(`${name} is no CSS selector. Take one from the last answer.`);
  if (fault === 'none') throw new Error(`Nothing on the page fits ${name}. Take a selector from the last answer.`);
  if (fault === 'many') throw new Error(`${whole(count)} elements fit ${name}. Take a selector that fits only one.`);
  if (fault === 'hidden') throw new Error(`${name} is on the page but cannot be seen, so a person could not use it either.`);
  if (fault === 'covered') throw new Error(`${name} is covered by "${single(by, 200) || 'something else'}", so a person could not hit it either.`);
  if (fault || typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) throw new Error('The page did not answer.');
  return { x, y, field: field === true };
}
