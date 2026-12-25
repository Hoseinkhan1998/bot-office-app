// Drawing on a page that stands still: what is drawn here is exactly what goes into the picture.
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import type { Mark, Spot } from '../../../shared/browser-types';
import { useText } from '../text';
import { attach, browser, stopMarking, useWeb } from '../web';
import { dirOf, Icon, IconButton } from './parts';

/** A mark while it is on the page: with the way of the pen. */
export interface Drawn extends Mark { points: Spot[] }

/** Less than this is a click and no drawing. */
const CLICK = 5;

const boxOf = (points: Spot[]): Pick<Mark, 'x' | 'y' | 'width' | 'height'> => {
  const xs = points.map((one) => one.x), ys = points.map((one) => one.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
};

/** Draws the marks on a picture whose one pixel of the page is `scale` pixels wide. */
export function paint(on: CanvasRenderingContext2D, marks: Drawn[], scale: number, width: number, height: number): void {
  const style = getComputedStyle(document.documentElement);
  const pen = style.getPropertyValue('--pen'), rim = style.getPropertyValue('--pen-rim');
  on.setTransform(scale, 0, 0, scale, 0, 0);
  on.lineJoin = on.lineCap = 'round';
  for (const one of marks) {
    const way = new Path2D();
    if (one.shape === 'frame' || one.shape === 'element') way.roundRect(one.x, one.y, one.width, one.height, 6);
    else if (one.shape === 'oval') way.ellipse(one.x + one.width / 2, one.y + one.height / 2, one.width / 2, one.height / 2, 0, 0, 2 * Math.PI);
    else {
      one.points.forEach(({ x, y }, i) => (i ? way.lineTo(x, y) : way.moveTo(x, y)));
      if (one.shape === 'arrow') {
        const from = one.points[0]!, tip = one.points.at(-1)!;
        const turn = Math.atan2(tip.y - from.y, tip.x - from.x);
        for (const side of [-0.5, 0.5]) { way.moveTo(tip.x, tip.y); way.lineTo(tip.x - 16 * Math.cos(turn + side), tip.y - 16 * Math.sin(turn + side)); }
      }
    }
    // a light rim under the line, so that it is seen on every ground
    on.strokeStyle = rim; on.lineWidth = 6.5; on.stroke(way);
    on.strokeStyle = pen; on.lineWidth = 3.5; on.stroke(way);
  }
  for (const one of marks) {
    const { x, y } = badge(one, width, height);
    on.fillStyle = rim; on.beginPath(); on.arc(x, y, 13.5, 0, 2 * Math.PI); on.fill();
    on.fillStyle = pen; on.beginPath(); on.arc(x, y, 12, 0, 2 * Math.PI); on.fill();
    on.fillStyle = rim; on.font = "700 14px 'Vazirmatn Variable', 'Segoe UI', sans-serif"; on.textAlign = 'center'; on.textBaseline = 'middle'; on.direction = 'ltr';
    on.fillText(String(one.n), x, y + 1);
    if (!one.word) continue;
    on.font = "600 14px 'Vazirmatn Variable', 'Segoe UI', sans-serif"; on.direction = dirOf(one.word);
    const wide = on.measureText(one.word).width + 18;
    const left = x + 18 + wide > width ? Math.max(2, x - 18 - wide) : x + 18;
    on.fillStyle = rim; on.beginPath(); on.roundRect(left - 1.5, y - 14.5, wide + 3, 29, 9); on.fill();
    on.fillStyle = pen; on.beginPath(); on.roundRect(left, y - 13, wide, 26, 8); on.fill();
    on.fillStyle = rim; on.fillText(one.word, left + wide / 2, y + 1);
  }
}

/** Where the number of a mark stands: above a frame, so that it covers nothing of what is meant, and never outside the picture. */
function badge(one: Drawn, width: number, height: number): Spot {
  const start = one.shape === 'line' || one.shape === 'arrow' ? one.points[0]! : { x: one.x + 10, y: one.y - 15 };
  return { x: Math.min(width - 15, Math.max(15, start.x)), y: Math.min(height - 15, Math.max(15, start.y)) };
}

const TOOLS = [['frame', 'square'], ['oval', 'oval'], ['line', 'line'], ['arrow', 'arrow']] as const;

/** The tools, in the place where the other tools for pages stand. */
export function MarkTools() {
  const text = useText().web.marks;
  const marking = useWeb((now) => now.marking)!;
  const { tool, marks } = marking;
  const change = (some: Partial<typeof marking>): void => useWeb.setState((old) => ({ marking: old.marking && { ...old.marking, ...some } }));
  const [busy, setBusy] = useState(false);
  const add = async (): Promise<void> => {
    setBusy(true);
    const { page, picture, width, height } = marking.frozen;
    const image = new Image();
    image.src = `data:image/jpeg;base64,${picture}`;
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight });
    const on = canvas.getContext('2d')!;
    on.drawImage(image, 0, 0);
    paint(on, marks, image.naturalWidth / width, width, height);
    const done = canvas.toDataURL('image/jpeg', 0.92).split(',')[1]!;
    stopMarking();
    attach({ kind: 'marked', page, picture: done, width, height, marks: marks.map(({ points: _p, ...one }) => one) });
  };
  return (
    <div className="bar tell" role="toolbar" aria-label={text.title}>
      <span className="group" role="group" aria-label={text.title}>{TOOLS.map(([shape, icon]) => <IconButton key={shape} icon={icon} label={text.shapes[shape]} aria-pressed={tool === shape} onClick={() => change({ tool: shape })} />)}</span>
      <IconButton icon="undo" label={text.undo} disabled={!marks.length} onClick={() => change({ marks: marks.slice(0, -1), writing: null })} />
      <IconButton icon="bin" label={text.clear} disabled={!marks.length} onClick={() => change({ marks: [], writing: null })} />
      <span className="soft grow">{text.help}</span>
      <button type="button" onClick={stopMarking}>{text.cancel}</button>
      <button type="button" className="main" disabled={!marks.length || busy} onClick={() => void add()}><Icon name="chat" />{text.add}</button>
    </div>
  );
}

/** The page as a picture, and the pen over it. */
export function MarkSheet() {
  const text = useText().web.marks;
  const marking = useWeb((now) => now.marking)!;
  const { frozen, tool, marks, writing } = marking;
  const sheet = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [room, setRoom] = useState({ width: 1, height: 1 });
  const [way, setWay] = useState<Spot[] | null>(null);
  useLayoutEffect(() => {
    const box = sheet.current!.parentElement!;
    const tell = (): void => setRoom({ width: box.clientWidth, height: box.clientHeight });
    tell();
    const watch = new ResizeObserver(tell);
    watch.observe(box);
    return () => watch.disconnect();
  }, []);
  const scale = Math.min(1, room.width / frozen.width, room.height / frozen.height);
  const change = (some: Partial<typeof marking>): void => useWeb.setState((old) => ({ marking: old.marking && { ...old.marking, ...some } }));

  const shapeOf = (points: Spot[], n: number): Drawn => ({ n, shape: tool, points: tool === 'arrow' ? [points[0]!, points.at(-1)!] : points, ...boxOf(tool === 'line' ? points : [points[0]!, points.at(-1)!]), selector: '', text: '', word: '' });
  const next = (marks.at(-1)?.n ?? 0) + 1;
  useLayoutEffect(() => {
    const on = canvas.current!;
    on.width = Math.round(frozen.width * scale * devicePixelRatio); on.height = Math.round(frozen.height * scale * devicePixelRatio);
    // the word is being written in a field of its own
    const shown = marks.map((one) => (one.n === writing ? { ...one, word: '' } : one));
    paint(on.getContext('2d')!, way && way.length > 1 ? [...shown, shapeOf(way, next)] : shown, scale * devicePixelRatio, frozen.width, frozen.height);
  });
  useEffect(() => {
    const key = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (useWeb.getState().marking?.writing) change({ writing: null }); else stopMarking(); }
      if (event.key.toLowerCase() === 'z' && (event.ctrlKey || event.metaKey) && !(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLTextAreaElement)) { event.preventDefault(); const now = useWeb.getState().marking!; change({ marks: now.marks.slice(0, -1), writing: null }); }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);

  const spot = (event: PointerEvent): Spot => {
    const box = canvas.current!.getBoundingClientRect();
    return { x: Math.min(frozen.width, Math.max(0, (event.clientX - box.x) / scale)), y: Math.min(frozen.height, Math.max(0, (event.clientY - box.y) / scale)) };
  };
  const finish = async (event: PointerEvent): Promise<void> => {
    if (!way) return;
    const points = [...way, spot(event)];
    setWay(null);
    const { width, height } = boxOf(points);
    if (width < CLICK && height < CLICK) {
      const touched = marks.findLast((one) => { const at = badge(one, frozen.width, frozen.height); return Math.hypot(at.x - points[0]!.x, at.y - points[0]!.y) < 15; });
      if (touched) return change({ writing: touched.n });
      const { x, y } = points[0]!;
      const found = await browser.under({ ...frozen.scroll, x, y, width: 0, height: 0 }).catch(() => null);
      if (!found) return;
      const left = Math.max(1, found.rect.x), top = Math.max(1, found.rect.y);
      put({ n: next, shape: 'element', points: [], x: left, y: top, width: Math.min(frozen.width - 1, found.rect.x + found.rect.width) - left, height: Math.min(frozen.height - 1, found.rect.y + found.rect.height) - top, selector: found.selector, text: found.text, word: '' });
      return;
    }
    const mark = shapeOf(points, next);
    // an arrow means what its tip touches
    const place = tool === 'arrow' ? { ...points.at(-1)!, width: 0, height: 0 } : { x: mark.x, y: mark.y, width: mark.width, height: mark.height };
    put(mark);
    const found = await browser.under({ ...frozen.scroll, ...place }).catch(() => null);
    if (found) useWeb.setState((old) => ({ marking: old.marking && { ...old.marking, marks: old.marking.marks.map((one) => (one.n === mark.n ? { ...one, selector: found.selector, text: found.text } : one)) } }));
  };
  const put = (mark: Drawn): void => useWeb.setState((old) => ({ marking: old.marking && { ...old.marking, marks: [...old.marking.marks, mark], writing: mark.n } }));

  const written = marks.find((one) => one.n === writing);
  const at = written && badge(written, frozen.width, frozen.height);
  return (
    <div className="sheet" ref={sheet} style={{ width: frozen.width * scale, height: frozen.height * scale }}>
      <img src={`data:image/jpeg;base64,${frozen.picture}`} alt="" draggable={false} />
      <canvas ref={canvas} aria-label={text.help}
        onPointerDown={(event) => { if (event.button !== 0) return; event.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); change({ writing: null }); event.currentTarget.setPointerCapture(event.pointerId); setWay([spot(event)]); }}
        onPointerMove={(event) => { if (way) setWay([...way, spot(event)]); }}
        onPointerUp={(event) => void finish(event)} onPointerCancel={() => setWay(null)} />
      {written && at && <input key={written.n} autoFocus dir="auto" maxLength={80} value={written.word} placeholder={text.word} aria-label={`${text.word} ${written.n}`}
        style={{ top: at.y * scale - 17, ...(at.x * scale + 18 + 210 > frozen.width * scale ? { right: Math.max(0, (frozen.width - at.x) * scale + 18) } : { left: at.x * scale + 18 }) }}
        onChange={(event) => change({ marks: marks.map((one) => (one === written ? { ...one, word: event.target.value } : one)) })}
        onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); change({ writing: null }); } }} />}
    </div>
  );
}
