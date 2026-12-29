// A small window above the box, opened by a button of it.
import { useEffect, useRef, type ReactNode } from 'react';

export const focusBox = (): void => { setTimeout(() => document.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus(), 0); };

export type Which = 'plus' | 'model' | 'level' | 'memory' | 'branch';
/** A small window above the box, opened by its button. */
export function Pop({ which, open, onOpen, label, face, className, children }: { which: Which; open: Which | null; onOpen: (which: Which | null) => void; label: string; face: ReactNode; className: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const here = open === which;
  useEffect(() => {
    if (!here) return;
    box.current?.querySelector<HTMLElement>('.pop button, .pop select, .pop input')?.focus();
    const away = (event: PointerEvent): void => { if (!box.current?.contains(event.target as Node)) onOpen(null); };
    window.addEventListener('pointerdown', away, true);
    return () => window.removeEventListener('pointerdown', away, true);
  }, [here]);
  return (
    <div className="popper" ref={box} onKeyDown={(event) => {
      if (!here) return;
      if (event.key === 'Escape') { event.stopPropagation(); onOpen(null); focusBox(); }
      if (which === 'plus' && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        event.preventDefault();
        const all = [...box.current!.querySelectorAll<HTMLElement>('.pop button:not(:disabled)')];
        all[(all.indexOf(document.activeElement as HTMLElement) + (event.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
      }
    }}>
      <button type="button" className={className} aria-haspopup={which === 'plus' ? 'menu' : 'dialog'} aria-expanded={here} aria-label={label} data-tip={label} onClick={() => onOpen(here ? null : which)}>{face}</button>
      {here && <div className="pop" data-pop={which} role={which === 'plus' ? 'menu' : 'dialog'} aria-label={label}>{children}</div>}
    </div>
  );
}
