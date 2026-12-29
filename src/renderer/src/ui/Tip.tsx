// The small label of a button that has only an icon: soon under the mouse, at once under the keyboard, and gone with its button.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useColumns } from '../columns';

const SOON = 300;
const GAP = 6;

/** A label beside `of`: below or above it, and rather not on a page of the browser, which lies above everything of ours. */
export function Tips() {
  const [of, setOf] = useState<HTMLElement | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let under: HTMLElement | null = null;
    const near = (target: EventTarget | null): HTMLElement | null => (target instanceof Element ? target.closest<HTMLElement>('[data-tip]') : null);
    const gone = (): void => { clearTimeout(timer); under = null; setOf(null); };
    const over = (event: PointerEvent): void => {
      const now = near(event.target);
      if (now === under) return;
      gone();
      under = now;
      if (now && event.pointerType !== 'touch') timer = setTimeout(() => { if (now.isConnected) setOf(now); }, SOON);
    };
    const focus = (event: FocusEvent): void => { const now = near(event.target); if (now?.matches(':focus-visible')) { clearTimeout(timer); under = now; setOf(now); } };
    const out = (event: PointerEvent): void => { if (!event.relatedTarget) gone(); };
    const all = { capture: true };
    document.addEventListener('pointerover', over, all);
    document.addEventListener('pointerout', out, all);
    document.addEventListener('focusin', focus, all);
    for (const what of ['focusout', 'pointerdown', 'keydown', 'wheel'] as const) document.addEventListener(what, gone, all);
    window.addEventListener('blur', gone);
    window.addEventListener('resize', gone);
    return () => {
      gone();
      document.removeEventListener('pointerover', over, all);
      document.removeEventListener('pointerout', out, all);
      document.removeEventListener('focusin', focus, all);
      for (const what of ['focusout', 'pointerdown', 'keydown', 'wheel'] as const) document.removeEventListener(what, gone, all);
      window.removeEventListener('blur', gone);
      window.removeEventListener('resize', gone);
    };
  }, []);
  // a button that leaves takes its label along
  useEffect(() => {
    if (!of) return;
    const timer = setInterval(() => { if (!of.isConnected || !of.checkVisibility({ visibilityProperty: true }) || !of.matches(':hover, :focus-visible')) setOf(null); }, 100);
    return () => clearInterval(timer);
  }, [of]);
  return of && <Tip key={of.dataset['tip']} of={of} />;
}

function Tip({ of }: { of: HTMLElement }) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ x: number; y: number } | null>(null);
  const { tip = '', keys } = of.dataset;
  useLayoutEffect(() => {
    const label = ref.current!;
    label.showPopover();
    const at = of.getBoundingClientRect(), { width, height } = label.getBoundingClientRect();
    const page = document.querySelector('.browser .screen')?.getBoundingClientRect();
    const onPage = (y: number, x: number): boolean => page !== undefined && x + width > page.left && x < page.right && y + height > page.top && y < page.bottom;
    const x = Math.max(4, Math.min(at.left + at.width / 2 - width / 2, innerWidth - width - 4));
    const spots = [at.bottom + GAP, at.top - height - GAP].filter((y) => y >= 2 && y + height <= innerHeight - 2);
    const y = spots.find((one) => !onPage(one, x)) ?? spots[0] ?? 2;
    setPlace({ x, y });
    if (!onPage(y, x)) return;
    useColumns.setState((old) => ({ above: old.above + 1 }));
    return () => useColumns.setState((old) => ({ above: old.above - 1 }));
  }, [of]);
  return <div ref={ref} popover="manual" role="tooltip" className="hint" style={place ? { left: place.x, top: place.y } : { visibility: 'hidden' }}>{tip}{keys && <kbd dir="ltr">{keys}</kbd>}</div>;
}
