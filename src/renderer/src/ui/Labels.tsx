// Role titles over the robots, what the pointer finds in the office, and the camera's way to a person.
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { create } from 'zustand';
import { clampView, DEFAULT_VIEW, drop, project, screenOf } from '../../../shared/camera';
import { EMPLOYEE_DESKS } from '../../../shared/office/spots';
import type { Actor } from '../../../shared/office/world';
import { demo, world } from '../office';
import { personKey, useOffice, worksOf } from '../store';
import { number, TOOLS, useText } from '../text';
import { SIGN } from '../scene/Sign';
import { FOLLOW, live, onPress, useView } from '../view';
import { Face } from './parts';

type Hit = { kind: 'person' | 'works' | 'mark' | 'desk' | 'sign'; id: string };
const useHover = create<{ hit: Hit | null; x: number; y: number }>()(() => ({ hit: null, x: 0, y: 0 }));

interface Box { x: number; y: number; w: number; h: number }
interface Label { node: HTMLElement; w: number; h: number; raise: number; box: Box | null }
const labels = new Map<string, Label>();
let size = { width: 1, height: 1 };

const at = (point: readonly [number, number, number]): [number, number] => {
  const { x, y } = screenOf(live.view, size.width, size.height, point);
  return [x * size.width, y * size.height];
};
const STANDING = 0.75;
const headOf = (actor: Actor): number => (STANDING + (actor.hips - STANDING) * actor.sit + 0.86) * actor.desk.scale;
const markOf = (actor: Actor): [number, number, number] => [actor.x, (STANDING + (actor.hips - STANDING) * actor.sit + 1.04) * actor.desk.scale, actor.z];
const marked = (actor: Actor): boolean => ['waiting', 'done', 'error'].includes(actor.activity);
const overlap = (a: Box, b: Box): boolean => a.x < b.x + b.w + 6 && b.x < a.x + a.w + 6 && a.y < b.y + b.h + 4 && b.y < a.y + a.h + 4;

/** Runs with the office's own frames, so that a title never lags behind its robot. */
export function LabelDriver() {
  const viewport = useThree((state) => state.size);
  useFrame((_, delta) => {
    size = viewport;
    const placed: Box[] = [];
    // the buttons of the floors stand at one side
    const { projects, settings } = useOffice.getState().state, room = projects.length > 1 ? 60 : 2, side = settings.language === 'fa' ? { left: room, right: 2 } : { left: 2, right: room };
    // those in front choose first; whoever is behind moves up
    for (const actor of [...world.actors.values()].sort((a, b) => b.z - a.z)) {
      const label = labels.get(actor.id);
      if (!label) continue;
      const [x, y] = at([actor.x, headOf(actor) + (marked(actor) ? 0.36 : 0.12) * actor.desk.scale, actor.z]);
      const shown = actor.where !== 'queued' && actor.where !== 'gone' && actor.fade > 0.5 && x > 0 && x < size.width && y > 0 && y < size.height + label.h;
      label.node.style.visibility = shown ? 'visible' : 'hidden';
      label.box = null;
      if (!shown) continue;
      const home = Math.max(2, y - label.h);
      // comes down softly once there is room again
      const box: Box = { x: Math.min(Math.max(side.left, x - label.w / 2), size.width - label.w - side.right), y: home - label.raise * Math.exp(-delta / 0.15), w: label.w, h: label.h };
      for (let tries = 0; tries < 12; tries++) {
        const other = placed.find((one) => overlap(box, one));
        if (!other) break;
        box.y = other.y - box.h - 4.5;
      }
      label.raise = home - box.y;
      label.box = box;
      placed.push(box);
      label.node.style.transform = `translate(${box.x.toFixed(1)}px, ${box.y.toFixed(1)}px)`;
    }
  });
  return null;
}

const countOf = (id: string): number => worksOf(useOffice.getState().state, id).length;

/** What is at a place in the window: a waiting mark, a title, a robot or a free desk. */
function hitAt(clientX: number, clientY: number): Hit | null {
  const box = document.querySelector('canvas')?.getBoundingClientRect();
  if (!box) return null;
  const x = clientX - box.left;
  const y = clientY - box.top;
  const people = [...world.actors.values()].filter((actor) => actor.where !== 'queued' && actor.where !== 'gone').sort((a, b) => b.z - a.z);
  for (const actor of people) {
    const [mx, my] = at(markOf(actor));
    if (actor.activity === 'waiting' && Math.hypot(mx - x, my - y) < Math.max(16, 0.16 * (at([actor.x + 1, 1, actor.z])[0] - at([actor.x, 1, actor.z])[0]))) return { kind: 'mark', id: actor.id };
  }
  for (const [id, { box: one }] of labels) if (one && x >= one.x && x <= one.x + one.w && y >= one.y && y <= one.y + one.h) return { kind: countOf(id) > 1 ? 'works' : 'person', id };
  for (const actor of people) {
    const [cx, top] = at([actor.x, headOf(actor), actor.z]);
    const [side] = at([actor.x + 0.3 * actor.desk.scale, 0.8, actor.z]);
    const [, foot] = at([actor.x, 0.12, actor.z]);
    if (Math.abs(x - cx) < Math.abs(side - cx) && y > top && y < foot) return { kind: 'person', id: actor.id };
  }
  if (!demo && useOffice.getState().state.projects.length) {
    const { at: [sx, sy, sz], width, height } = SIGN;
    const [left, top] = at([sx - width / 2, sy + height / 2, sz]), [right, low] = at([sx + width / 2, sy - height / 2, sz]);
    if (x > Math.min(left, right) && x < Math.max(left, right) && y > top && y < low) return { kind: 'sign', id: 'sign' };
  }
  if (!demo) {
    for (const desk of EMPLOYEE_DESKS) {
      if (world.desks.get(desk.id)?.owner) continue;
      const [cx, top] = at([desk.home[0], 1.15, desk.home[1]]);
      const [side] = at([desk.home[0] + 0.62, 0.6, desk.home[1]]);
      const [, foot] = at([desk.home[0], 0, desk.home[1]]);
      if (Math.abs(x - cx) < Math.abs(side - cx) && y > top && y < foot) return { kind: 'desk', id: desk.id };
    }
  }
  return null;
}

/** Whether a person is in the left half of the office now. */
export function onLeft(id: string): boolean {
  const actor = world.actors.get(id);
  return actor !== undefined && at([actor.x, 1, actor.z])[0] < size.width / 2;
}

/** Brings the camera to a person. */
export function flyTo(id: string): void {
  const actor = world.actors.get(id);
  if (!actor) return;
  const { u, v } = project(DEFAULT_VIEW, [actor.x, 0.95, actor.z]);
  useView.getState().change(() => clampView({ ...DEFAULT_VIEW, zoom: 2.3, u, v: v - drop(size.width, size.height) }, size.width, size.height), FOLLOW.glide);
}

function open(hit: Hit | null): void {
  if (demo) return;
  if (!hit || hit.id === 'ceo' || hit.kind === 'sign') useOffice.setState({ card: null });
  else if (hit.kind === 'desk') useOffice.setState({ card: null, window: { kind: 'person', desk: hit.id } });
  else if (hit.kind === 'mark') useOffice.setState((old) => ({ card: null, chat: old.chat === 'closed' ? 'beside' : old.chat }));
  else useOffice.setState({ card: hit.id, cardWorks: hit.kind === 'works' });
}

let version = 0;
world.subscribe(() => version++);
const subscribe = (changed: () => void) => world.subscribe(changed);

function Title({ id, title, more }: { id: string; title: string; more: string | null }) {
  const ref = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const node = ref.current!;
    const measure = (): void => {
      const known = labels.get(id);
      labels.set(id, { node, w: node.offsetWidth, h: node.offsetHeight, raise: known?.raise ?? 0, box: known?.box ?? null });
    };
    measure();
    void document.fonts.ready.then(() => { if (labels.get(id)?.node === node) measure(); });
    return () => { labels.delete(id); };
  }, [id, title, more]);
  // the pointer goes through to the camera; the keyboard reaches it
  return <button ref={ref} type="button" className="label" onClick={() => open({ kind: more ? 'works' : 'person', id })} onFocus={(event) => { if (event.currentTarget.matches(':focus-visible')) useHover.setState({ hit: { kind: 'person', id }, x: 0, y: 0 }); }} onBlur={() => useHover.setState({ hit: null })}>{title}{more && <b className="more">{more}</b>}</button>;
}

export function Labels() {
  useSyncExternalStore(subscribe, () => version);
  const text = useText();
  const people = useOffice((office) => office.state.employees);
  const former = useOffice((office) => office.state.former);
  const state = useOffice((office) => office.state);

  useEffect(() => {
    const canvas = document.querySelector('canvas');
    if (!canvas) return;
    let x = 0;
    let y = 0;
    let inside = false;
    let frame = 0;
    const look = (): void => {
      frame = 0;
      if (!inside) return;
      const hit = canvas.classList.contains('dragging') ? null : hitAt(x, y);
      canvas.style.cursor = hit && hit.id !== 'ceo' && hit.kind !== 'sign' && !demo ? 'pointer' : '';
      const old = useHover.getState();
      if (old.hit?.id !== hit?.id || old.hit?.kind !== hit?.kind) useHover.setState({ hit, x, y });
    };
    const move = (event: PointerEvent): void => { inside = true; x = event.clientX; y = event.clientY; frame ||= requestAnimationFrame(look); };
    const leave = (): void => { inside = false; useHover.setState({ hit: null }); };
    // people also walk to and away from a pointer that rests
    const timer = setInterval(look, 250);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerleave', leave);
    onPress.current = (px, py) => open(hitAt(px, py));
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(timer);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerleave', leave);
      onPress.current = () => {};
    };
  }, []);

  return (
    <div className="labels">
      {[...world.actors.values()].map((actor) => {
        const person = [...people, ...former].find((one) => one.id === actor.id);
        const roles: Record<string, string> = text.roles;
        const count = worksOf(state, actor.id).length;
        return <Title key={actor.id} id={actor.id} more={count > 1 ? text.works(number(count)) : null} title={actor.id === 'ceo' ? text.ceo : actor.id === 'pm' ? text.pm : (person?.title ?? roles[actor.role] ?? '')} />;
      })}
      <Tip />
    </div>
  );
}

/** Who is under the pointer and what they do now. */
function Tip() {
  const { hit } = useHover();
  const text = useText();
  const state = useOffice((office) => office.state);
  const doing = useOffice((office) => (hit ? office.doing[personKey(office.state.home, hit.id)] : undefined));
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!hit || !ref.current) return setPlace(null);
    const actor = world.actors.get(hit.id);
    const desk = EMPLOYEE_DESKS.find((one) => one.id === hit.id);
    const [x, y] = actor ? at([actor.x, headOf(actor) * 0.6, actor.z]) : desk ? at([desk.home[0], 0.9, desk.home[1]]) : at([SIGN.at[0] + SIGN.width / 2, SIGN.at[1], SIGN.at[2]]);
    const { offsetWidth: w, offsetHeight: h } = ref.current;
    const gap = hit.kind === 'sign' ? 12 : 56;
    setPlace({ left: x + gap + w < size.width ? x + gap : Math.max(8, x - gap - w), top: Math.min(Math.max(8, y - h / 2), size.height - h - 8) });
  }, [hit]);
  if (!hit || demo) return null;
  const person = state.employees.find((one) => one.id === hit.id);
  const works = person ? worksOf(state, person.id) : [];
  const task = person?.taskId ? state.tasks.find((one) => one.id === person.taskId) : undefined;
  return (
    <div ref={ref} className="tip" style={place ?? { visibility: 'hidden' }}>
      {hit.kind === 'sign' ? <bdi>{state.projects.find((one) => one.id === state.home)?.name}</bdi> : hit.kind === 'desk' ? text.hireHere : hit.id === 'ceo' ? text.ceoNote : person && <>
        <div className="who"><Face look={person.look} size={30} /><div><b>{person.id === 'pm' ? text.pm : person.name}</b><small>{person.id === 'pm' ? '' : person.title}</small></div></div>
        {person.job && <p dir="auto" className="job">{person.job}</p>}
        <p><bdi>{TOOLS[person.provider]}</bdi>{person.model && <> · <bdi>{person.model}</bdi></>}{person.effort && <> · <bdi>{person.effort}</bdi></>}</p>
        <p className="now">{text.activities[person.activity]}{task && <> · <bdi>{task.title}</bdi></>}</p>
        {works.length > 1 && <ul>{works.map((one) => <li key={one.conversationId + one.taskId}><b><bdi>{one.title ?? state.conversations.find((chat) => chat.id === one.conversationId)?.title}</bdi></b> · {one.waits ? text.waitsFor[one.waits] : text.activities[one.activity]}</li>)}</ul>}
        {doing && person.activity !== 'idle' && doing.title && <code dir="ltr">{doing.title.slice(0, 90)}</code>}
      </>}
    </div>
  );
}
