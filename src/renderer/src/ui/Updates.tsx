// A newer version of the app: a bar over everything, a small sign after "later", and the window with what is new.
import { act, engine, useOffice } from '../store';
import { percent, sizeOf, useText } from '../text';
import { useColumns } from '../columns';
import { updates, useUpdates } from '../updates';
import { Dialog, Icon, IconButton } from './parts';

const open = (): void => useOffice.setState({ window: { kind: 'update' } });

const install = (when: 'free' | 'close' | null): void => void act(() => updates.install(when));

/** At the top of the window whatever fills it, beside everything and over nothing. One press leads to the next step. */
export function UpdateBar() {
  const text = useText().update;
  const { phase, offer, later, loaded, fault, plan, hold } = useUpdates();
  if (!offer || later) return null;
  const share = loaded?.total ? (100 * loaded.done) / loaded.total : 0;
  const name = <bdi dir="ltr">Bot Office {offer.version}</bdi>;
  const news = <button type="button" onClick={open}>{text.news}</button>;
  return (
    <section className="update-bar" aria-label={text.title} data-phase={phase}>
      <Icon name="spark" />
      <p role="status">
        {phase === 'loading' ? <>{name} {text.comes}</> : phase === 'leaving' ? text.leaving : phase === 'ready' ? <><b>{name} {text.isReady}</b> {plan === 'close' ? text.atClose : plan === 'free' ? `${hold ? text.holds[hold] : ''} ${text.byItself}` : hold ? text.holds[hold] : ''}</>
          : <><b>{name} {text.here}</b> {fault && `${text.faults[fault]} ${text.oldStays}`}</>}
      </p>
      {phase === 'loading' && <span className="share"><progress max={100} value={loaded ? share : undefined} aria-label={text.loading} /><span>{loaded && percent(share)}</span></span>}
      {phase !== 'leaving' && <span className="ways">
        {phase === 'ready' ? <button type="button" className="go" onClick={() => install(plan ? null : 'free')}>{plan ? text.takeBack : hold ? text.whenFree : text.restart}</button>
          : phase !== 'loading' && <button type="button" className="go" onClick={() => void act(() => updates.load())}>{fault ? text.again : text.load}</button>}
        {news}
        <button type="button" onClick={() => void act(() => updates.wait())}>{text.later}</button>
      </span>}
    </section>
  );
}

function Short() {
  const text = useText().update;
  const { phase, loaded } = useUpdates();
  return <><Icon name="spark" /><span>{phase === 'loading' ? `${text.loading} ${loaded?.total ? percent((100 * loaded.done) / loaded.total) : ''}` : phase === 'ready' ? text.ready : text.fresh}</span></>;
}

/** After "later", where the office is not to be seen: in the head of the large chat, or of the browser when that covers the chat too. */
export function UpdateChip({ on }: { on: 'chat' | 'browser' }) {
  const text = useText().update;
  const { offer, later } = useUpdates();
  const seen = useOffice((office) => office.seen);
  const closed = useOffice((office) => office.chat === 'closed');
  const covered = useColumns((now) => now.whole || now.layout.covers === 'talk');
  if (!offer || !later || seen || (closed || covered ? 'browser' : 'chat') !== on) return null;
  return <button type="button" className="update-chip" data-tip={text.title} onClick={open}><Short /></button>;
}

/** Shows nothing as long as there is nothing to say. */
export function UpdateSign() {
  const text = useText().update;
  const close = useText().close;
  const { offer, later, from, version, fault } = useUpdates();
  if (from) return <div className="fresh told" role="status"><span>{text.updated} <bdi dir="ltr">{version}</bdi></span><IconButton icon="close" label={close} onClick={() => void act(() => updates.seen())} /></div>;
  // right after a start: what became of the update
  if (fault && !offer && (fault === 'installer' || fault === 'refused')) return <button type="button" className="fresh" onClick={open}>{text.failed}</button>;
  return offer && later && <button type="button" className="fresh" onClick={open}><Short /></button>;
}

function Fault() {
  const text = useText().update;
  const fault = useUpdates((state) => state.fault);
  return fault && <div className="warn row" role="alert"><span className="grow">{text.faults[fault]} {text.oldStays}</span><button type="button" onClick={() => void act(() => updates.page())}>{text.page}</button></div>;
}

export function UpdateWindow({ onClose }: { onClose: () => void }) {
  const text = useText().update;
  const language = useOffice((office) => office.state.settings.language);
  const { offer, phase, loaded, version, plan, hold } = useUpdates();
  const news = offer && (offer.news[language] ?? offer.news.en);
  const share = loaded?.total ? (100 * loaded.done) / loaded.total : 0;
  return (
    <Dialog title={text.title} onClose={onClose} footer={
      phase === 'found' ? <button type="button" className="main" onClick={() => void act(() => updates.load())}>{text.load}</button>
        : phase === 'ready' ? plan
          ? <button type="button" onClick={() => install(null)}>{text.takeBack}</button>
          : <><button type="button" className="main" onClick={() => install('free')}>{hold ? text.whenFree : text.restart}</button><button type="button" onClick={() => install('close')}>{text.whenClosed}</button></>
          : undefined}>
      <div className="fields update">
        {offer && news ? <>
          <p><b><bdi dir="ltr">Bot Office {offer.version}</bdi></b> <span className="soft">{text.now} <bdi dir="ltr">{version}</bdi></span></p>
          <ul dir={offer.news[language] && language === 'fa' ? 'rtl' : 'ltr'}>{news.map((line) => <li key={line}>{line}</li>)}</ul>
          {phase === 'found' && <p className="soft">{text.size(sizeOf(offer.size))}</p>}
          {phase === 'loading' && <><progress max={100} value={loaded ? share : undefined} aria-label={text.loading} /><p className="soft" role="status">{text.loading} {loaded && <bdi>{sizeOf(loaded.done)} / {sizeOf(loaded.total)}</bdi>}</p></>}
          {phase === 'ready' && <p role="status">{plan === 'close' ? text.atClose : plan === 'free' ? `${hold ? text.holds[hold] : ''} ${text.byItself}` : hold ? text.holds[hold] : text.readyLong}</p>}
          {phase === 'leaving' && <p role="status">{text.leaving}</p>}
        </> : <p>{text.none(version)}</p>}
        <Fault />
      </div>
    </Dialog>
  );
}

/** The part of the settings about newer versions. */
export function UpdateSettings() {
  const text = useText().update;
  const wanted = useOffice((office) => office.state.settings.lookForUpdates);
  const { able, phase, offer } = useUpdates();
  if (!able) return null;
  return <>
    <label className="tick"><input type="checkbox" checked={wanted} onChange={(event) => void act(() => engine.setSettings({ lookForUpdates: event.target.checked }))} />{text.auto}</label>
    <div className="row">
      <span className="grow soft" role="status">{phase === 'looking' ? text.looking : phase === 'newest' ? text.newest : ''}</span>
      {offer ? <button type="button" className="main" onClick={open}><Icon name="spark" />{phase === 'ready' ? text.ready : text.fresh}</button> : <button type="button" disabled={phase === 'looking'} onClick={() => void act(() => updates.look())}>{text.look}</button>}
    </div>
    <Fault />
  </>;
}
