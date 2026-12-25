// The user's own Chrome: how it is set up, what is really done with it, and who works there now.
import { useState, type ReactNode } from 'react';
import { ownChrome, useChrome } from '../chrome';
import { act, useOffice } from '../store';
import { number, useText } from '../text';
import { sample } from '../sample';
import { Dialog, Icon } from './parts';

const useNow = () => useChrome((now) => now.state);

/** One line in the settings. */
export function ChromeSettings() {
  const text = useText().chrome;
  const state = useNow();
  const old = useChrome((now) => now.old);
  return (
    <fieldset className="own-chrome"><legend>{text.title}</legend>
      <div className="row"><span className="grow">{text.about}</span><span className="chip" data-status={state === 'on' ? 'accepted' : 'waiting'}>{text.states[state]}</span>
        <button type="button" className={state === 'off' ? 'main' : ''} disabled={sample} onClick={() => useOffice.setState({ window: { kind: 'chrome' } })}>{state === 'off' ? text.setUp : text.open}</button></div>
      {old && <p className="warn">{text.old}</p>}
    </fieldset>
  );
}

/** Small drawings of the places in Chrome, because the app can press nothing there. Chrome's own words stay as they are there. */
const Shot = ({ children, label }: { children: ReactNode; label: string }) => <div className="shot" dir="ltr" role="img" aria-label={label}>{children}</div>;

export function ChromeWindow({ onClose }: { onClose: () => void }) {
  const text = useText().chrome;
  const { state, number: code, folder, old, tabs } = useChrome();
  const [copied, setCopied] = useState('');
  const [sure, setSure] = useState(false);
  const copy = (what: 'address' | 'folder'): void => void act(async () => { await ownChrome.copy(what); setCopied(what); });
  const button = (what: 'address' | 'folder'): ReactNode => <button type="button" onClick={() => copy(what)}><Icon name={copied === what ? 'check' : 'copy'} />{copied === what ? text.copied : what === 'address' ? text.copyAddress : text.copyFolder}</button>;
  const steps = (
    <ol className="chrome-steps">
      <li><Shot label={text.steps[0]!.title}><i className="dots" /><span className="bar">chrome://extensions</span></Shot><div><b>{text.steps[0]!.title}</b><p className="soft">{text.steps[0]!.note}</p>{button('address')}</div></li>
      <li><Shot label={text.steps[1]!.title}><span className="word">Developer mode</span><i className="switch" /></Shot><div><b>{text.steps[1]!.title}</b><p className="soft">{text.steps[1]!.note}</p></div></li>
      <li><Shot label={text.steps[2]!.title}><span className="press">Load unpacked</span><span className="fold"><Icon name="folder" />Bot Office for Chrome</span></Shot><div><b>{text.steps[2]!.title}</b><p className="soft">{text.steps[2]!.note}</p><div className="buttons">{button('folder')}<button type="button" onClick={() => void act(() => ownChrome.openFolder())}><Icon name="folder" />{text.openFolder}</button></div></div></li>
    </ol>
  );
  const truth = (
    <div className="chrome-truth">
      <p><b>{text.writes}</b> <q lang="en" dir="ltr">Read and change all your data on all websites</q></p>
      <p>{text.why}</p>
      <ul>{text.does.map((one) => <li key={one}>{one}</li>)}</ul>
    </div>
  );
  return (
    <Dialog title={text.title} onClose={onClose} wide>
      {state === 'asks' ? (
        <section className="chrome-number">
          <h3>{text.asks}</h3>
          <p>{text.same}</p>
          {/* the same signs and the same gap as in Chrome, whatever the language: people compare what they see */}
          <output dir="ltr" lang="en" aria-label={`${text.number} ${code}`}><span>{code?.slice(0, 3)}</span><span>{code?.slice(3)}</span></output>
          <p className="soft">{text.both}</p>
          <div className="buttons"><button type="button" className="main" onClick={() => void act(() => ownChrome.answer(true))}>{text.yes}</button><button type="button" onClick={() => void act(() => ownChrome.answer(false))}>{text.no}</button></div>
        </section>
      ) : state === 'on' || state === 'away' ? (
        <section className="chrome-on">
          <p><span className="chip" data-status={state === 'on' ? 'accepted' : 'waiting'}>{text.states[state]}</span></p>
          <p>{state === 'on' ? text.isOn : text.isAway}</p>
          {old && <p className="warn">{text.old}</p>}
          {tabs.length > 0 && <p className="soft">{text.working(number(tabs.length))}</p>}
          {sure ? <div className="buttons"><button type="button" className="danger" onClick={() => void act(() => ownChrome.forget()).then(() => setSure(false))}>{text.sure}</button><button type="button" onClick={() => setSure(false)}>{text.keep}</button></div>
            : <div className="buttons"><button type="button" onClick={() => setSure(true)}>{text.disconnect}</button></div>}
          <p className="soft">{text.remove}</p>
        </section>
      ) : (
        <section className="chrome-begin">
          {state === 'off' ? <><p>{text.intro}</p>{truth}<button type="button" className="main" onClick={() => void act(() => ownChrome.setUp())}>{text.begin}</button></> : <>{steps}<p className="chrome-wait" role="status"><i className="pulse" /> {text.waits}</p><details><summary>{text.where}</summary><code dir="ltr">{folder}</code></details><details><summary>{text.may}</summary>{truth}</details></>}
        </section>
      )}
      <details className="chrome-limits"><summary>{text.limitsTitle}</summary><ul>{text.limits.map((one) => <li key={one}>{one}</li>)}</ul></details>
    </Dialog>
  );
}
