// Runs in an isolated world of the page: it sees the same elements, but nothing the page's own scripts changed.
// It only answers "what is at this point"; that a person clicked there is known from the window, never from the page.
import { MOST_TEXT, seen } from '../../shared/page-item';

export interface Found { rect: { x: number; y: number; width: number; height: number }; selector: string; text: string }

/** The body becomes the text of a script, so it may use nothing from outside. */
function look(x: number, y: number, most: number): unknown {
  // a form with a field named "parentElement" would answer with that field, so the real getters are asked
  const get = (type: { prototype: object }, name: string) => { const { get: read } = Object.getOwnPropertyDescriptor(type.prototype, name)!; return (one: unknown) => read!.call(one) as unknown; };
  const parent = get(Node, 'parentElement') as (one: Element) => Element | null;
  const root = get(Element, 'shadowRoot') as (one: Element) => ShadowRoot | null;
  const tagOf = get(Element, 'localName') as (one: Element) => string;
  const children = get(Element, 'children') as (one: Element) => HTMLCollection;
  const attribute = (one: Element, name: string): string => Element.prototype.getAttribute.call(one, name) ?? '';
  const box = (one: Element): DOMRect => Element.prototype.getBoundingClientRect.call(one);

  let at = document.elementFromPoint(x, y);
  while (at) {
    const inside = root(at)?.elementFromPoint(x, y);
    if (!inside || inside === at) break;
    at = inside;
  }
  if (!at) return null;

  const only = (selector: string, one: Element): boolean => { try { const all = document.querySelectorAll(selector); return all.length === 1 && all[0] === one; } catch { return false; } };
  const short = (text: string): boolean => text.length > 0 && text.length <= 60;
  const name = (one: Element): string => {
    const id = attribute(one, 'id');
    if (short(id) && only(`#${CSS.escape(id)}`, one)) return `#${CSS.escape(id)}`;
    const test = attribute(one, 'data-testid');
    if (short(test) && only(`[data-testid="${CSS.escape(test)}"]`, one)) return `[data-testid="${CSS.escape(test)}"]`;
    const classes = attribute(one, 'class').split(/\s+/).filter((word) => short(word) && !/[:[\]/]/.test(word)).slice(0, 2);
    return tagOf(one) + classes.map((word) => `.${CSS.escape(word)}`).join('');
  };
  let selector = '';
  for (let one: Element | null = at, depth = 0; one && depth < 6; one = parent(one), depth++) {
    const plain = name(one);
    if (only(selector ? `${plain} > ${selector}` : plain, at)) { selector = selector ? `${plain} > ${selector}` : plain; break; }
    const above = parent(one);
    const same = above ? [...children(above)].filter((other) => tagOf(other) === tagOf(one!)) : [];
    const exact = same.length > 1 ? `${plain}:nth-of-type(${same.indexOf(one) + 1})` : plain;
    selector = selector ? `${exact} > ${selector}` : exact;
    if (only(selector, at)) break;
  }

  // only what a person can read: no hidden, transparent, tiny, far away or same-coloured words
  const colour = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (value: string): number[] => { if (!colour) return [0, 0, 0, 255]; colour.clearRect(0, 0, 1, 1); colour.fillStyle = '#000'; colour.fillStyle = value; colour.fillRect(0, 0, 1, 1); return [...colour.getImageData(0, 0, 1, 1).data]; };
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

export const lookScript = (x: number, y: number): string => `(${look.toString()})(${Math.round(x)}, ${Math.round(y)}, ${MOST_TEXT})`;

/** The page's process is not trusted, so its answer is checked like any other input. */
export function foundOf(value: unknown): Found | null {
  const { rect, selector, text } = (value ?? {}) as Partial<Found>;
  if (typeof selector !== 'string' || typeof text !== 'string' || !rect) return null;
  const numbers = [rect.x, rect.y, rect.width, rect.height];
  if (!numbers.every((one) => typeof one === 'number' && Number.isFinite(one) && Math.abs(one) < 1e7)) return null;
  return { rect: { x: rect.x, y: rect.y, width: Math.max(0, rect.width), height: Math.max(0, rect.height) }, selector: seen(selector, 300).replaceAll('\n', ' '), text: seen(text, MOST_TEXT) };
}
