// Full access: the one question before somebody gets it, and what whoever had it before must know once.
import { useState } from 'react';
import { isFree, type EmployeeInput } from '../../../shared/engine-types';
import { act, engine, useOffice } from '../store';
import { useText } from '../text';
import { Dialog, Face, type Person } from './parts';

/** Asked once for each person, in plain words. */
export function FullSure({ name, onYes, onClose }: { name: string; onYes: () => void; onClose: () => void }) {
  const text = useText().full;
  return (
    <Dialog title={text.sureTitle(name)} onClose={onClose} footer={<><span className="grow" /><button type="button" onClick={onClose}>{text.no}</button><button type="button" data-do="full-yes" onClick={onYes}>{text.yes}</button></>}>
      <div className="fields full-access"><p>{text.sure(name)}</p><ul>{text.points.map((one) => <li key={one}>{one}</li>)}</ul></div>
    </Dialog>
  );
}

/** Who had the level before it meant everything, and still works by the old questions. */
const before = (people: Person[]): Person[] => people.filter((one) => one.id !== 'pm' && one.level === 'full' && !isFree(one));

/** Quiet, and there until it is answered. */
export function FullSign({ line = false }: { line?: boolean }) {
  const text = useText();
  const people = before(useOffice((office) => office.state.employees));
  if (!people.length) return null;
  return <button type="button" className={line ? 'full-line' : 'fresh full-sign'} onClick={() => useOffice.setState({ window: { kind: 'full' } })}>{text.full.sign(people.map((one) => one.name).join(text.comma))}</button>;
}

export function FullWindow({ onClose }: { onClose: () => void }) {
  const text = useText();
  const people = before(useOffice((office) => office.state.employees));
  const [busy, setBusy] = useState(false);
  const agree = async (): Promise<void> => {
    setBusy(true);
    const done = await act(async () => {
      for (const { activity: _a, taskId: _t, removed: _r, ...person } of people) await engine.saveEmployee({ ...person, agreed: true } satisfies EmployeeInput);
      return true;
    });
    setBusy(false);
    if (done) onClose();
  };
  return (
    <Dialog title={text.full.newTitle} onClose={onClose} footer={<><span className="grow" /><button type="button" onClick={onClose}>{text.full.later}</button><button type="button" className="main" data-do="full-agree" disabled={busy || !people.length} onClick={() => void agree()}>{text.full.agree}</button></>}>
      <div className="fields full-access">
        <p>{text.full.newNote}</p>
        <ul>{text.full.points.map((one) => <li key={one}>{one}</li>)}</ul>
        {people.map((one) => <div key={one.id} className="row"><Face look={one.look} size={30} /><span className="grow"><b><bdi>{one.name}</bdi></b> <span className="soft"><bdi>{one.title}</bdi></span></span><button type="button" onClick={() => useOffice.setState({ window: { kind: 'person', id: one.id } })}>{text.full.change}</button></div>)}
        <p className="soft">{text.full.until}</p>
      </div>
    </Dialog>
  );
}
