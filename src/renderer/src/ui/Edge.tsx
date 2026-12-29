// The border between two columns: dragged, moved with the arrow keys, and back to the usual width with a double click.
import { useState } from 'react';
import type { Which } from '../../../shared/columns';
import { resize, useColumns } from '../columns';
import { useText } from '../text';

const STEP = 16;

export function Edge({ which }: { which: Which }) {
  const text = useText();
  const edge = useColumns((now) => now.layout.edges[which]);
  const [held, setHeld] = useState<{ x: number; width: number } | null>(null);
  if (!edge) return null;
  // the browser grows to the left, the others to the right; in Persian the list lies to the right of its border
  const side = which === 'browser' || (which === 'list' && text.right) ? -1 : 1;
  const to = (width: number): void => resize(which, Math.max(edge.min, Math.min(edge.max, width)));
  return (
    <div className="edge" data-which={which} data-held={held !== null} role="separator" tabIndex={0} aria-orientation="vertical" aria-label={text.edges[which]} title={text.edgeNote}
      aria-valuenow={edge.value} aria-valuemin={edge.min} aria-valuemax={edge.max}
      onPointerDown={(event) => { if (event.button !== 0) return; event.preventDefault(); event.currentTarget.focus({ focusVisible: false } as FocusOptions); event.currentTarget.setPointerCapture(event.pointerId); setHeld({ x: event.clientX, width: edge.value }); }}
      onPointerMove={(event) => { if (!held) return; if (!(event.buttons & 1)) return setHeld(null); to(held.width + side * (event.clientX - held.x)); }}
      onPointerUp={(event) => { if (held) to(held.width + side * (event.clientX - held.x)); setHeld(null); }} onLostPointerCapture={() => setHeld(null)}
      onDoubleClick={() => resize(which, null)}
      onKeyDown={(event) => {
        const way = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
        if (way) to(edge.value + way * side * STEP * (event.shiftKey ? 4 : 1));
        else if (event.key === 'Home' || event.key === 'Enter') resize(which, null);
        else return;
        event.preventDefault(); event.stopPropagation();
      }} />
  );
}
