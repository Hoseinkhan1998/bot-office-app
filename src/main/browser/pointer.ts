// The mouse of an employee: a picture in the page that shows the user where the next click goes, and nothing more. What is pressed
// is decided in `Hold`. It lies in the top layer of the page behind a closed shadow root, made from the isolated world: no mouse hits
// it, no script of the page reads it, and whoever changes or removes it only loses the picture.
import type { helpers } from './pick';

export interface Spot { x: number; y: number }
/** Whose mouse it is. */
export interface Look { name: string; colour: string }

/** The way and its pace. The office and the page both use it, so the real mouse goes where the picture goes. Nothing from outside. */
export function paths() {
  return {
    /** How long a way takes, in milliseconds. */
    timeOf: (far: number): number => (far < 2 ? 0 : Math.round(Math.min(1000, Math.max(500, 420 + far * 0.6)))),
    /** Where it is after this part of the time: a slight bend, soft at the start and softer at the end. */
    wayOf: (from: { x: number; y: number }, to: { x: number; y: number }, part: number): { x: number; y: number } => {
      if (part <= 0) return { x: from.x, y: from.y };
      if (part >= 1) return { x: to.x, y: to.y };
      const dx = to.x - from.x, dy = to.y - from.y, far = Math.hypot(dx, dy) || 1;
      const bend = Math.min(70, far * 0.2) * (dx < 0 ? -1 : 1);
      const over = { x: from.x + dx / 2 + (dy / far) * bend, y: from.y + dy / 2 - (dx / far) * bend };
      const s = 1 - (1 - part ** 1.4) ** 2.6, rest = 1 - s;
      return { x: rest * rest * from.x + 2 * rest * s * over.x + s * s * to.x, y: rest * rest * from.y + 2 * rest * s * over.y + s * s * to.y };
    },
    /** Where the name stands beside the tip: below it to the right, on the other side near an edge, and never out of the window. */
    labelAt: (tip: { x: number; y: number }, width: number, height: number, across: number, down: number): { x: number; y: number } => {
      const x = tip.x + 16 + width > across - 4 ? -8 - width : 16, y = tip.y + 24 + height > down - 4 ? -8 - height : 24;
      const inside = (at: number, size: number, most: number): number => Math.max(4, Math.min(at, most - size - 4));
      return { x: inside(tip.x + x, width, across) - tip.x, y: inside(tip.y + y, height, down) - tip.y };
    },
  };
}

/** Runs in the page, so it uses nothing from outside either. Not one of its answers decides anything. */
export function pointer({ safe }: ReturnType<typeof helpers>, { timeOf, wayOf, labelAt }: ReturnType<typeof paths>) {
  const document = safe(globalThis.document);
  const SVG = 'http://www.w3.org/2000/svg';
  /** Nobody in the office said anything for so long: then whoever drew it is gone. */
  const ALONE = 3500;
  interface Drawn { host: HTMLElement; mover: HTMLElement; tip: HTMLElement; arrow: SVGElement; ring: HTMLElement; label: HTMLElement; signs: Record<string, SVGElement>; at: { x: number; y: number }; trip: Animation | null }
  let now: Drawn | null = null;
  let touched = 0;
  let covered = false;
  let alone = 0, signed = 0;
  const watcher = new MutationObserver((all) => { if (now && all.some((one) => one.type === 'attributes' || [...one.removedNodes].includes(now!.host))) { touched++; away(); } });
  const away = (): boolean => { watcher.disconnect(); clearTimeout(alone); clearTimeout(signed); now?.host.remove(); now = null; return true; };
  const reduced = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

  const CSS_ = `
    :host::backdrop { display: none !important; pointer-events: none !important; }
    * { box-sizing: border-box; pointer-events: none; user-select: none; }
    .mover { position: absolute; left: 0; top: 0; width: 0; height: 0; transform-origin: 0 0; direction: ltr; }
    .tip { position: absolute; width: 0; height: 0; }
    svg { display: block; overflow: visible; }
    .arrow { position: absolute; left: 0; top: 0; width: 18px; height: 27px; transform-origin: 0 0; filter: drop-shadow(0 2px 3px rgb(0 0 0 / .4)); animation: breathe 1.7s ease-in-out 1.2s infinite alternate; }
    .ring { position: absolute; left: -22px; top: -22px; width: 44px; height: 44px; border-radius: 50%; border: 3px solid var(--own); box-shadow: 0 0 0 1.5px #fff, inset 0 0 0 1.5px #fff; opacity: 0; }
    .label { position: absolute; left: 0; top: 0; display: flex; align-items: center; gap: 5px; max-width: 180px; height: 24px; padding: 0 9px; border-radius: 12px; border: 1.5px solid #fff; background: var(--own); color: var(--on); box-shadow: 0 1px 5px rgb(0 0 0 / .45); transition: transform .18s ease-out; }
    .name { flex: none; height: 20px; }
    .sign { display: none; flex: none; width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
    .sign[data-on] { display: block; animation: nod .36s ease-in-out infinite alternate; }
    .write { --to: translate(2px, 0) rotate(-8deg); } .down { --to: translate(0, 2.5px); } .up { --to: translate(0, -2.5px); }
    @keyframes breathe { to { transform: scale(1.07); } }
    @keyframes nod { to { transform: var(--to); } }
    @media (prefers-reduced-motion: reduce) { .arrow, .sign[data-on] { animation: none; } .label { transition: none; } }`;

  const svg = (name: string, view: string, lines: [string, Record<string, string>][]): SVGElement => {
    const one = document.createElementNS(SVG, 'svg');
    one.setAttribute('class', name);
    one.setAttribute('viewBox', view);
    for (const [d, how] of lines) { const path = document.createElementNS(SVG, 'path'); path.setAttribute('d', d); for (const [key, value] of Object.entries(how)) path.setAttribute(key, value); one.append(path); }
    return one;
  };
  const part = (name: string): HTMLElement => { const one = document.createElement('div'); one.className = name; return one; };

  /** The name as a picture of itself: words would be found by a search of the page (`window.find`). */
  const written = (name: string, colour: string): HTMLCanvasElement => {
    const one = document.createElement('canvas'), pen = one.getContext('2d')!;
    const by = Math.ceil(devicePixelRatio * 1.5), font = '600 12.5px system-ui, sans-serif', MOST = 150;
    pen.font = font;
    let said = name;
    const letters = [...name];
    while (pen.measureText(said).width > MOST && letters.length) { letters.pop(); said = `${letters.join('').trimEnd()}…`; }
    const wide = Math.ceil(pen.measureText(said).width) + 1;
    one.className = 'name';
    one.width = wide * by;
    one.height = 20 * by;
    one.style.width = `${wide}px`;
    pen.scale(by, by);
    pen.font = font;
    pen.fillStyle = colour;
    pen.textBaseline = 'middle';
    // as the first letter with a direction of its own says
    const rtl = /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(said);
    pen.direction = rtl ? 'rtl' : 'ltr';
    pen.textAlign = 'left';
    pen.fillText(said, 0, 10.5);
    return one;
  };

  const make = (look: { name: string; colour: string }): Drawn | null => {
    const page = document.documentElement;
    if (!(page instanceof HTMLElement) || touched > 2) return null;
    const host = document.createElement('div');
    // what stands on the element itself and is important, no style of the page gets past
    for (const [key, value] of Object.entries({ all: 'initial', display: 'block', position: 'fixed', inset: '0 auto auto 0', width: '100px', height: '100px', margin: '0', padding: '0', border: '0', background: 'none', overflow: 'visible', 'pointer-events': 'none', 'user-select': 'none', 'z-index': '2147483647', transition: 'none', animation: 'none' })) host.style.setProperty(key, value, 'important');
    host.setAttribute('aria-hidden', 'true');
    host.popover = 'manual';
    const inner = host.attachShadow({ mode: 'closed' });
    // a sheet made here needs no leave of the page's own rules for styles
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS_);
    inner.adoptedStyleSheets = [sheet];
    const mover = part('mover'), tip = part('tip'), ring = part('ring'), label = part('label');
    const shape = 'M0 0 0 21.5 5.1 16.900 8.300 24.300 12.300 22.600 9.100 15.300 15.900 14.900Z';
    const arrow = svg('arrow', '0 0 18 27', [[shape, { fill: 'none', stroke: 'rgb(0 0 0 / .55)', 'stroke-width': '4.600', 'stroke-linejoin': 'round' }], [shape, { fill: 'var(--own)', stroke: '#fff', 'stroke-width': '2.800', 'stroke-linejoin': 'round', 'paint-order': 'stroke' }]]);
    const signs = { type: svg('sign write', '0 0 16 16', [['M3 13l.8-3.200L11 2.600 13.400 5 6.200 12.200z', {}]]), down: svg('sign down', '0 0 16 16', [['M8 2.500v11M3.500 9 8 13.500 12.500 9', {}]]), up: svg('sign up', '0 0 16 16', [['M8 13.500v-11M3.500 7 8 2.500 12.500 7', {}]]) };
    const [r, g, b] = [1, 3, 5].map((at) => { const one = parseInt(look.colour.slice(at, at + 2), 16) / 255; return one <= 0.04 ? one / 12.92 : ((one + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
    mover.style.setProperty('--own', look.colour);
    const on = 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? '#14201f' : '#ffffff';
    mover.style.setProperty('--on', on);
    label.append(...Object.values(signs), written(look.name, on));
    mover.append(tip, ring, arrow, label);
    if (!look.name) label.style.display = 'none';
    inner.append(mover);
    page.append(host);
    host.showPopover();
    watcher.observe(host, { attributes: true });
    watcher.observe(page, { childList: true });
    return { host, mover, tip, arrow, ring, label, signs, at: { x: 0, y: 0 }, trip: null };
  };

  /** Where a place of the window is for something inside the picture, also when the page is enlarged by its own style. */
  const placed = ({ host }: Drawn, { x, y }: { x: number; y: number }): string => { const box = host.getBoundingClientRect(), by = box.width / 100 || 1; return `translate(${(x - box.x) / by}px, ${(y - box.y) / by}px) scale(${1 / by})`; };
  const beside = (one: Drawn): void => { const to = labelAt(one.at, one.label.offsetWidth, one.label.offsetHeight, innerWidth, innerHeight); one.label.style.transform = `translate(${to.x}px, ${to.y}px)`; };
  const put = (one: Drawn, to: { x: number; y: number }): void => { one.trip?.cancel(); one.trip = null; one.at = to; one.mover.style.transform = placed(one, to); beside(one); };
  const there = (look: { name: string; colour: string }): { one: Drawn; fresh: boolean } | null => {
    clearTimeout(alone);
    alone = setTimeout(away, ALONE) as unknown as number;
    const fresh = !now?.host.isConnected;
    if (fresh) { now = null; now = make(look); }
    if (!now) return null;
    // what was opened later, a dialog of the page for example, would lie above it
    if (!now.host.matches(':popover-open')) now.host.showPopover();
    else if (document.querySelectorAll(':modal, :popover-open, :fullscreen').length > 1) { now.host.hidePopover(); now.host.showPopover(); }
    now.mover.style.visibility = covered ? 'hidden' : '';
    return { one: now, fresh };
  };
  const tried = <T>(work: () => T): T | null => { try { return work(); } catch { return null; } };

  return {
    away,
    /** Sets off, and says from where and for how long. `last`: where it was before this page. */
    go: (look: { name: string; colour: string }, to: { x: number; y: number }, last: { x: number; y: number } | null) => tried(() => {
      const found = there(look);
      if (!found) return null;
      const { one, fresh } = found;
      let from = last ?? { x: innerWidth / 2, y: innerHeight / 2 };
      if (!last && Math.hypot(to.x - from.x, to.y - from.y) < 120) from = { x: from.x + 140, y: from.y + 180 };
      if (!fresh) { const box = one.tip.getBoundingClientRect(); from = { x: box.x, y: box.y }; }
      const ms = reduced() ? 0 : timeOf(Math.hypot(to.x - from.x, to.y - from.y));
      if (fresh && !reduced()) one.mover.animate({ opacity: [0, 1] }, { duration: 140 });
      put(one, to);
      if (ms) one.trip = one.mover.animate({ transform: Array.from({ length: 31 }, (_, i) => placed(one, wayOf(from, to, i / 30))) }, { duration: ms });
      if (one.trip) one.trip.onfinish = () => { one.trip = null; };
      return { from, ms };
    }),
    /** Still here, at this place, also on a page that has just come. */
    stay: (look: { name: string; colour: string }, at: { x: number; y: number }) => tried(() => { const found = there(look); if (found?.fresh || (found && !found.one.trip && Math.hypot(found.one.at.x - at.x, found.one.at.y - at.y) > 0.5)) put(found.one, at); return Boolean(found); }),
    /** What it does now. */
    sign: (kind: string) => tried(() => {
      if (!now) return false;
      const one = now;
      if (kind === 'click') {
        if (reduced()) one.ring.animate({ opacity: [1, 1, 0] }, { duration: 500 });
        else {
          one.arrow.animate({ transform: ['scale(1)', 'scale(.8)', 'scale(1)'] }, { duration: 260, easing: 'ease-out' });
          one.ring.animate([{ transform: 'scale(.2)', opacity: 1 }, { opacity: 1, offset: 0.5 }, { transform: 'scale(1)', opacity: 0 }], { duration: 520, easing: 'ease-out' });
        }
        return true;
      }
      const show = (chosen: string): void => { for (const [name, sign] of Object.entries(one.signs)) sign.toggleAttribute('data-on', name === chosen); beside(one); };
      show(kind);
      clearTimeout(signed);
      signed = setTimeout(() => show(''), 1300) as unknown as number;
      return true;
    }),
    /** For the checks: where the tip is, to the hundredth. */
    where: () => tried(() => { if (!now?.host.isConnected) return null; const { x, y } = now.tip.getBoundingClientRect(); return { x, y, seen: now.mover.style.visibility !== 'hidden' }; }),
    /** While a picture is taken that is not for the user. */
    cover: (on: boolean) => { covered = on; if (now) now.mover.style.visibility = on ? 'hidden' : ''; return true; },
  };
}
