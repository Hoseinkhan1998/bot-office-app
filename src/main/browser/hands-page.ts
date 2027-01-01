// What the office needs inside a page an employee uses. It runs in an isolated world of every frame, before anything of
// the page: it sees the same elements, but the page neither sees nor changes it. It only answers and guards; what may be
// done is decided outside. Values of secret fields, and what the user typed, never leave from here.
import { still, type Pressed } from '../../engine/press';
import { SECRET, wording } from '../../engine/web-rules';
import { helpers } from './pick';
import { paths, pointer as pointerIn } from './pointer';

/** The body becomes the text of a script, so it may use nothing from outside. */
function office({ safe, parent, root, tagOf, attribute, box, selectorOf, readable }: ReturnType<typeof helpers>, { isSecret }: ReturnType<typeof wording>, pointer: ReturnType<typeof pointerIn>, still: (before: Pressed, now: Pressed, turns: readonly number[]) => boolean, user: boolean) {
  const document = safe(globalThis.document);
  const kept = globalThis as unknown as { office?: unknown };
  if (kept.office) return;
  const clean = (text: unknown, most: number): string => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, most);
  /** Fields the user typed in: their values stay here. */
  const own = new WeakSet<Element>();
  /** What the user did here since the page is in the user's hands: that something was done, and when. */
  const mine = { did: 0, at: 0, chosen: false, told: -1000 };
  const state = { user, armed: null as null | { target: Element | null; print: string; keys: boolean; turns: number[] }, sends: false, fault: '', arrived: 0 };

  const above = (one: Element): Element | null => parent(one) ?? ((safe(one).getRootNode() as ShadowRoot).host ?? null);
  const kindOf = (one: Element): string => (one instanceof HTMLInputElement ? one.type : one instanceof HTMLButtonElement ? (one.form ? one.type : 'button') : '');
  const isField = (one: Element): boolean => (one instanceof HTMLInputElement ? !/^(checkbox|radio|submit|button|reset|image|file|hidden)$/.test(one.type) : one instanceof HTMLTextAreaElement || one instanceof HTMLSelectElement || (safe(one) as HTMLElement).isContentEditable || /^(textbox|searchbox|combobox)$/.test(attribute(one, 'role')) && tagOf(one) !== 'button');
  const isUse = (one: Element): boolean => /^(a|button|input|select|textarea|summary|label|area)$/.test(tagOf(one)) || /^(button|link|menuitem|menuitemcheckbox|menuitemradio|tab|switch|checkbox|radio|option|textbox|searchbox|combobox|treeitem)$/.test(attribute(one, 'role')) || safe(one).hasAttribute('onclick') || ((safe(one) as HTMLElement).isContentEditable && !(parent(one) && (safe(parent(one)!) as HTMLElement).isContentEditable));
  /** What really answers a click there: the button around a picture, the box a label belongs to. */
  const actor = (hit: Element): Element => {
    for (let one: Element | null = hit; one; one = above(one)) {
      if (tagOf(one) === 'label') { const { control } = one as HTMLLabelElement; if (control) return control; continue; }
      if (isUse(one)) return one;
    }
    return hit;
  };
  const labelled = (one: Element): string => attribute(one, 'aria-labelledby').split(/\s+/).filter(Boolean).slice(0, 5).map((id) => (safe(safe(one).getRootNode()) as Document).getElementById?.(id)?.textContent ?? '').join(' ');
  /** The words of its labels, without the choices of a list that stands inside one. */
  const labels = (one: Element): string => [...((one as HTMLInputElement).labels ?? [])].map((label) => {
    if (!label.querySelector('select,textarea,button')) return label.innerText;
    const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
    let said = '';
    for (let node = walker.nextNode(); node; node = walker.nextNode()) if (!safe(node.parentElement!).closest('select,textarea,button')) said += ` ${(node as Text).data}`;
    return said;
  }).join(' ');
  const namesOf = (one: Element): string => clean([attribute(one, 'aria-label'), labelled(one), labels(one), attribute(one, 'title'), attribute(one, 'placeholder'), attribute(one, 'alt'), ...[...safe(one).querySelectorAll('img[alt],svg title,[aria-label]')].slice(0, 5).map((inner) => attribute(inner, 'alt') || attribute(inner, 'aria-label') || inner.textContent), attribute(one, 'name'), attribute(one, 'id')].filter(Boolean).join(' '), 400);
  /** The name of a field as a person would say it. */
  const calledOf = (one: Element): string => clean(labels(one) || attribute(one, 'aria-label') || labelled(one) || attribute(one, 'placeholder') || attribute(one, 'title') || attribute(one, 'name') || attribute(one, 'id'), 80);
  const secret = (one: Element): boolean => isSecret({ type: kindOf(one) || (tagOf(one) === 'textarea' ? 'textarea' : 'text'), autocomplete: attribute(one, 'autocomplete'), names: namesOf(one), most: (one as HTMLInputElement).maxLength ?? -1 });
  const closed = (one: Element): boolean => own.has(one) || (isField(one) && secret(one));
  const valueOf = (one: Element): string => {
    if (one instanceof HTMLSelectElement) return [...one.selectedOptions].map((option) => option.text).join(', ');
    if (one instanceof HTMLInputElement) return /^(checkbox|radio)$/.test(one.type) ? (one.checked ? one.value && one.value !== 'on' ? one.value : 'yes' : '') : one.type === 'file' ? [...(one.files ?? [])].map((file) => file.name).join(', ') : one.value;
    return one instanceof HTMLTextAreaElement ? one.value : (safe(one) as HTMLElement).innerText ?? '';
  };
  const sender = (one: Element): boolean => /^(submit|image)$/.test(kindOf(one));

  const elementsOf = (form: Element): Element[] => [...(Object.getOwnPropertyDescriptor(HTMLFormElement.prototype, 'elements')!.get!.call(form) as HTMLFormControlsCollection)];
  const fieldsIn = (all: Element[]): Element[] => all.filter((other) => /^(input|select|textarea)$/.test(tagOf(other))).slice(0, 60);
  /** The fields a press on this one turns by itself, as they stand in `formOf`. */
  const turnsOf = (one: Element): number[] => {
    if (!(one instanceof HTMLInputElement) || !one.form || !/^(checkbox|radio)$/.test(one.type)) return [];
    return fieldsIn(elementsOf(one.form)).flatMap((other, i) => (other === one || (one.type === 'radio' && kindOf(other) === 'radio' && one.name !== '' && (other as HTMLInputElement).name === one.name) ? [i] : []));
  };
  const formOf = (one: Element): unknown => {
    const form = one instanceof HTMLFormElement ? one : (one as HTMLInputElement).form ?? one.closest('form');
    if (!form) return null;
    const all = elementsOf(form);
    const button = sender(one) ? one : all.find((other) => sender(other) && !(other as HTMLButtonElement).disabled);
    const own = (name: string): string => attribute(form, name);
    const given = (name: string): string => (button && attribute(button, `form${name}`)) || own(name);
    let action = '';
    try { action = new URL(given('action') || document.URL, document.baseURI).href; } catch { /* leads nowhere */ }
    return {
      action, method: (given('method') || 'get').toLowerCase(), role: own('role') || (safe(form).closest('search,[role="search"]') ? 'search' : ''), button: button ? clean((button as HTMLElement).innerText || (button as HTMLInputElement).value || namesOf(button), 120) : '',
      fields: fieldsIn(all).map((other) => {
        const hidden = closed(other);
        const value = valueOf(other);
        return { name: calledOf(other), type: kindOf(other) || tagOf(other), value: hidden ? '' : value.slice(0, 1000), ...(hidden && value !== '' && { hidden: true }) };
      }),
    };
  };
  const hrefOf = (one: Element): string => {
    const link = safe(one).closest('a[href],area[href]') as HTMLAnchorElement | null;
    if (!link) return '';
    try {
      const url = new URL(attribute(link, 'href'), document.baseURI);
      if (!/^https?:$/.test(url.protocol)) return '';
      if (url.href.split('#')[0] !== document.URL.split('#')[0] || !attribute(link, 'href').includes('#')) return url.href;
      // a place on this page, or a button that only looks like a link
      return url.hash.length > 1 && document.getElementById(decodeURIComponent(url.hash.slice(1))) ? url.href : '';
    } catch { return ''; }
  };
  const describe = (one: Element): Record<string, unknown> => {
    const field = isField(one);
    const thing = {
      tag: tagOf(one), type: kindOf(one), role: attribute(one, 'role'), text: field ? '' : clean((safe(one) as HTMLElement).innerText || (one instanceof HTMLInputElement && !/^(checkbox|radio|file|image)$/.test(one.type) ? one.value : ''), 500), names: namesOf(one),
      href: hrefOf(one), download: safe(one).closest('a')?.hasAttribute('download') ?? false, field, long: one instanceof HTMLTextAreaElement || (safe(one) as HTMLElement).isContentEditable, autocomplete: attribute(one, 'autocomplete'), most: (one as HTMLInputElement).maxLength ?? -1,
      opens: tagOf(one) === 'summary' || attribute(one, 'role') === 'tab' || safe(one).hasAttribute('aria-expanded') || safe(one).hasAttribute('popovertarget') || (safe(one).hasAttribute('aria-haspopup') && attribute(one, 'aria-haspopup') !== 'false'), form: formOf(one),
    };
    return { ...thing, print: JSON.stringify(thing) };
  };

  // ------------------------------------------------------------- finding

  const parts = (selector: string): Element => {
    let scope: ParentNode = document;
    let one: Element | null = null;
    for (const part of selector.split(' >>> ')) {
      if (one) { const inside = root(one); if (!inside) throw new Error('none'); scope = inside; }
      let all: Element[];
      try { all = [...scope.querySelectorAll(part)]; } catch { throw new Error('syntax'); }
      if (all.length !== 1) throw new Error(all.length ? 'many' : 'none');
      one = all[0]!;
    }
    return one!;
  };
  const named = (one: Element): string => {
    const scope = safe(one).getRootNode();
    return scope instanceof ShadowRoot ? `${named(scope.host)} >>> ${selectorOf(one, scope)}` : selectorOf(one);
  };
  const hitAt = (x: number, y: number): Element | null => {
    let one = document.elementFromPoint(x, y);
    while (one) { const inside: Element | null = root(one)?.elementFromPoint(x, y) ?? null; if (!inside || inside === one) break; one = inside; }
    return one;
  };
  const holds = (outer: Element, inner: Element): boolean => { for (let one: Element | null = inner; one; one = above(one)) if (one === outer) return true; return false; };
  /** Where a mouse would hit it, and what would answer. */
  const spot = (selector: string, move: boolean): { target: Element; x: number; y: number } => {
    const one = parts(selector);
    if (move) safe(one).scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const rects = [...Element.prototype.getClientRects.call(one)].filter((rect) => rect.width >= 1 && rect.height >= 1);
    if (!rects.length || !Element.prototype.checkVisibility.call(one, { visibilityProperty: true, opacityProperty: true })) throw new Error('hidden');
    let covered: Element | null = null;
    for (const rect of rects.slice(0, 3)) {
      const x = Math.min(innerWidth - 1, Math.max(0, rect.x + rect.width / 2)), y = Math.min(innerHeight - 1, Math.max(0, rect.y + rect.height / 2));
      const hit = hitAt(x, y);
      if (!hit) continue;
      const label = safe(hit).closest('label') as HTMLLabelElement | null;
      if (holds(one, hit) || holds(hit, one) || label?.control === one) return { target: isField(one) ? one : actor(holds(hit, one) ? one : hit), x, y };
      covered = hit;
    }
    throw new Error(covered ? `covered ${named(covered)}` : 'hidden');
  };
  // ------------------------------------------------------------- moving the page so that one can follow it

  interface Slid { one: Element; from: { x: number; y: number }; to: { x: number; y: number }; last: number }
  let trip: { all: Slid[]; frame: number } | null = null;
  const put = (one: Element, x: number, y: number): void => safe(one).scrollTo({ left: x, top: y, behavior: 'instant' });
  /** To the exact end, wherever it is now. */
  const land = (): boolean => { const ended = trip; trip = null; if (ended) { cancelAnimationFrame(ended.frame); for (const { one, to } of ended.all) put(one, to.x, to.y); } return true; };
  /** `jump` says where these end, by going there at once; then they go back before anybody saw it and take their time. */
  const slide = (all: Element[], jump: () => void, soft: boolean): { ms: number; moved: boolean } => {
    land();
    const at = (one: Element): { x: number; y: number } => ({ x: safe(one).scrollLeft, y: safe(one).scrollTop });
    const before = all.map((one) => ({ one, from: at(one) }));
    jump();
    const gone = before.map((it) => ({ ...it, to: at(it.one), last: it.from.y })).filter(({ from, to }) => from.x !== to.x || from.y !== to.y);
    if (!soft || !gone.some(({ from, to }) => Math.hypot(to.x - from.x, to.y - from.y) > 2) || matchMedia('(prefers-reduced-motion: reduce)').matches) return { ms: 0, moved: gone.length > 0 };
    const MS = 500, start = performance.now();
    for (const { one, from } of gone) put(one, from.x, from.y);
    const step = (now: number): void => {
      if (!trip) return;
      const part = Math.min(1, Math.max(0, (now - start) / MS)), s = part * part * (3 - 2 * part);
      for (const it of gone) {
        const y = it.from.y + (it.to.y - it.from.y) * s, was = safe(it.one).scrollTop;
        put(it.one, it.from.x + (it.to.x - it.from.x) * s, y);
        // a page that holds it or has its own way with it gets the jump
        if (part === 1 || Math.abs(was - it.last) > 2 || Math.abs((it.last = safe(it.one).scrollTop) - y) > 2) return void land();
      }
      trip.frame = requestAnimationFrame(step);
    };
    trip = { all: gone, frame: requestAnimationFrame(step) };
    return { ms: MS, moved: true };
  };
  /** Everything around it that can be moved, also outside of its frame. */
  const movers = (one: Element): Element[] => {
    const found = new Set<Element>();
    for (let at: Element | null = one; at;) {
      for (let up: Element | null = at; up; up = above(up)) if (safe(up).scrollHeight > safe(up).clientHeight || safe(up).scrollWidth > safe(up).clientWidth) found.add(up);
      const page: Document = safe(at).ownerDocument;
      if (page.scrollingElement) found.add(page.scrollingElement);
      try { at = page.defaultView?.frameElement ?? null; } catch { at = null; }
    }
    return [...found];
  };
  const told = <T>(work: () => T): T | { fault: string } => { try { return work(); } catch (error) { return { fault: String((error as Error).message).slice(0, 300) }; } };

  // ------------------------------------------------------------- the guard at the moment of a click or a key

  const says = (globalThis as { officeSays?: (words: string) => void }).officeSays;
  const same = (): boolean => { const { armed } = state; return Boolean(armed?.target && safe(armed.target).isConnected) && describe(armed!.target!)['print'] === armed!.print; };
  /** From the first event of our own press on: what the press itself changes is no change. */
  const stays = (): boolean => { const { armed } = state; return Boolean(armed?.target && safe(armed.target).isConnected) && still(JSON.parse(armed!.print) as Pressed, JSON.parse(String(describe(armed!.target!)['print'])) as Pressed, armed!.turns); };
  const stop = (event: Event, why: string): void => { event.stopImmediatePropagation(); event.preventDefault(); state.fault ||= why; };
  const watch = (event: Event): void => {
    if (state.user) {
      // whatever the user types belongs to the user
      if (event.isTrusted && /input/.test(event.type)) { const at = event.composedPath()[0]; if (at instanceof Element) own.add(at); }
      if (event.isTrusted && /^(?:pointerdown|keydown|input)$/.test(event.type)) {
        mine.did++;
        mine.at = performance.now();
        // a click may lead to another page before anybody asks this one; which key or where is nobody's business
        if (says && mine.at - mine.told > 400) { mine.told = mine.at; says('{}'); }
      }
      return;
    }
    if (!event.isTrusted) return;
    // Chrome tells nobody else that a person clicked or typed there; in the office's browser the window itself notices
    // a frame does not know where it lies, so there a click counts only while none of ours is expected
    if (says && event.type === 'keydown') says(JSON.stringify({ key: (event as KeyboardEvent).key }));
    else if (says && event.type === 'pointerdown' && (globalThis.top === globalThis.self || !state.armed)) says(JSON.stringify(globalThis.top === globalThis.self ? { x: (event as MouseEvent).clientX, y: (event as MouseEvent).clientY } : {}));
    if (!state.armed) return;
    const { target, keys } = state.armed;
    const path = event.composedPath();
    const at = path[0];
    // Enter in a form presses its button by itself; the form was judged before
    if (keys && event.type === 'click' && (event as MouseEvent).detail === 0 && at instanceof Element && sender(at) && (at as HTMLInputElement).form === (target as HTMLInputElement | null)?.form) return;
    const label = path.find((one) => one instanceof HTMLLabelElement) as HTMLLabelElement | undefined;
    if (!target || !at || !(path.includes(target) || label?.control === target)) return stop(event, target ? 'elsewhere' : 'changed');
    // a key goes to the same element while its own value changes
    if (!keys && !stays()) return stop(event, 'changed');
    if (event.type === 'click' || /^key|input/.test(event.type)) state.arrived++;
  };
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'auxclick', 'dblclick', 'keydown', 'keypress', 'beforeinput', 'input']) addEventListener(type, watch, true);
  for (const type of ['change', 'drop']) addEventListener(type, (event) => {
    if (!state.user || !event.isTrusted) return;
    const at = event.composedPath()[0];
    if (type === 'drop' ? (event as DragEvent).dataTransfer?.types.includes('Files') : at instanceof HTMLInputElement && at.type === 'file' && at.files?.length) { mine.chosen = true; mine.did++; mine.at = performance.now(); }
  }, true);
  addEventListener('submit', (event) => {
    if (state.user || state.sends) return;
    const form = event.target as HTMLFormElement;
    const by = (event as SubmitEvent).submitter;
    const method = ((by && attribute(by, 'formmethod')) || attribute(form, 'method') || 'get').toLowerCase();
    if (method === 'post') stop(event, 'sends');
  }, true);

  // ------------------------------------------------------------- answers

  /** Everything in the document, also behind open shadow roots. */
  function* walk(scope: Node): Generator<Element> {
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_ELEMENT);
    for (let node = walker.nextNode() as Element | null; node; node = walker.nextNode() as Element | null) {
      yield node;
      const inside = root(node);
      if (inside) yield* walk(inside);
    }
  }

  const view = (most: number): unknown => {
    const lines: unknown[] = [];
    const done = new Set<Element>();
    const inUse = (one: Element): boolean => { for (let up = above(one); up; up = above(up)) if (done.has(up)) return true; return false; };
    let steps = 0;
    let more = 0;
    let canvas = 0;
    let shut = 0;
    const frames: string[] = [];
    for (const one of walk(document.documentElement)) {
      if (++steps > 40_000) break;
      const tag = tagOf(one);
      if (/^(head|script|style|noscript|template|title|meta|link|br|option|path|g)$/.test(tag)) continue;
      const rect = box(one);
      const inside = rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth;
      if (tag === 'canvas' && rect.width > 100 && rect.height > 60 && inside) canvas++;
      if (tag.includes('-') && !root(one) && !safe(one).childElementCount && !safe(one).textContent?.trim() && rect.width > 30 && rect.height > 15 && inside) shut++;
      if (tag === 'iframe' && rect.width > 30 && rect.height > 30 && inside) { frames.push(clean((one as HTMLIFrameElement).src, 300)); continue; }
      const use = isUse(one) && tag !== 'label';
      let words = '';
      if (!use) for (const child of safe(one).childNodes) if (child.nodeType === 3) words += (child as Text).data;
      if (!use && !words.trim() && !(tag === 'img' && attribute(one, 'alt'))) continue;
      if (inUse(one)) continue;
      // only an element with a place of its own can be outside of the window
      if (!inside) { if (use) done.add(one); continue; }
      if (!readable(one, rect) && !(use && rect.width > 2 && rect.height > 2 && Element.prototype.checkVisibility.call(one, { visibilityProperty: true, opacityProperty: true }))) continue;
      if (use) done.add(one);
      if (lines.length >= most) { more++; continue; }
      const input = one as HTMLInputElement;
      const field = isField(one);
      const href = hrefOf(one);
      const hidden = field && closed(one);
      lines.push({
        selector: named(one), text: field ? calledOf(one) : clean(use ? (safe(one) as HTMLElement).innerText || input.value || namesOf(one) : tag === 'img' ? attribute(one, 'alt') : words, 300), field,
        ...(field && { value: hidden ? '' : valueOf(one).slice(0, 200), hidden: hidden && valueOf(one) !== '' }), ...(/^(checkbox|radio)$/.test(kindOf(one)) && { text: calledOf(one), checked: input.checked }),
        ...(tag === 'select' && { options: [...(one as unknown as HTMLSelectElement).options].slice(0, 30).map((option) => clean(option.text, 60)) }), ...(href && { href }), ...(input.disabled === true && { disabled: true }),
      });
    }
    const page = document.scrollingElement ?? document.documentElement;
    return { lines, more, canvas, shut, frames, y: scrollY, height: page.scrollHeight, window: innerHeight };
  };

  const read = (): unknown => {
    const roots = [...document.querySelectorAll('article, main, [role="main"]')].map((one) => ({ one, long: one.textContent?.length ?? 0 })).sort((a, b) => b.long - a.long);
    const from = roots[0] && roots[0].long > 500 && roots[0].long > (document.body?.textContent?.length ?? 0) * 0.3 ? roots[0].one : document.body;
    if (!from) return { text: '', canvas: 0 };
    let text = '';
    let last: Element | null = null;
    const blocks = new Map<Element, Element>();
    const blockOf = (one: Element): Element => {
      const known = blocks.get(one);
      if (known) return known;
      const up = above(one);
      const found = !up || !/^(inline|contents)/.test(getComputedStyle(one).display) ? one : blockOf(up);
      blocks.set(one, found);
      return found;
    };
    const fine = new Map<Element, boolean>();
    const end = performance.now() + 4000;
    let cut = false;
    const go = (scope: Node): void => {
      const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (performance.now() > end || text.length > 1_000_000) { cut = true; return; }
        if (node.nodeType === 1) { const inside = root(node as Element); if (inside) go(inside); continue; }
        const { data } = node as Text;
        const holder = parent(node as unknown as Element);
        if (!data.trim() || !holder || /^(script|style|noscript|template|textarea|option)$/.test(tagOf(holder)) || safe(holder).closest('nav,footer,[role="navigation"]')) continue;
        let good = fine.get(holder);
        if (good === undefined) { const range = document.createRange(); range.selectNodeContents(node); good = readable(holder, range.getBoundingClientRect()); fine.set(holder, good); }
        if (!good) continue;
        const block = blockOf(holder);
        if (last && block !== last) text += /^h[1-6]$/.test(tagOf(block)) ? '\n\n' : '\n';
        text += data.replace(/\s+/g, ' ');
        last = block;
      }
    };
    go(from);
    return { text: text.replace(/ *\n */g, '\n').trim(), cut };
  };

  /** How the page looks while the user has it. Not one word goes out: only whether there is something, and numbers that stand for what can be read on headings and buttons. */
  const present = (selector: string): unknown => {
    const seen = (one: Element): boolean => { const rect = box(one); return rect.width > 1 && rect.height > 1 && Element.prototype.checkVisibility.call(one, { visibilityProperty: true, opacityProperty: true }); };
    const marks: number[] = [];
    let half = false, open = false, steps = 0;
    for (const one of walk(document.documentElement)) {
      if (++steps > 20_000) break;
      const tag = tagOf(one);
      if (isField(one)) { if (secret(one) && seen(one) && !(one as HTMLInputElement).disabled) { if (valueOf(one) !== '') half = true; else if (!(one as HTMLInputElement).readOnly) open = true; } }
      if (marks.length >= 120 || !/^(?:h[1-6]|a|button|input|select|textarea|summary|label)$/.test(tag) || !seen(one)) continue;
      // a field counts by its name and never by what stands in it
      const words = /^(?:input|select|textarea)$/.test(tag) ? calledOf(one) : clean((safe(one) as HTMLElement).innerText, 80);
      let sum = 7;
      for (const letter of `${tag} ${words}`) sum = (sum * 31 + letter.codePointAt(0)!) % 1_000_003;
      marks.push(sum);
    }
    let there = false;
    if (selector) try {
      const one = parts(selector);
      // a solved puzzle leaves its answer in a hidden field
      const solved = [...document.querySelectorAll('[name="g-recaptcha-response"],[name="h-captcha-response"],[name="cf-turnstile-response"]')].some((it) => (it as HTMLInputElement).value !== '');
      there = seen(one) && !solved;
      if (isField(one) && there && valueOf(one) !== '') half = true;
    } catch { /* it is gone */ }
    // the keyboard is in a part of another site, where nobody of us can look
    const { activeElement: at } = document;
    let blind = false;
    if (at instanceof HTMLIFrameElement) try { blind = !at.contentDocument; } catch { blind = true; }
    return { half, open, there, blind, marks, chosen: mine.chosen, did: mine.did, ago: performance.now() - mine.at };
  };

  kept.office = {
    view, read, pointer,
    find: (selector: string) => told(() => { const { target, x, y } = spot(selector, true); return { ...describe(target), selector: named(target), x, y }; }),
    /** The page glides until the element stands where a click finds it. */
    reveal: (selector: string, soft: boolean) => told(() => { const one = parts(selector); return slide(movers(one), () => safe(one).scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }), soft); }),
    land,
    /** From here on only this element takes a click or a key, and only while it stays what it was. */
    arm: (selector: string, print: string, keys: boolean, sends: boolean) => told(() => {
      const { target, x, y } = spot(selector, true);
      if (describe(target)['print'] !== print) throw new Error('changed');
      Object.assign(state, { armed: { target, print, keys, turns: turnsOf(target) }, sends, fault: '', arrived: 0 });
      return { x, y, width: innerWidth, height: innerHeight, rect: { ...JSON.parse(JSON.stringify(box(target))) } };
    }),
    /** Here nothing may be hit: the click is meant for another frame. */
    shut: (sends: boolean) => { Object.assign(state, { armed: { target: null, print: '', keys: false, turns: [] }, sends, fault: '', arrived: 0 }); return true; },
    focus: (all: boolean) => told(() => {
      const target = state.armed?.target as HTMLInputElement | null;
      if (!target) throw new Error('changed');
      if (target.disabled || target.readOnly) throw new Error('closed');
      target.focus();
      if ((safe(target.getRootNode()) as Document).activeElement !== target) throw new Error('changed');
      if (all) { if (target.select) target.select(); else getSelection()?.selectAllChildren(target); }
      return { empty: valueOf(target) === '' };
    }),
    set: (text: string) => told(() => {
      const target = state.armed?.target as HTMLInputElement | HTMLSelectElement | null;
      if (!target || !same()) throw new Error('changed');
      if (target.disabled) throw new Error('closed');
      if (target instanceof HTMLSelectElement) {
        const wanted = clean(text, 300).toLowerCase();
        const found = [...target.options].find((option) => clean(option.text, 300).toLowerCase() === wanted) ?? [...target.options].find((option) => option.value === text);
        if (!found) throw new Error('no option');
        target.value = found.value;
      } else target.value = text;
      const worked = target.value !== '' || text === '';
      for (const name of ['input', 'change']) target.dispatchEvent(new Event(name, { bubbles: true, composed: true }));
      if (!worked) throw new Error('no value');
      return { done: true };
    }),
    done: () => { const { fault, arrived } = state; Object.assign(state, { armed: null, fault: '', arrived: 0 }); return { fault, arrived }; },
    /** What was allowed to be sent has been sent. */
    calm: () => { state.sends = false; return true; },
    /** The user takes the page, or gives it back. What has the cursor then may already hold a letter of the user. */
    hold: (on: boolean) => { if (on && !state.user) Object.assign(mine, { did: 0, at: 0, chosen: false }); state.user = on; if (on) { if (trip) cancelAnimationFrame(trip.frame); trip = null; pointer.away(); state.armed = null; const { activeElement: at } = document; if (at && isField(at)) own.add(at); } return true; },
    present: (selector: string) => present(selector),
    /** Places of the window whose picture nobody but the user may see. */
    dark: () => { const found: unknown[] = []; let steps = 0; for (const one of walk(document.documentElement)) { if (++steps > 40_000) break; if (isField(one) && closed(one) && valueOf(one) !== '') { const { x, y, width, height } = box(one); if (width > 0 && y + height > 0 && y < innerHeight) found.push({ x, y, width, height }); } } return { rects: found.slice(0, 50), width: innerWidth, height: innerHeight }; },
    scroll: (way: number, soft: boolean) => { const page = document.scrollingElement ?? document.documentElement; return slide([page], () => page.scrollBy({ top: way * innerHeight * 0.85, behavior: 'instant' }), soft); },
    has: (words: string) => { const wanted = clean(words, 300).toLowerCase(); return clean(document.body?.innerText ?? '', 2_000_000).toLowerCase().includes(wanted); },
    /** A field still holds something somebody typed. */
    filled: () => [...document.querySelectorAll('input,textarea')].some((one) => isField(one) && (one as HTMLInputElement).value !== (one as HTMLInputElement).defaultValue),
  };
}

/** `user`: the user has the page when it begins. */
export const officeScript = (user: boolean): string => `((helpers) => (${office.toString()})(helpers, (${wording.toString()})(${JSON.stringify(SECRET)}), (${pointerIn.toString()})(helpers, (${paths.toString()})()), ${still.toString()}, ${user}))((${helpers.toString()})())`;
export const call = (name: string, ...args: unknown[]): string => `globalThis.office?.${name}(${args.map((one) => JSON.stringify(one)).join(', ')})`;
