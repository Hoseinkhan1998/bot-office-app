// Asks once before chats are deleted for good, and says plainly what goes and what stays.
import { useEffect, useRef, useState } from 'react';
import type { Deleting } from '../../../shared/engine-types';
import { deleteChats, engine, openConversation, useOffice } from '../store';
import { number, useText } from '../text';
import { short } from './Chats';
import { ApartLine, Dialog, dirOf, Icon, nameOf } from './parts';

/** `all`: every archived chat, not one that the CEO chose by name. */
export function DeleteWindow({ chats, all = false, onClose }: { chats: string[]; all?: boolean; onClose: () => void }) {
  const text = useText();
  const state = useOffice((office) => office.state);
  const [found, setFound] = useState<Deleting[] | null>(null);
  const [forks, setForks] = useState(false);
  const [busy, setBusy] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  // whoever presses Enter without reading has deleted nothing
  useEffect(() => cancel.current?.focus(), []);
  // work may begin, end or be thrown away while this is open
  useEffect(() => {
    let here = true;
    void engine.beforeDelete(chats).then((now) => { if (!here || busy) return; if (now.some((one) => !one.fork)) setFound(now); else onClose(); }, () => { if (here) onClose(); });
    return () => { here = false; };
  }, [state]);
  const title = state.conversations.find((one) => one.id === chats[0])?.title ?? '';
  const [name] = useState(title);
  const words = text.deleting;
  const mine = (found ?? []).filter((one) => forks || !one.fork);
  const under = (found ?? []).filter((one) => one.fork).length;
  const unjoined = mine.flatMap((one) => one.unjoined);
  const go = async (): Promise<void> => {
    setBusy(true);
    if (await deleteChats(chats, forks, mine.map((one) => one.id))) onClose(); else setBusy(false);
  };
  return (
    <Dialog title={all ? words.askAll(number(chats.length)) : words.ask} onClose={() => { if (!busy) onClose(); }} footer={<>
      <button type="button" ref={cancel} data-do="cancel" disabled={busy} onClick={onClose}>{text.cancel}</button>
      <button type="button" className="danger" data-do="delete" disabled={!found || busy || unjoined.length > 0} onClick={() => void go()}><Icon name="bin" />{busy ? words.goes : mine.length > 1 ? words.many(number(mine.length)) : words.one}</button>
    </>}>
      <div className="deleting">
        {!all && <p className="named" dir={dirOf(name)}>{name}</p>}
        <p><b>{words.forGood}</b> {words.files}</p>
        {unjoined.length === 0 && mine.some((one) => one.busy) && <p>{words.works}</p>}
        {under > 0 && <label className="tick"><input type="checkbox" checked={forks} disabled={busy} onChange={(event) => setForks(event.target.checked)} /><span>{words.forks(number(under))}<small>{forks ? words.forksGo : words.forksStay}</small></span></label>}
        {unjoined.length > 0 && <div className="card trouble">
          <b>{words.unjoined}</b><p>{words.unjoinedNote}</p>
          {unjoined.map((task) => <div key={task.id} className="lying"><p><bdi>{task.title}</bdi> · {nameOf(state, task.to, text)} <button type="button" className="text" onClick={() => { onClose(); useOffice.setState((old) => ({ chat: old.chat === 'closed' ? 'beside' : old.chat })); void openConversation(task.conversationId); }}>{text.openChat}: {short(state.conversations.find((one) => one.id === task.conversationId)?.title ?? '')}</button></p><ApartLine task={task} /></div>)}
        </div>}
        <p className="soft">{words.tools}{state.oldCopy && ` ${words.oldCopy}`}</p>
      </div>
    </Dialog>
  );
}
