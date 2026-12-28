// The floors of the building: what a ride shows, and the quiet column of buttons at the edge of the office.
import { useEffect, useMemo, useRef } from 'react';
import { floorsOf } from '../../../shared/office/floors';
import { shown } from '../ride';
import { openProject, useOffice } from '../store';
import { number, useText } from '../text';

export function RidePictures() {
  return <>
    <canvas className="ride-still" hidden aria-hidden="true" ref={(node) => { shown.still = node; }} />
    <div className="ride-slab" hidden aria-hidden="true" ref={(node) => { shown.slab = node; }}><i /><i /></div>
  </>;
}

export function Floors() {
  const text = useText();
  const state = useOffice((office) => office.state);
  const floors = useMemo(() => floorsOf(state).reverse(), [state]);
  const list = useRef<HTMLElement>(null);
  useEffect(() => { list.current?.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' }); }, [state.home, floors.length]);
  if (floors.length < 2) return null;
  return (
    <nav className="floors" aria-label={text.floors.list} ref={list}>
      {floors.map((one) => {
        const news = one.waits ? text.floors.waits : one.works ? text.floors.works : '';
        return (
          <button key={one.id} type="button" aria-current={one.id === state.home} data-news={one.waits ? 'waits' : one.works ? 'works' : undefined}
            aria-label={`${text.floors.floor(number(one.number))}: ${one.name}${news && ` · ${news}`}`} title={`${one.name}${news && `\n${news}`}`} onClick={() => { if (one.id !== state.home) openProject(one.id); }}>
            {number(one.number)}
          </button>
        );
      })}
    </nav>
  );
}
