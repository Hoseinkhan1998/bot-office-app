// Taking back what a piece of work changed: the files are shown first, and nothing that changed since is touched.
import { useEffect, useState } from 'react';
import type { Backward } from '../../../shared/engine-types';
import { act, engine } from '../store';
import { number, useText } from '../text';
import { Dialog } from './parts';

export function BackwardWindow({ task, onClose }: { task: string; onClose: () => void }) {
  const text = useText();
  const say = text.box.backward;
  const [files, setFiles] = useState<Backward[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void act(() => engine.backward(task)).then((found) => setFiles(found ?? [])); }, [task]);
  const ready = files?.filter((one) => one.state === 'ready').length ?? 0;
  const go = async (): Promise<void> => {
    setBusy(true);
    const left = await act(() => engine.undoWork(task));
    setBusy(false);
    if (left) onClose();
  };
  return (
    <Dialog title={say.title} onClose={onClose} footer={<><button type="button" onClick={onClose}>{text.cancel}</button><button type="button" className="main" disabled={!ready || busy} onClick={() => void go()}>{say.go(number(ready))}</button></>}>
      <p>{say.note}</p>
      {files === null ? <p className="soft">{text.loading}</p> : !ready && <p className="soft">{say.none}</p>}
      {files && files.length > 0 && <ul className="backward">{files.map((one) => (
        <li key={one.path} data-state={one.state}><code dir="ltr">{one.path}</code><small>{one.goes ? say.states.goes : say.states[one.state]}</small></li>))}
      </ul>}
      <p className="soft">{say.outside}</p>
    </Dialog>
  );
}
