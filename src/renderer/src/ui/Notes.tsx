// What the team remembers: the line in the chat, and the two lists the CEO reads and changes.
import { useState } from 'react';
import { MOST_NOTES, NOTE_LENGTH, type EngineEvent, type Note, type Task } from '../../../shared/engine-types';
import { act, engine, useOffice, useTasks } from '../store';
import { day, number, useText } from '../text';
import { Dialog, dirOf, IconButton, nameOf } from './parts';

/** The log knows only that something happened; the words come from the note itself, as long as it is there. */
export function NoteLine({ event }: { event: EngineEvent }) {
  const text = useText();
  const { action, note: id, undo, written, projectId, about: of } = event.data as { about?: 'ceo'; action: 'added' | 'changed' | 'removed' | 'undone'; note: string; undo?: string; written: number; projectId: string | null };
  const note = useOffice((office) => office.state.notes.find((one) => one.id === id && one.at === written));
  const open = useOffice((office) => undo !== undefined && office.state.undoable.includes(undo));
  if (action === 'undone') return <p className="note">{text.noteUndone}</p>;
  const about = projectId && !of ? 'project' : 'ceo';
  return (
    <div className="noted">
      {action === 'removed' ? <span>{text.unnoted}</span> : <span>{(action === 'added' ? text.noted : text.renoted)[about]}: {note ? <bdi dir={dirOf(note.text)}>{note.text}</bdi> : text.noteOld}</span>}
      {open && <button type="button" className="text" onClick={() => void act(() => engine.undoNote(undo!))}>{text.undo}</button>}
    </div>
  );
}

function Field({ value, label, onSave, onCancel }: { value: string; label: string; onSave: (text: string) => Promise<boolean>; onCancel?: () => void }) {
  const text = useText();
  const [draft, setDraft] = useState(value);
  const send = async (): Promise<void> => { if (draft.trim() && (await onSave(draft)) && !onCancel) setDraft(''); };
  return (
    <form className="notefield" onSubmit={(event) => { event.preventDefault(); void send(); }}>
      <textarea rows={2} dir={draft ? dirOf(draft) : undefined} maxLength={NOTE_LENGTH} value={draft} autoFocus={Boolean(onCancel)} placeholder={label} aria-label={label} onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); }
          if (event.key === 'Escape' && onCancel) { event.preventDefault(); event.stopPropagation(); onCancel(); }
        }} />
      <button type="submit" disabled={!draft.trim()}>{onCancel ? text.save : text.addNote}</button>
      {onCancel && <button type="button" className="text" onClick={onCancel}>{text.cancel}</button>}
    </form>
  );
}

function Line({ note, tasks, home }: { note: Note; tasks: Task[]; /** The project a note can go back to; without one there is no switch. */ home: string | null }) {
  const text = useText();
  const state = useOffice((office) => office.state);
  const [mode, setMode] = useState<'read' | 'edit' | 'sure'>('read');
  const save = async (words: string): Promise<boolean> => { const good = (await act(() => engine.saveNote({ id: note.id, text: words }))) !== undefined; if (good) setMode('read'); return good; };
  if (mode === 'edit') return <li><Field value={note.text} label={text.edit} onSave={save} onCancel={() => setMode('read')} /></li>;
  const who = text.noteBy[note.by] ?? nameOf(state, note.by, text, note.projectId ?? tasks.find((one) => one.id === note.taskId)?.projectId);
  const task = note.taskId && tasks.find((one) => one.id === note.taskId)?.title;
  return (
    <li>
      <div className="grow"><p dir={dirOf(note.text)}>{note.text}</p><small><bdi>{task ? text.noteFrom(who, task) : who}</bdi> · {day(note.at)}</small>{mode === 'sure' && <p className="warn">{text.noteStays}{state.oldCopy && note.at < state.oldCopy.at && ` ${text.noteCopied(day(state.oldCopy.until))}`}</p>}
        {mode === 'read' && home && (note.about === 'ceo' || !note.projectId) && <label className="tick everywhere"><input type="checkbox" checked={!note.projectId} onChange={(event) => void act(() => engine.saveNote({ id: note.id, projectId: home, everywhere: event.target.checked, text: note.text }))} />{text.everywhere}</label>}</div>
      {mode === 'sure'
        ? <><button type="button" className="danger" autoFocus onClick={() => void act(() => engine.removeNote(note.id))}>{text.noteSure}</button><button type="button" className="text" onClick={() => setMode('read')}>{text.cancel}</button></>
        : <><IconButton icon="pencil" label={text.edit} onClick={() => setMode('edit')} /><IconButton icon="bin" label={text.removeNote} onClick={() => setMode('sure')} /></>}
    </li>
  );
}

/** Facts of a project for everybody there, or how the CEO likes things: there with what counts everywhere, or without a project only that. */
export function NoteList({ project, wishes = project === null }: { project: string | null; wishes?: boolean }) {
  const text = useText();
  const tasks = useTasks();
  const all = useOffice((office) => office.state.notes);
  const notes = all.filter((one) => (wishes ? !one.projectId || (one.projectId === project && one.about === 'ceo') : one.projectId === project && one.about !== 'ceo'));
  // each list has its own room
  const own = notes.filter((one) => one.projectId === project).length;
  const add = async (words: string): Promise<boolean> => (await act(() => engine.saveNote({ text: words, ...(project && { projectId: project }), ...(wishes && { about: 'ceo' }) }))) !== undefined;
  return (
    <div className="notes">
      {notes.length ? <ul>{notes.map((note) => <Line key={note.id} note={note} tasks={tasks} home={project} />)}</ul> : <p className="soft">{text.noNotes}</p>}
      {own < MOST_NOTES && <Field value="" label={text.newNote} onSave={add} />}
      {own >= MOST_NOTES - 10 && <small>{text.noteCount(number(own), number(MOST_NOTES))}</small>}
    </div>
  );
}

export function NotesWindow({ project, onClose }: { project: string; onClose: () => void }) {
  const text = useText();
  const name = useOffice((office) => office.state.projects.find((one) => one.id === project)?.name);
  return (
    <Dialog title={name ? `${text.notes}: ${name}` : text.notes} onClose={onClose}>
      <h3>{text.forTeam}</h3><p className="soft">{text.notesNote}</p><NoteList project={project} />
      <h3>{text.wishes}</h3><p className="soft">{text.wishesHere}</p><NoteList project={project} wishes />
    </Dialog>
  );
}
