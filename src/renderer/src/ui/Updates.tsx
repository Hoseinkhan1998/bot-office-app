// A newer version of the app: a quiet sign over the office, and the window behind it.
import { act, engine, useOffice } from '../store';
import { percent, sizeOf, useText } from '../text';
import { updates, useUpdates } from '../updates';
import { Dialog, Icon, IconButton } from './parts';

const open = (): void => useOffice.setState({ window: { kind: 'update' } });

/** Shows nothing as long as there is nothing to say. */
export function UpdateSign() {
  const text = useText().update;
  const close = useText().close;
  const { phase, offer, loaded, from, version, fault } = useUpdates();
  if (from) return <div className="fresh told" role="status"><span>{text.updated} <bdi dir="ltr">{version}</bdi></span><IconButton icon="close" label={close} onClick={() => void act(() => updates.seen())} /></div>;
  // right after a start: what became of the update
  if (fault && !offer && (fault === 'installer' || fault === 'refused')) return <button type="button" className="fresh" onClick={open}>{text.failed}</button>;
  if (!offer) return null;
  return <button type="button" className="fresh" onClick={open}><Icon name="spark" />{phase === 'loading' ? <>{text.loading} {loaded?.total ? percent((100 * loaded.done) / loaded.total) : ''}</> : phase === 'ready' ? text.ready : text.fresh}</button>;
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
  const install = (when: 'free' | 'close' | null): void => void act(() => updates.install(when));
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
