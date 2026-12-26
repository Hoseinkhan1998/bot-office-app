// Accounts, settings and the first start.
import { useEffect, useState } from 'react';
import { MOST_EMPLOYEES, type Hookup, type EmployeeInput, type Identity, type Newest, type Probe, type Provider, type Quota, type Settings } from '../../../shared/engine-types';
import { sample } from '../sample';
import { act, addProject, checkAccounts, engine, forgetModels, refresh, useOffice } from '../store';
import { clock, number, percent, TOOLS, useText, type Template } from '../text';
import { isNewer } from '../../../shared/version';
import { draftOf, hire, ModelFields, usableTools } from './People';
import { NoteList } from './Notes';
import { UpdateSettings } from './Updates';
import { ChromeSettings } from './Chrome';
import { SiteList } from './Web';
import { Dialog, Face, Icon, IconButton, Trouble, usePerson } from './parts';

const updating = new Set<Provider>();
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

/** A quiet line when the maker has something newer. Nothing is started before the exact command was seen. */
function Newer({ provider, version }: { provider: Provider; version: string | null }) {
  const text = useText();
  const [found, setFound] = useState<Newest | null>(null);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(updating.has(provider));
  useEffect(() => {
    let here = true;
    void engine.newest(provider).then((one) => { if (here) setFound(one); }, () => {});
    return () => { here = false; };
  }, [provider]);
  if (busy) return <p className="soft" role="status"><i className="pulse" /> {text.account.running}</p>;
  if (!found || !version || !isNewer(found.version, version)) return null;
  const run = async (): Promise<void> => {
    updating.add(provider);
    setBusy(true);
    setSure(false);
    await act(async () => {
      const probe = await engine.update(provider);
      forgetModels(provider);
      useOffice.setState((old) => ({ accounts: { ...old.accounts, [provider]: probe } }));
    });
    updating.delete(provider);
    setBusy(false);
  };
  return (
    <div className="newer">
      <p className="row"><span className="grow">{text.account.newer(`\u2068${found.version}\u2069`)}</span>{!sure && <button type="button" onClick={() => setSure(true)}>{text.account.update}</button>}</p>
      {sure && <><p className="soft">{found.byHand ? text.account.byHand : text.account.sure}</p><pre className="command" dir="ltr">{found.command}</pre>
        <div className="buttons">{!found.byHand && <button type="button" className="main" onClick={() => void run()}>{text.account.run}</button>}<button type="button" onClick={() => setSure(false)}>{found.byHand ? text.close : text.cancel}</button></div></>}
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

/** A sign-in or an installation under way, or why the last one did not work. */
function Progress({ provider, doing }: { provider: Provider; doing: Hookup }) {
  const text = useText(), { hookup } = text;
  const over = doing.step === 'failed' || doing.step === 'late' || doing.step === 'cancelled';
  const own = <button type="button" onClick={() => void act(() => engine.connect(provider, true))}>{hookup.ownWindow}</button>;
  const cancel = <button type="button" onClick={() => void act(() => engine.cancelConnect(provider))}>{over ? text.close : text.cancel}</button>;
  if (!over) {
    const hidden = doing.what === 'login' && (doing.step === 'opening' || doing.step === 'waiting');
    return (
      <div className="fields" role="status">
        <div className="row"><p className="soft grow"><i className="pulse" /> {doing.what === 'install' && doing.step === 'window' ? hookup.installing : hookup.steps[doing.step as keyof typeof hookup.steps]}</p>{cancel}</div>
        {hidden && <div className="row"><p className="soft grow">{hookup.codeHint}</p>{own}</div>}
      </div>
    );
  }
  return (
    <div className="warn" role="alert">
      <p>{doing.what === 'install' ? hookup.notInstalled : doing.step === 'late' ? hookup.late : hookup.failed}{doing.fault && doing.fault !== 'other' && <> {hookup.faults[doing.fault]}</>}</p>
      <Said words={doing.words} />
      <div className="buttons">{doing.what === 'login' && own}{cancel}</div>
    </div>
  );
}

/** Nothing usable was found: the ways to get there. */
function Missing({ provider, probe, busy }: { provider: Provider; probe: Probe; busy: boolean }) {
  const text = useText(), { hookup } = text;
  const [sure, setSure] = useState(false);
  const why = probe.missing === 'app' && provider !== 'fake' ? hookup.missing[provider] : probe.missing === 'old' ? hookup.missing.old : hookup.missing.none;
  return (
    <>
      <p className="soft">{why}</p>
      {sure && !busy ? <div className="newer">
        <p className="soft">{hookup.installSure}</p><pre className="command" dir="ltr">{probe.installer}</pre>
        <div className="buttons"><button type="button" className="main" onClick={() => { setSure(false); void act(() => engine.install(provider)); }}>{hookup.run}</button><button type="button" onClick={() => setSure(false)}>{text.cancel}</button></div>
      </div> : <div className="buttons">
        {probe.installer && <button type="button" className="main" disabled={busy} onClick={() => setSure(true)}>{hookup.install}</button>}
        <button type="button" onClick={() => void act(() => engine.openLink(SITES[provider]))}>{text.officialSite}</button>
        <Choose provider={provider} />
        <button type="button" disabled={busy} onClick={() => checkAccounts(true, provider)}>{text.checkAgain}</button>
      </div>}
    </>
  );
}

const show = (provider: Provider, probe: Probe | null): void => { if (probe) { forgetModels(provider); useOffice.setState((old) => ({ accounts: { ...old.accounts, [provider]: probe } })); } };

function Choose({ provider }: { provider: Provider }) {
  const { hookup } = useText();
  return <button type="button" onClick={() => void act(async () => show(provider, await engine.chooseProgram(provider)))}>{hookup.choose}</button>;
}

function Account({ provider }: { provider: Provider }) {
  const text = useText(), { hookup } = text;
  const probe = useOffice((office) => office.accounts[provider]);
  // kept by the engine, so it outlives this window: the sign-in goes on in the browser
  const doing = useOffice((office) => office.state.doings[provider]);
  const busy = Boolean(doing && !['failed', 'late', 'cancelled'].includes(doing.step));
  const again = <button type="button" onClick={() => checkAccounts(true, provider)}>{hookup.again}</button>;
  const unknown = Boolean(probe?.unchecked && !probe.signedIn);
  const fault = probe?.unchecked ?? probe?.offline;
  return (
    <section className="account" aria-label={TOOLS[provider]}>
      <div className="row">
        <h3><bdi>{TOOLS[provider]}</bdi></h3>
        <span className="grow soft">{!probe ? text.checking : !probe.installed ? text.notInstalled : <>{text.installed} <bdi>{probe.version}</bdi>{probe.through === 'windows' && <> · {hookup.through}</>}</>}</span>
        {probe?.installed && <span className="chip" data-status={probe.signedIn ? 'accepted' : 'returned'}>{unknown ? hookup.unchecked : probe.signedIn ? text.signedIn : text.signedOut}</span>}
        {probe?.installed && !probe.signedIn && <button type="button" className={unknown ? '' : 'main'} disabled={busy} onClick={() => void act(() => engine.connect(provider))}>{text.connect}</button>}
      </div>
      {probe?.signedIn && !probe.unchecked && <Whose provider={provider} />}
      {doing && <Progress provider={provider} doing={doing} />}
      {probe && !probe.installed && <Missing provider={provider} probe={probe} busy={busy} />}
      {fault && !busy && !(doing && unknown) && <div className="warn"><p>{probe?.offline ? hookup.offline : hookup.uncheckedNote} {hookup.faults[fault.fault]}</p><Said words={fault.words} /><div className="buttons">{again}</div></div>}
      {probe?.installed && probe.through === 'unfit' && <p className="warn">{hookup.unfit}</p>}
      {probe?.chosen && <div className="row"><p className={probe.chosen === 'broken' ? 'warn grow' : 'soft grow'}>{probe.chosen === 'broken' ? hookup.chosenBroken : hookup.chosen}</p><button type="button" className="text" onClick={() => void act(async () => show(provider, await engine.forgetProgram(provider)))}>{hookup.takeBack}</button></div>}
      {probe?.problem && probe.installed && <div className="warn"><Trouble told={{ code: null, values: {}, text: probe.problem }} say={text.toolProblem} /></div>}
      {probe?.signedIn && <Quotas quota={probe.quota} />}
      {probe?.signedIn && !probe.quota.length && !fault && <p className="soft">{text.unknownQuota}</p>}
      {probe?.installed && <Newer provider={provider} version={probe.version} />}
      {probe?.personalFile && <p className="soft">{text.personalFile[0]} <code dir="ltr">{probe.personalFile}</code> {text.personalFile[1]}</p>}
    </section>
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
  return <>{providers.map((one) => <Account key={one} provider={one} />)}</>;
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
          {projects.map((one) => <div key={one.id} className="row"><b><bdi>{one.name}</bdi></b><code className="grow" dir="ltr">{one.folder}</code><IconButton icon="note" label={`${text.notes}: ${one.name}`} onClick={() => { saveLimit(); useOffice.setState({ window: { kind: 'notes', project: one.id } }); }} /><IconButton icon="close" label={`${text.forgetProject}: ${one.name}`} onClick={() => void act(async () => { await engine.removeProject(one.id); if (useOffice.getState().projectId === one.id) useOffice.setState({ projectId: null, conversationId: null, timeline: [] }); })} /></div>)}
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

/** Where the makers of the tools say how to install them. */
const SITES: Record<Provider, string> = { codex: 'https://learn.chatgpt.com/docs/codex/cli', antigravity: 'https://antigravity.google/docs/cli', claude: 'https://code.claude.com/docs/en/setup', fake: 'https://example.com/' };

const TRIO: Template[] = ['developer', 'reviewer', 'researcher'];

export function Welcome({ onClose }: { onClose: () => void }) {
  const text = useText();
  const [step, setStep] = useState(0);
  const { projects, employees } = useOffice((office) => office.state);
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
    const { activity: _a, taskId: _t, removed: _r, ...rest } = pm!;
    return (await act(() => engine.saveEmployee({ ...rest, ...chosen, provider }))) !== undefined;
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
  const steps = [
    { title: text.stepAccounts, done: tools.length > 0, body: <><p className="soft">{text.accountsNote}</p><AccountList />{!tools.length && Object.keys(accounts).length > 0 && <p className="soft">{text.noConnected}</p>}<SampleDay lead={text.sample.or} main={!tools.length && Object.keys(accounts).length > 0} /></> },
    { title: text.stepProject, done: projects.length > 0, body: <><p className="soft">{text.stepProjectNote}</p>{projects.map((one) => <p key={one.id}><b><bdi>{one.name}</bdi></b> <code dir="ltr">{one.folder}</code></p>)}<button type="button" className={projects.length ? '' : 'main'} onClick={() => void addProject()}>{projects.length ? text.addProject : text.pickProject}</button></> },
    { title: text.stepTeam, done: employees.length > 1, body: <>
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
        {employees.length === 1 && <button type="button" className="main" disabled={busy || team.some((one) => !one.model)} onClick={() => void hireThree()}>{busy ? text.loading : text.teamOffer}</button>}
      </>}</> },
    { title: text.stepReady, done: true, body: <><p className="soft">{text.stepReadyNote}</p><button type="button" className="example" onClick={() => { useOffice.setState({ draft: text.example, chat: 'beside' }); finish(); }}>{text.example}</button></> },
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
