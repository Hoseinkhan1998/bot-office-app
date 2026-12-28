// A team the PM proposes: people the CEO can change, leave out and hire. Only the button here hires anybody.
import { useState } from 'react';
import { CEO } from '../../../shared/engine-types';
import { approverOf, linesNow, LONG_JOB, staying, type Proposal, type Proposed } from '../../../shared/hiring';
import { act, engine, useOffice } from '../store';
import { number, TOOLS, useText } from '../text';
import { dirOf, Face, Icon, nameOf, useModels } from './parts';
import { meaningOf } from './meaning';

const NOTHING = { employees: [], routes: [] };

/** Names of the proposed and of those who are here, and the team they come into. */
function useTeam(proposal: Proposal) {
  const text = useText();
  const state = useOffice((office) => office.state);
  const project = state.conversations.find((one) => one.id === proposal.conversationId)?.projectId ?? state.home;
  const team = state.teams[project] ?? NOTHING;
  // a name keeps its own direction inside a sentence
  const name = (id: string): string => { const one = proposal.people.find((one) => one.id === id)?.name; return one ? `\u2068${one}\u2069` : nameOf(state, id, text, project); };
  return { team, name };
}

function Tool({ person }: { person: Proposed }) {
  const { models } = useModels(person.provider);
  return <small><bdi>{TOOLS[person.provider]}</bdi> · <bdi>{models?.find((one) => one.id === person.model)?.name ?? person.model}</bdi>{person.effort && <> · <bdi>{person.effort}</bdi></>}</small>;
}

function Details({ person, approver }: { person: Proposed; approver: string }) {
  const text = useText();
  return (
    <details>
      <summary>{text.hiring.more}</summary>
      <p className="job" dir={dirOf(person.job)}>{person.job}</p>
      {person.extra && <p className="job" dir={dirOf(person.extra)}>{person.extra}</p>}
      <p className="soft">{text.levelNotes[person.level]}</p>
      <p className="soft">{text.approver}: {approver}</p>
    </details>
  );
}

function Lines({ said }: { said: string[] }) {
  const text = useText();
  if (!said.length) return null;
  return <div><small>{text.hiring.lines}</small><ul className="meaning">{said.map((one) => <li key={one}>{one}</li>)}</ul></div>;
}

export function ProposalCard({ proposal }: { proposal: Proposal }) {
  const text = useText();
  const say = text.hiring;
  const { team, name } = useTeam(proposal);
  const [busy, setBusy] = useState(false);
  const [other, setOther] = useState(false);
  const [wish, setWish] = useState('');
  const people = staying(proposal);
  const lines = linesNow(proposal, team);
  const run = (work: () => Promise<unknown>): void => { if (busy) return; setBusy(true); void act(work).finally(() => setBusy(false)); };
  const all = proposal.unfit.filter((one) => one.who === null);
  return (
    <section className="card ask offer" aria-label={say.title} aria-busy={busy}>
      <b>{say.title}</b>
      <p dir={dirOf(proposal.why)}>{proposal.why}</p>
      {proposal.unfit.length > 0 && <p className="warn" role="alert">{say.fits}{all.map((one) => <span key={one.code}> {say.unfit[one.code](number(one.free ?? 0))}</span>)}</p>}
      <ul className="people">
        {proposal.people.map((one) => (
          <li key={one.id} data-out={one.out === true} data-person={one.id}>
            <Face look={one.look} size={40} />
            <div className="grow">
              <div className="names"><b><bdi>{one.name}</bdi></b> <span className="soft"><bdi>{one.title}</bdi></span>{one.edited && !one.out && <span className="chip">{say.edited}</span>}{one.out && <span className="chip">{say.isOut}</span>}</div>
              {!one.out && <>
                <Tool person={one} />
                <small>{text.levels[one.level]}</small>
                <p dir={dirOf(one.why)}>{one.why}</p>
                {one.job.length > LONG_JOB && <p className="warn">{say.longJob(number(one.job.length))}</p>}
                {proposal.unfit.filter((odd) => odd.who === one.id).map((odd) => <p key={odd.code} className="warn">{say.unfit[odd.code]('')}{odd.code === 'signed-out' && <> <button type="button" className="text" onClick={() => useOffice.setState({ window: { kind: 'accounts' } })}>{text.openAccounts}</button></>}</p>)}
                <Details person={one} approver={approverOf(one, [...team.employees, ...people]) === CEO ? text.approverYou : name(one.approver)} />
              </>}
              <div className="row">
                {!one.out && <button type="button" className="text" data-do="change" disabled={busy} onClick={() => useOffice.setState({ window: { kind: 'person', id: one.id, proposal: proposal.id } })}>{say.change}</button>}
                <button type="button" className="text" data-do={one.out ? 'back' : 'out'} disabled={busy} onClick={() => run(() => engine.leaveOut(proposal.id, one.id, !one.out))}>{one.out ? say.back : say.out}</button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {people.length > 0 ? <Lines said={meaningOf(lines, name, text).filter((one) => one !== text.meansEnd)} /> : <p className="soft">{say.nobodyLeft}</p>}
      <small>{say.noFull}</small>
      {other
        ? <form className="fields" onSubmit={(event) => { event.preventDefault(); if (wish.trim()) run(() => engine.declineProposed(proposal.id, wish)); }} onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); setOther(false); } }}>
          <label>{say.otherWhat}<textarea autoFocus rows={2} dir="auto" value={wish} onChange={(event) => setWish(event.target.value)} /></label>
          <div className="buttons"><button type="submit" className="main" disabled={busy || !wish.trim()}>{say.send}</button><button type="button" onClick={() => setOther(false)}>{text.cancel}</button></div>
        </form>
        : <div className="buttons">
          <button type="button" className="main" data-do="hire" disabled={busy || !people.length} onClick={() => run(() => engine.hireProposed(proposal.id, proposal.version))}>{say.yes(number(people.length), people.length === 1 ? `\u2068${people[0]!.name}\u2069` : null)}</button>
          <button type="button" data-do="other" disabled={busy} onClick={() => setOther(true)}>{say.other}</button>
          <button type="button" data-do="no" disabled={busy} onClick={() => run(() => engine.declineProposed(proposal.id, null))}>{say.no}</button>
        </div>}
      {busy && <small role="status">{say.checking}</small>}
    </section>
  );
}

/** What became of it, as a quiet line that unfolds. */
export function Decided({ proposal }: { proposal: Proposal }) {
  const text = useText();
  const { name } = useTeam(proposal);
  const hired = proposal.status === 'hired';
  const shown = hired ? staying(proposal) : proposal.people;
  return (
    <div className="step offered" data-status={proposal.status}>
      <p>{hired && <Icon name="check" />} {text.hiring.ends[proposal.status as Exclude<Proposal['status'], 'open'>]}</p>
      <div className="faces">{shown.map((one) => <span key={one.id}><Face look={one.look} size={24} /> <bdi>{one.name}</bdi></span>)}</div>
      <details>
        <summary>{text.hiring.details}</summary>
        <p dir={dirOf(proposal.why)}>{proposal.why}</p>
        <ul className="people">{proposal.people.map((one) => <li key={one.id} data-out={one.out === true}><Face look={one.look} size={30} /><div className="grow">
          <div className="names"><b><bdi>{one.name}</bdi></b> <span className="soft"><bdi>{one.title}</bdi></span>{one.out && <span className="chip">{text.hiring.isOut}</span>}</div>
          <Tool person={one} /><small>{text.levels[one.level]}</small><p dir={dirOf(one.why)}>{one.why}</p><Details person={one} approver={one.approver === CEO ? text.approverYou : name(one.approver)} />
        </div></li>)}</ul>
        <Lines said={meaningOf(proposal.lines, name, text).filter((one) => one !== text.meansEnd)} />
      </details>
    </div>
  );
}
