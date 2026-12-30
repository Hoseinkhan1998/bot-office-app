// A long message of the user, folded to its first lines. What counts is its height on the screen.
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { folds } from '../../../shared/folds';
import { useText } from '../text';

/** What the user opened in the chat that is open; another chat begins folded. */
const opened = { chat: '', all: new Set<number>() };

/** The list of messages makes the change, because it knows what must stay where it is on the screen. */
export const folding = { change: (_message: HTMLElement, change: () => void): void => change() };

export function Long({ chat, seq, dir, children }: { chat: string; seq: number; dir: 'rtl' | 'ltr' | undefined; children: ReactNode }) {
  const text = useText();
  const ref = useRef<HTMLParagraphElement>(null);
  const [long, setLong] = useState(false);
  if (opened.chat !== chat) { opened.chat = chat; opened.all.clear(); }
  const [open, setOpen] = useState(() => opened.all.has(seq));
  useLayoutEffect(() => {
    const box = ref.current!;
    const measure = (): boolean => folds(box.scrollHeight, parseFloat(getComputedStyle(box).lineHeight));
    // both run before anything is painted, so nobody sees it whole for a moment
    setLong(measure());
    const watch = new ResizeObserver(() => { if (box.clientWidth) flushSync(() => setLong(measure())); });
    watch.observe(box);
    return () => watch.disconnect();
  }, [children]);
  const turn = (): void => {
    if (open) opened.all.delete(seq); else opened.all.add(seq);
    folding.change(ref.current!.closest('article')!, () => flushSync(() => setOpen(!open)));
  };
  return <>
    <p ref={ref} dir={dir} data-folded={long && !open}>{children}</p>
    {long && <button type="button" className="text unfold" aria-expanded={open} onClick={turn}>{open ? text.foldUp : text.unfold}</button>}
  </>;
}
