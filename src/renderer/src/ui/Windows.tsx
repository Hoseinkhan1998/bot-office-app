// Accounts, settings and the first start.
import { useEffect, useState, type ReactNode } from 'react';
import { MOST_EMPLOYEES, type CopyOffer, type Fault, type Hookup, type EmployeeInput, type Identity, type Newest, type Probe, type Provider, type Quota, type Settings } from '../../../shared/engine-types';
import { sample } from '../sample';
import { closeList } from '../columns';
import { act, addProject, checkAccounts, engine, forgetModels, forgetProject, inputOf, openNotes, refresh, settleProject, useOffice } from '../store';
import { clock, number, percent, TOOLS, useText, type Template } from '../text';
import { isNewer } from '../../../shared/version';
import { draftOf, hire, ModelFields, usableTools } from './People';
import { forgetSteps } from './Flow';
import { NoteList } from './Notes';
import { UpdateSettings } from './Updates';
import { ChromeSettings } from './Chrome';
import { SiteList } from './Web';
import { CopyButton, Dialog, Face, Icon, IconButton, Trouble, usePerson } from './parts';

/** Whether the address may be seen is a wish of this window; the address itself is kept nowhere. */
const VEILED = 'address-hidden';

/** Whose account it is, read while the window is open and forgotten with it. */
function Whose({ provider }: { provider: Provider }) {
  const text = useText();
  const [who, setWho] = useState<Identity | null>(null);
  const [veiled, setVeiled] = useState(sample || localStorage.getItem(VEILED) === '1');
  useEffect(() => {
    let here = true;
    void engine.identity(provider).then((found) => { if (here) setWho(found); }, () => {});
    return () => { here = false; };
  }, [provider]);
  if (!who?.address && !who?.plan) return null;
  const turn = (): void => { localStorage.setItem(VEILED, veiled ? '0' : '1'); setVeiled(!veiled); };
  return (
    <p className="whose">
      {who.plan && <span className="chip" dir="ltr">{who.plan.slice(0, 1).toUpperCase() + who.plan.slice(1)}</span>}
      {who.address && <>{veiled ? <span className="soft">{text.account.hidden}</span> : <bdi dir="ltr">{who.address}</bdi>}{!sample && <button type="button" className="text" onClick={turn}>{veiled ? text.account.show : text.account.hide}</button>}</>}
    </p>
  );
}

/** A quiet line when the maker has something newer, or when the one that is here is too old. Nothing is started before the exact command was seen. */
function Newer({ provider, probe, busy }: { provider: Provider; probe: Probe; busy: boolean }) {
  const text = useText(), { account, hookup } = text;
  const version = probe.version ?? probe.unfit ?? null, own = probe.from === 'copy', old = !probe.installed;
  const [found, setFound] = useState<Newest | null>(null);
  const [sure, setSure] = useState(false);
  useEffect(() => {
    let here = true;
    void engine.newest(provider).then((one) => { if (here) setFound(one); }, () => {});
    return () => { here = false; };
  }, [provider, version]);
  // whoever comes back from the terminal sees what the command did; only a program that is another one now is asked again
  const byHand = Boolean(found?.byHand);
  useEffect(() => {
    if (!byHand) return;
    const back = (): void => void engine.newest(provider).then(async (one) => {
      if (!one) return;
      setFound(one);
      if (one.here && one.here !== version) show(provider, await engine.probe(provider));
    }).catch(() => {});
    window.addEventListener('focus', back);
    return () => window.removeEventListener('focus', back);
  }, [provider, version, byHand]);
  if (busy || !found || !version || !(old || (found.version && isNewer(found.version, version)))) return null;
  const mark = (one: string): string => `\u2068${one}\u2069`;
  return (
    <div className="newer">
      <p className="row"><span className="grow">{!old ? account.newer(mark(found.version!)) : found.version ? account.older(mark(version), mark(found.version)) : account.olderBlind(mark(version))}</span>{!sure && <button type="button" onClick={() => setSure(true)}>{account.update}</button>}</p>
      {!old && probe.app && provider === 'antigravity' && <p className="soft">{hookup.twoPrograms}</p>}
      {sure && <>{!own && <><p className="soft">{found.byHand ? account.byHand : account.sure}</p><div className="row"><pre className="command grow" dir="ltr">{found.command}</pre><CopyButton small read={() => found.command} /></div>{found.winget && <p className="soft">{found.winget === 'changed' && <>{account.changed(mark(TOOLS[provider]!))} </>}{account.open(mark(TOOLS[provider]!))}</p>}</>}
        <div className="buttons">{!found.byHand && <button type="button" className="main" onClick={() => { setSure(false); void act(async () => show(provider, await engine.update(provider))); }}>{account.run}</button>}<button type="button" onClick={() => setSure(false)}>{found.byHand ? text.close : text.cancel}</button></div></>}
    </div>
  );
}

/** What is used of each limit of an account. */
export function Quotas({ quota: all }: { quota: Quota[] }) {
  const text = useText();
  return <>{all.map((quota) => (
    <div key={quota.name} className="quota"><span title={quota.name}><bdi>{/week/i.test(quota.name) ? `${text.weekly}${/\((?:opus|sonnet)\)/i.exec(quota.name)?.[0].replace(/^/, ' ') ?? ''}` : /\b(5|five).?hour/i.test(quota.name) ? text.fiveHours : quota.name}</bdi></span><meter min={0} max={100} high={80} value={quota.usedPercent} aria-label={quota.name} /><small>{percent(quota.usedPercent)} {text.used}{quota.resetsAt && <> · {text.opensAgain} {clock(quota.resetsAt)}</>}</small></div>
  ))}</>;
}

/** What a tool said itself, folded away. */
function Said({ words }: { words: string }) {
  const text = useText();
  return words ? <details><summary>{text.fullText}</summary><pre className="command" dir="ltr">{words}</pre></details> : null;
}

const SERVICE: Record<Provider, string> = { codex: 'OpenAI', antigravity: 'Google', claude: 'Anthropic', fake: '' };
/** What is wrong with the way to the service, and what helps. The VPN is only named when it runs here. */
function Why({ provider, fault }: { provider: Provider; fault: Fault['fault'] }) {
  const { hookup } = useText();
  const vpn = useOffice((office) => office.accounts[provider]?.vpn);
  if (fault === 'network' || fault === 'proxy') return <>{(vpn ? hookup.vpn : hookup.unreached)(`\u2068${SERVICE[provider]}\u2069`)}</>;
  return <>{hookup.faults[fault]}</>;
}

/** Said only when a tool really takes long. */
function Slow() {
  const { hookup } = useText();
  const [long, setLong] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setLong(true), 12_000); return () => clearTimeout(timer); }, []);
  return long ? <p className="soft" role="status">{hookup.slow}</p> : null;
}

/** Something under way, or why the last one did not work. */
function Progress({ provider, doing }: { provider: Provider; doing: Hookup }) {
  const text = useText(), { hookup } = text;
  const over = doing.step === 'failed' || doing.step === 'late' || doing.step === 'cancelled';
  const own = <button type="button" onClick={() => void act(() => engine.connect(provider, true))}>{hookup.ownWindow}</button>;
  const cancel = <button type="button" onClick={() => void act(() => engine.cancelConnect(provider))}>{over ? text.close : text.cancel}</button>;
  if (!over) {
    const hidden = doing.what === 'login' && (doing.step === 'opening' || doing.step === 'waiting');
    return (
      <div className="fields" role="status">
        <div className="row"><p className="soft grow"><i className="pulse" /> {doing.what === 'install' && doing.step === 'window' ? hookup.installing : hookup.steps[doing.step as keyof typeof hookup.steps]}{doing.percent != null && <> {percent(doing.percent)}</>}</p>{doing.what !== 'choose' && doing.what !== 'update' && cancel}</div>
        {(doing.what === 'choose' || doing.what === 'update') && <Slow />}
        {hidden && <div className="row"><p className="soft grow">{hookup.codeHint}</p>{own}</div>}
      </div>
    );
  }
  const said = { login: doing.step === 'late' ? hookup.late : hookup.failed, install: hookup.notInstalled, copy: hookup.notLoaded, choose: hookup.searchFailed, update: hookup.notUpdated, search: doing.step === 'late' ? hookup.searchLate : hookup.searchFailed }[doing.what];
  const again = { login: () => engine.connect(provider), install: null, choose: null, update: () => engine.update(provider), copy: () => engine.useCopy(provider), search: () => engine.searchComputer(provider) }[doing.what];
  return (
    <div className="warn" role="alert">
      <p>{said}{doing.fault && doing.fault !== 'other' && <> <Why provider={provider} fault={doing.fault} /></>}</p>
      <Said words={doing.words} />
      <div className="buttons">{again && <button type="button" onClick={() => void act(again)}>{hookup.again}</button>}{doing.what === 'login' && own}{cancel}</div>
    </div>
  );
}

const show = (provider: Provider, probe: Probe | null): void => { if (probe) { forgetModels(provider); useOffice.setState((old) => ({ accounts: { ...old.accounts, [provider]: probe } })); } };

/** Every other way to a working tool. `main`: nothing usable is here, so one of them is the next step. */
function Ways({ provider, probe, busy, main }: { provider: Provider; probe: Probe; busy: boolean; main: boolean }) {
  const text = useText(), { hookup } = text;
  const [sure, setSure] = useState<'install' | 'copy' | null>(null);
  const [offer, setOffer] = useState<CopyOffer | null>(null);
  const ask = async (): Promise<void> => {
    setSure('copy');
    setOffer(null);
    const found = await act(() => engine.copyOffer(provider));
    if (found) setOffer(found); else setSure(null);
  };
  if (provider === 'fake') return null;
  const no = <button type="button" onClick={() => setSure(null)}>{text.cancel}</button>;
  if (sure === 'copy' && !busy) return (
    <div className="newer">
      <p className="soft" role="status">{offer ? hookup.copySure(offer.bytes ? number(Math.ceil(offer.bytes / 1e6)) : '', `\u2068${offer.from}\u2069`, `\u2068${offer.version}\u2069`) : <><i className="pulse" /> {hookup.askingMaker}</>}</p>
      {offer && <p className="soft">{hookup.terms} <button type="button" className="text" onClick={() => void act(() => engine.openLink(TERMS[provider]))}>{hookup.termsLink}</button></p>}
      <div className="buttons">{offer && <button type="button" className="main" onClick={() => { setSure(null); void act(() => engine.useCopy(provider)); }}>{hookup.load}</button>}{no}</div>
    </div>
  );
  if (sure === 'install' && !busy) return (
    <div className="newer">
      <p className="soft">{hookup.installSure}</p><pre className="command" dir="ltr">{probe.installer}</pre>
      <div className="buttons"><button type="button" className="main" onClick={() => { setSure(null); void act(() => engine.install(provider)); }}>{hookup.run}</button>{no}</div>
    </div>
  );
  const copy = probe.from !== 'copy' && <button type="button" className={main ? 'main' : ''} disabled={busy} onClick={() => void ask()}>{hookup.copy}</button>;
  return (
    <>
      {main && <div className="buttons">{copy}</div>}
      {probe.strange && <div className="warn"><p>{hookup.strange}</p><pre className="command" dir="ltr">{probe.strange}</pre><div className="buttons"><button type="button" disabled={busy} onClick={() => void act(async () => show(provider, await engine.trustFound(provider)))}>{hookup.trust}</button></div></div>}
      <details className="ways"><summary>{hookup.others}</summary>
        <div className="buttons">
          {!main && copy}
          {!main && !probe.signedIn && <button type="button" disabled={busy} onClick={() => void act(() => engine.connect(provider, true))}>{hookup.ownWindow}</button>}
          {main && probe.installer && <button type="button" disabled={busy} onClick={() => setSure('install')}>{hookup.install}</button>}
          {main && <button type="button" disabled={busy} onClick={() => void act(() => engine.searchComputer(provider))}>{hookup.search}</button>}
          <button type="button" disabled={busy} onClick={() => void act(async () => show(provider, await engine.chooseProgram(provider)))}>{hookup.choose}</button>
          {main && <button type="button" onClick={() => void act(() => engine.openLink(SITES[provider]))}>{text.officialSite}</button>}
        </div>
      </details>
    </>
  );
}

function Account({ provider }: { provider: Provider }) {
  const text = useText(), { hookup } = text;
  const probe = useOffice((office) => office.accounts[provider]);
  // kept by the engine, so it outlives this window: the sign-in goes on in the browser
  const doing = useOffice((office) => office.state.doings[provider]);
  const works = Boolean(doing && !['failed', 'late', 'cancelled'].includes(doing.step));
  // a search only looks, so everything else may be pressed meanwhile
  const busy = works && doing?.what !== 'search';
  const again = <button type="button" onClick={() => { useOffice.setState((old) => ({ accounts: { ...old.accounts, [provider]: undefined } })); checkAccounts(true, provider); }}>{hookup.again}</button>;
  const unknown = Boolean(probe?.unchecked && !probe.signedIn);
  const fault = probe?.unchecked ?? probe?.offline;
  const { missing } = hookup;
  // here, but it does not start
  const stuck = probe?.missing === 'late' || probe?.missing === 'blocked' || probe?.missing === 'failed' ? probe.missing : null;
  const why = !probe ? '' : probe.missing === 'app' && provider !== 'fake' ? missing[provider]  : probe.missing === 'unfit' ? missing.unfit(`\u2068${probe.unfit ?? '?'}\u2069`) : probe.missing === 'no-node' || probe.missing === 'empty' ? missing[probe.missing](NEEDED[provider]) : stuck ? missing[stuck] : probe.searched ? missing.searched : missing.none;
  const through = probe?.through === 'windows' ? hookup.through : probe?.through === 'field' ? hookup.throughField : null;
  return (
    <section className="account" aria-label={TOOLS[provider]}>
      <div className="row">
        <h3><bdi>{TOOLS[provider]}</bdi></h3>
        <span className="grow soft">{!probe ? text.checking : !probe.installed ? (probe.unfit ? <>{text.installed} <bdi>{probe.unfit}</bdi></> : stuck || probe.missing === 'no-node' ? text.installed : text.notInstalled) : <>{text.installed} <bdi>{probe.version}</bdi>{through && <> · {through}</>}</>}</span>
        {probe?.installed && <span className="chip" data-status={probe.signedIn ? 'accepted' : 'returned'}>{unknown ? hookup.unchecked : probe.signedIn ? text.signedIn : text.signedOut}</span>}
        {probe?.installed && !probe.signedIn && <button type="button" className={unknown ? '' : 'main'} disabled={busy} onClick={() => void act(() => engine.connect(provider))}>{text.connect}</button>}
      </div>
      {probe?.signedIn && !probe.unchecked && <Whose provider={provider} />}
      {!probe && <Slow />}
      {probe && !probe.installed && (stuck ? <div className="warn"><p>{why}</p><Said words={[probe.stuck?.path, probe.stuck?.words].filter(Boolean).join('\n')} /><div className="buttons">{again}</div></div> : <p className="soft">{why}{probe.missing === 'unfit' && probe.app && provider === 'antigravity' && <> {hookup.twoPrograms}</>}</p>)}
      {doing && <Progress provider={provider} doing={doing} />}
      {fault && !busy && !(doing && unknown) && <div className="warn"><p>{probe?.offline ? hookup.offline : unknown ? hookup.uncheckedNote : hookup.knownNote} <Why provider={provider} fault={fault.fault} /></p><Said words={fault.words} /><div className="buttons">{again}</div></div>}
      {probe?.installed && probe.through === 'unfit' && <p className="warn">{hookup.unfit}</p>}
      {probe?.chosen && <div className="row"><p className={probe.chosen === 'broken' ? 'warn grow' : 'soft grow'}>{probe.chosen === 'broken' ? hookup.chosenBroken : hookup.chosen}</p><button type="button" className="text" onClick={() => void act(async () => show(provider, await engine.forgetProgram(provider)))}>{hookup.takeBack}</button></div>}
      {probe?.from === 'copy' && <div className="row"><p className="soft grow">{hookup.ownCopy}</p><button type="button" className="text" disabled={busy} onClick={() => void act(async () => show(provider, await engine.dropCopy(provider)))}>{hookup.dropCopy}</button></div>}
      {probe?.problem && probe.installed && <div className="warn"><Trouble told={{ code: null, values: {}, text: probe.problem }} say={text.toolProblem} /></div>}
      {probe?.signedIn && <Quotas quota={probe.quota} />}
      {probe?.installed && probe.without?.includes('thinking') && <p className="soft">{text.course.noThoughts}</p>}
      {probe?.signedIn && !probe.quota.length && !fault && <p className="soft">{probe.without?.includes('quota') ? hookup.noQuota : text.unknownQuota}</p>}
      {probe?.installed && <Newer provider={provider} probe={probe} busy={busy} />}
      {probe && !sample && <Ways provider={provider} probe={probe} busy={busy} main={!probe.installed} />}
      {/* the office's own copy is offered first */}
      {probe?.missing === 'unfit' && !sample && <Newer provider={provider} probe={probe} busy={busy} />}
      {probe?.personalFile && <p className="soft">{text.personalFile[0]} <code dir="ltr">{probe.personalFile}</code> {text.personalFile[1]}</p>}
    </section>
  );
}

/** For whoever's VPN is not written down in Windows. */
function ProxyField() {
  const { hookup } = useText();
  const kept = useOffice((office) => office.state.proxy);
  const closed = useOffice((office) => Object.values(office.accounts).some((one) => /network|proxy|time/.test((one?.unchecked ?? one?.offline)?.fault ?? '')));
  const [words, setWords] = useState(kept);
  const save = (): void => void act(async () => { await engine.setProxy(words); refresh(); checkAccounts(true); });
  return (
    <details className="ways" open={closed || Boolean(kept) || undefined}><summary>{hookup.proxy}</summary>
      <form className="row" onSubmit={(event) => { event.preventDefault(); save(); }}>
        <input className="grow" dir="ltr" value={words} maxLength={200} spellCheck={false} placeholder="127.0.0.1:2081" aria-label={hookup.proxy} onChange={(event) => setWords(event.target.value)} />
        <button type="submit" disabled={words.trim() === kept}>{hookup.proxySave}</button>
      </form>
      <p className="soft">{hookup.proxyNote}</p>
    </details>
  );
}

function Report() {
  const { hookup } = useText();
  const [state, setState] = useState<'reporting' | 'copied' | null>(null);
  const copy = async (): Promise<void> => {
    setState('reporting');
    setState((await act(() => engine.toolReport())) === undefined ? null : 'copied');
  };
  return <button type="button" className="text" title={hookup.reportNote} disabled={state === 'reporting'} onClick={() => void copy()}>{state ? hookup[state] : hookup.report}</button>;
}

function AccountList() {
  const providers = useOffice((office) => office.state.providers);
  return <>{providers.map((one) => <Account key={one} provider={one} />)}{!sample && <ProxyField />}</>;
}

export function Accounts({ onClose }: { onClose: () => void }) {
  const text = useText();
  useEffect(() => checkAccounts(), []);
  return <Dialog title={text.accounts} onClose={onClose} footer={<>{!sample && <Report />}<span className="grow" /><button type="button" onClick={() => { useOffice.setState({ accounts: {} }); checkAccounts(true); }}>{text.checkAgain}</button></>}><p className="soft">{text.accountsNote}</p><AccountList /></Dialog>;
}

const change = (some: Partial<Settings>): void => void act(() => engine.setSettings(some));

function Themes() {
  const { theme } = useOffice((office) => office.state.settings);
  const text = useText();
  return <div className="choices" role="group" aria-label={text.theme}>{(['light', 'dark', 'system'] as const).map((one) => <button key={one} type="button" aria-pressed={theme === one} onClick={() => change({ theme: one })}>{text.themes[one]}</button>)}</div>;
}

function Languages() {
  const { language } = useOffice((office) => office.state.settings);
  return <div className="choices" role="group" aria-label={useText().language}><button type="button" lang="fa" aria-pressed={language === 'fa'} onClick={() => change({ language: 'fa' })}>فارسی</button><button type="button" lang="en" aria-pressed={language === 'en'} onClick={() => change({ language: 'en' })}>English</button></div>;
}

/** The second way in: a prepared day, for people without an account and for everybody who wants to look first. */
function SampleDay({ lead, main = false }: { lead?: string; main?: boolean }) {
  const text = useText();
  const { language } = useOffice((office) => office.state.settings);
  const [busy, setBusy] = useState(false);
  const open = (): void => { setBusy(true); void act(() => engine.sample(language)).finally(() => setBusy(false)); };
  return (
    <section className="sample-day">
      <div className="grow">{lead && <h3>{lead}</h3>}<p className="soft">{text.sample.note}</p></div>
      <button type="button" className={main ? 'main' : ''} disabled={busy} onClick={open}><Icon name="play" />{busy ? text.sample.opening : text.sample.watch}</button>
    </section>
  );
}

const SOURCE = 'https://github.com/Hoseinkhan1998/bot-office-app';

function About() {
  const text = useText();
  const [app, setApp] = useState<{ version: string; notices: boolean } | null>(null);
  useEffect(() => { void act(async () => setApp(await engine.about())); }, []);
  return (
    <fieldset className="about"><legend>{text.about}</legend>
      <div className="row"><span className="grow"><b>Bot Office</b> {app && <bdi dir="ltr">{app.version}</bdi>}</span><button type="button" onClick={() => void act(() => engine.openLink(SOURCE))}>{text.source}</button>{app?.notices && <button type="button" onClick={() => void act(() => engine.openNotices())}>{text.notices}</button>}</div>
      <UpdateSettings />
      <p className="soft">{text.openSource}</p>
      <p className="soft">{text.independent}</p>
    </fieldset>
  );
}

export function SettingsWindow({ onClose }: { onClose: () => void }) {
  const text = useText();
  const { settings, projects } = useOffice((office) => office.state);
  const [limit, setLimit] = useState(String(settings.tokenLimit));
  const pick = (key: 'retryLimit' | 'maxAgents', most: number) => <select value={settings[key]} onChange={(event) => change({ [key]: Number(event.target.value) })}>{Array.from({ length: most }, (_, i) => <option key={i} value={i + 1}>{number(i + 1)}</option>)}</select>;
  const saveLimit = (): void => { const value = Math.min(100_000_000, Math.max(0, Math.floor(Number(limit) || 0))); setLimit(String(value)); if (value !== settings.tokenLimit) change({ tokenLimit: value }); };
  return (
    <Dialog title={text.settings} onClose={() => { saveLimit(); onClose(); }}>
      <div className="fields settings">
        <div className="row"><span className="grow">{text.language}</span><Languages /></div>
        <div className="row"><span className="grow">{text.theme}</span><Themes /></div>
        <label className="row"><span className="grow">{text.maxAgents}</span>{pick('maxAgents', 12)}</label>
        <label className="row"><span className="grow">{text.retryLimit}</span>{pick('retryLimit', 6)}</label>
        <label className="row"><span className="grow">{text.tokenLimit}<small>{text.tokenLimitNote}</small></span><input type="number" min={0} step={10000} dir="ltr" value={limit} onChange={(event) => setLimit(event.target.value)} onBlur={saveLimit} onKeyDown={(event) => { if (event.key === 'Enter') saveLimit(); }} /></label>
        <fieldset><legend>{text.notify}</legend>
          <label className="tick"><input type="checkbox" checked={settings.notifyNeeds} onChange={(event) => change({ notifyNeeds: event.target.checked })} />{text.notifyNeeds}</label>
          <label className="tick"><input type="checkbox" checked={settings.notifyDone} onChange={(event) => change({ notifyDone: event.target.checked })} />{text.notifyDone}</label>
        </fieldset>
        <fieldset><legend>{text.wishes}</legend><p className="soft">{text.wishesNote}</p><NoteList project={null} /></fieldset>
        <fieldset><legend>{text.projects}</legend>
          {projects.map((one) => <div key={one.id} className="row"><b><bdi>{one.name}</bdi></b><code className="grow" dir="ltr">{one.folder}</code><IconButton icon="note" label={`${text.notes}: ${one.name}`} onClick={() => { saveLimit(); openNotes(one.id); }} /><IconButton icon="close" label={`${text.forgetProject}: ${one.name}`} onClick={() => void forgetProject(one.id)} /></div>)}
          {!sample && <button type="button" onClick={() => void addProject()}>{text.addProject}</button>}
        </fieldset>
        <SiteList />
        <ChromeSettings />
        {!sample && <SampleDay />}
        <About />
      </div>
    </Dialog>
  );
}

/** The terms of the makers, and how each command line is called. */
const TERMS: Record<Provider, string> = { codex: 'https://openai.com/policies/', antigravity: 'https://antigravity.google/terms', claude: 'https://code.claude.com/docs/en/legal-and-compliance', fake: '' };
const NEEDED: Record<Provider, string> = { codex: 'Codex CLI', antigravity: 'Antigravity CLI', claude: 'Claude Code', fake: '' };
/** Where the makers of the tools say how to install them. */
const SITES: Record<Provider, string> = { codex: 'https://learn.chatgpt.com/docs/codex/cli', antigravity: 'https://antigravity.google/docs/cli', claude: 'https://code.claude.com/docs/en/setup', fake: 'https://example.com/' };

const TRIO: Template[] = ['developer', 'reviewer', 'researcher'];

export function Welcome({ onClose }: { onClose: () => void }) {
  const text = useText();
  const [step, setStep] = useState(0);
  const { projects, employees, home } = useOffice((office) => office.state);
  const accounts = useOffice((office) => office.accounts);
  const pm = usePerson('pm');
  const [chosen, setChosen] = useState<{ provider: Provider; model: string; effort: string | null }>({ provider: pm!.provider, model: pm!.model, effort: pm!.effort });
  const [busy, setBusy] = useState(false);
  // what the user changed on the cards of the first team
  const [picked, setPicked] = useState<Partial<Record<Template, Pick<EmployeeInput, 'provider' | 'model' | 'effort'>>>>({});
  const tools = usableTools();
  const provider = tools.includes(chosen.provider) || !tools.length ? chosen.provider : tools[0]!;
  const finish = (): void => { change({ welcomed: true }); onClose(); };
  const savePm = async (): Promise<boolean> => {
    if (!tools.length || !chosen.model) return true;
    return (await act(() => engine.saveEmployee(home, { ...inputOf(pm!), ...chosen, provider }))) !== undefined;
  };
  // different tools check each other's work better
  const team = !tools.length ? [] : TRIO.slice(0, MOST_EMPLOYEES + 1 - employees.length).reduce<EmployeeInput[]>((all, role, i) => [...all, { ...draftOf(role, tools[i % tools.length]!, all), ...picked[role] }], []);
  const hireThree = async (): Promise<void> => {
    setBusy(true);
    if (await savePm()) {
      await hire(team);
    }
    setBusy(false);
  };
  const example = employees.length > 1 ? text.example : text.exampleAlone;
  const steps = [
    { title: text.stepAccounts, done: tools.length > 0, body: <><p className="soft">{text.accountsNote}</p><AccountList /><button type="button" onClick={() => checkAccounts(true)}>{text.checkAgain}</button>{!tools.length && Object.keys(accounts).length > 0 && <p className="soft">{text.noConnected}</p>}<SampleDay lead={text.sample.or} main={!tools.length && Object.keys(accounts).length > 0} /></> },
    { title: text.stepProject, done: projects.length > 0, body: <><p className="soft">{text.stepProjectNote}</p>{projects.map((one) => <p key={one.id}><b><bdi>{one.name}</bdi></b> <code dir="ltr">{one.folder}</code></p>)}{!projects.length && <button type="button" className="main" onClick={() => void addProject()}>{text.pickProject}</button>}</> },
    { title: text.stepTeam, done: employees.length > 1 || tools.length > 0, body: <>
      <p className="soft">{text.stepTeamNote}</p>
      {!tools.length ? <p className="warn">{text.noConnected}</p> : <>
        <div className="row"><Face look={pm!.look} size={48} /><b>{text.pm}</b></div>
        <div className="three"><label>{text.tool}<select value={provider} onChange={(event) => setChosen({ provider: event.target.value as Provider, model: '', effort: null })}>{tools.map((one) => <option key={one} value={one}>{TOOLS[one]}</option>)}</select></label>
          <ModelFields key={provider} provider={provider} model={provider === chosen.provider ? chosen.model : ''} effort={chosen.effort} onChange={(model, effort) => setChosen({ provider, model, effort })} /></div>
        <ul className="team">{employees.length > 1
          ? employees.filter((one) => one.id !== 'pm').map((one) => <li key={one.id}><Face look={one.look} size={48} /><b><bdi>{one.name}</bdi></b><small>{one.title} · <bdi>{TOOLS[one.provider]}</bdi></small></li>)
          : team.map((one) => {
            const role = one.role as Template;
            const set = (some: Pick<EmployeeInput, 'provider' | 'model' | 'effort'>): void => setPicked((old) => ({ ...old, [role]: some }));
            return (
              <li key={role}><div className="who"><Face look={one.look!} size={40} /><div><b>{one.name}</b><small>{one.title}</small></div></div>
                <div className="fields">
                  <label>{text.tool}<select value={one.provider} onChange={(event) => set({ provider: event.target.value as Provider, model: '', effort: null })}>{tools.map((tool) => <option key={tool} value={tool}>{TOOLS[tool]}</option>)}</select></label>
                  <ModelFields key={one.provider} provider={one.provider} model={one.model} effort={one.effort} onChange={(model, effort) => set({ provider: one.provider, model, effort })} />
                </div>
              </li>);
          })}</ul>
        {employees.length === 1 && <button type="button" disabled={busy || team.some((one) => !one.model)} onClick={() => void hireThree()}>{busy ? text.loading : text.teamOffer}</button>}
      </>}</> },
    { title: text.stepReady, done: true, body: <><p className="soft">{text.stepReadyNote}</p><button type="button" className="example" onClick={() => { useOffice.setState({ draft: example, chat: 'beside' }); finish(); }}>{example}</button></> },
  ];
  const now = steps[step]!;
  const next = async (): Promise<void> => { if (step === 2 && !(await savePm())) return; refresh(); setStep(step + 1); };
  return (
    <Dialog title={text.welcome} onClose={finish} footer={<>
      <button type="button" className="text" onClick={finish}>{text.skip}</button><span className="grow" />
      {step > 0 && <button type="button" onClick={() => setStep(step - 1)}>{text.back}</button>}
      {step < steps.length - 1 ? <button type="button" className={now.done ? 'main' : ''} onClick={() => void next()}>{text.next}</button> : <button type="button" className="main" onClick={finish}>{text.start}</button>}
    </>}>
      {step === 0 && <><Languages /><p className="intro">{text.intro}</p></>}
      <ol className="steps" aria-label={text.welcomeNote}>{steps.map((one, i) => <li key={i} aria-current={i === step ? 'step' : undefined} data-done={one.done && i < step}>{i < step && one.done ? <Icon name="check" /> : number(i + 1)}</li>)}</ol>
      <div className="fields"><h3>{now.title}</h3>{now.body}</div>
    </Dialog>
  );
}

/** Who works in a folder that becomes a project, or whose team takes the place of the one here. */
export function WhoWindow({ of, onClose }: { of: NonNullable<ReturnType<typeof useOffice.getState>['who']>; onClose: () => void }) {
  const text = useText();
  const state = useOffice((office) => office.state);
  const target = 'take' in of ? of.take : null;
  const others = state.projects.filter((one) => one.id !== target);
  // the one the user comes from
  const [from, setFrom] = useState((others.find((one) => one.id === state.home && state.teams[one.id]!.employees.length > 1) ?? others.find((one) => state.teams[one.id]!.employees.length > 1) ?? others[0])!.id);
  const [alone, setAlone] = useState(false);
  const [free, setFree] = useState(false);
  const [busy, setBusy] = useState(false);
  const team = state.teams[from]?.employees ?? [];
  const here = target === null ? [] : state.teams[target]?.employees.filter((one) => one.id !== 'pm') ?? [];
  const full = alone ? [] : team.filter((one) => one.level === 'full');
  const names = (people: typeof team): string => people.map((one) => (one.id === 'pm' ? text.pm : one.name)).join(text.comma);
  const go = async (): Promise<void> => {
    setBusy(true);
    const done = target === null ? await settleProject((of as { folder: string }).folder, { from, alone, free }) : await act(async () => { await engine.takeTeam(target, from, free); forgetSteps(target); return true; });
    setBusy(false);
    if (!done) return;
    // as after a project that asks nothing
    if (target === null) closeList();
    onClose();
  };
  const pick = others.length > 1 ? <select aria-label={text.project} value={from} onChange={(event) => { setFrom(event.target.value); setFree(false); setAlone(false); }}>{others.map((one) => <option key={one.id} value={one.id}>{one.name}</option>)}</select> : <b><bdi>{others[0]?.name}</bdi></b>;
  const faces = (people: typeof team): ReactNode => <span className="faces">{people.map((one) => <span key={one.id}><Face look={one.look} size={34} /><small><bdi>{one.id === 'pm' ? text.pm : one.name}</bdi></small></span>)}</span>;
  return (
    <Dialog title={'take' in of ? `${text.team.take} · \u2068${state.projects.find((one) => one.id === target)?.name ?? ''}\u2069` : `${text.team.who} · \u2068${of.name}\u2069`} onClose={onClose} footer={<>
      <span className="grow" /><button type="button" onClick={onClose}>{text.cancel}</button>
      <button type="button" className="main" data-do="who" disabled={busy} onClick={() => void go()}>{target === null ? text.team.open : text.team.takeIt}</button>
    </>}>
      <div className="fields who-works">
        {target === null ? <>
          <div className="choice" data-on={!alone}><label><input type="radio" name="who" checked={!alone} onChange={() => setAlone(false)} autoFocus />{text.team.same}</label>{pick}{faces(team)}</div>
          <div className="choice" data-on={alone}><label><input type="radio" name="who" checked={alone} onChange={() => setAlone(true)} />{text.team.alone}</label></div>
        </> : <><div className="choice" data-on="true"><span>{text.team.from}</span>{pick}{faces(team)}</div><p>{here.length ? text.team.replaces(names(here)) : text.team.replacesNobody}</p></>}
        {full.length > 0 && <div className="card"><p>{text.team.full(names(full))}</p><label className="tick"><input type="checkbox" checked={free} onChange={(event) => setFree(event.target.checked)} />{text.team.fullToo}</label></div>}
        <p className="soft">{target === null ? text.team.note : text.team.stays}</p>
      </div>
    </Dialog>
  );
}
