// Which windows of this computer an employee may use, only look at, or not even see. Decided by the program file behind a
// window and never by its title, which anybody can choose.
import { costs, has, isSecret, judge, plain, type Act, type Thing } from './web-rules';
import type { ActReason, HandReason } from '../shared/web-types';

export type Rule = 'use' | 'look' | 'never';

const list = (text: string): Set<string> => new Set(text.trim().split(/\s*\n\s*/).flatMap((line) => line.split(', ')).map((one) => `${one}.exe`));

/** What keeps passwords: not looked at, not even in a picture of the whole screen. */
const KEEPERS = list(`
  1password, bitwarden, dashlane, enpass, keepass, keepassxc, keepassxc-proxy, keeperpasswordmanager, lastpass, lastpassapp, nordpass
  passwarden, proton pass, protonpass, roboform, robotaskbaricon, rbform, stickypassword, stpass, authy desktop, winauth, passwordsafe, pwsafe, buttercup, padloc, zoho vault`);
/** Looked at, never used: a yes could be given there in the name of the CEO, or there is a better way that asks about money. */
const LOOKED_AT = list(`
  chrome, chromium, msedge, firefox, brave, opera, opera_gx, vivaldi, iexplore, arc, waterfox, librewolf, floorp, zen, tor, yandex, browser, maxthon, palemoon, thorium, duckduckgo, comet, dia, chatgpt atlas, atlas
  cmd, powershell, powershell_ise, pwsh, windowsterminal, windowsterminalpreview, wt, conhost, openconsole, wsl, wslg, bash, sh, git-bash, mintty, alacritty, wezterm, wezterm-gui, kitty, putty, kitty_portable, hyper, tabby, warp, rio, conemu, conemu64, cmder, mobaxterm, termius, securecrt, ubuntu, debian
  claude, codex, antigravity, antigravity ide, agy, chatgpt, gemini, copilot, m365copilot, microsoft.copilot, lm studio, ollama app, jan, goose, perplexity, manus
  code, code - insiders, vscodium, codium, cursor, windsurf, kiro, trae, trae cn, zed, void, positron, devenv, sublime_text, fleet, idea64, idea, webstorm64, pycharm64, phpstorm64, rider64, clion64, goland64, rubymine64, rustrover64, datagrip64, studio64, eclipse, netbeans64, emacs, runemacs, gvim
  consent, credentialuibroker, logonui, lockapp, securityhealthhost, securityhealthsystray, securityhealthui, sechealthui, systemsettings, systemsettingsadminflows, useraccountcontrolsettings, smartscreen, userinit, winlogon
  applicationframehost, regedit, regedt32, mmc, taskmgr, msconfig, control, gpedit, netplwiz, certmgr, resmon, perfmon, procexp, procexp64, processhacker, systeminformer
  mstsc, vmconnect, vmware, virtualboxvm, teamviewer, anydesk, rustdesk, msrdc`);

/** `ours`: the window belongs to this office. A program that is not known by its file is only looked at. */
export function ruleOf(program: string, ours: boolean): Rule {
  const file = program.trim().toLowerCase().split(/[\\/]/).at(-1)!;
  if (ours || /^(?:un|unins\w*)?bot[ -]office\b.*\.exe$/.test(file) || KEEPERS.has(file)) return 'never';
  return !/^[^<>:"|?*]+\.exe$/.test(file) || LOOKED_AT.has(file) ? 'look' : 'use';
}
/** Why a window is only looked at, as the employee hears it. */
export function onlyLook(program: string): string {
  const file = program.toLowerCase();
  if (/^(?:chrome|chromium|msedge|firefox|brave|opera|vivaldi)/.test(file)) return 'Browsers are only looked at. For websites use web_open.';
  return `Windows of ${program || 'a program nobody knows'} are only looked at, so nothing was done. Tell the CEO in plain words where to press there.`;
}

/** What can be read of a field, a button and so on. */
export interface Item {
  /** By which name the program finds it, only until the next look. */
  ref: string;
  role: string;
  name: string;
  value: string;
  states: string[];
  actions: string[];
  /** The name the program itself gave it. */
  id: string;
  box: { x: number; y: number; width: number; height: number } | null;
  kids: Item[];
}
export type Deed = 'press' | 'write' | 'choose' | 'tick' | 'untick' | 'open' | 'close' | 'scroll';

const FIELDS = /^(?:textfield|textarea|textbox|searchfield|searchbox|document|edit)$/;
export const isField = (item: Pick<Item, 'role' | 'actions'>): boolean => FIELDS.test(item.role) || (item.role === 'combobox' && item.actions.includes('TypeText'));
/** Only the CEO types there, and what stands there is not passed on. */
export const isHidden = (item: Item): boolean => item.states.includes('secure') || (isField(item) && isSecret({ type: 'text', autocomplete: '', names: `${item.name} ${/^\d*$/.test(item.id) ? '' : item.id}`.trim(), most: -1 }));

export const all = (items: Item[]): Item[] => items.flatMap((one) => [one, ...all(one.kids)]);

const CLOSES = 'close|exit|quit|close window|بستن|خروج';
/** Programs are not closed: the frame is left out already, so these are the ones a program draws itself. */
export const closes = (item: Item, frame: { x: number; y: number; width: number } | null): boolean => {
  if (!has(plain(item.name), CLOSES) || plain(item.name).split(' ').length > 2) return false;
  if (/^menuitem/.test(item.role)) return !/^(?:close|بستن) /.test(plain(item.name));
  return Boolean(item.box && frame && item.box.y < frame.y + 70 && item.box.x + item.box.width > frame.x + frame.width - 90);
};

const TILLS = 'checkout|check out|payment|pay|billing|پرداخت|تسویه حساب|سبد خرید';
/** The judgement of the websites, on a window. With full access only money is asked about. */
export function weigh(item: Item, deed: Deed, text: string, title: string, items: Item[]): { say: 'free' } | { say: 'ask'; reason: ActReason } | { say: 'hand'; reason: HandReason } {
  if (isHidden(item) && deed !== 'scroll') return { say: 'hand', reason: 'secret' };
  if (deed === 'scroll' || deed === 'open' || deed === 'close') return { say: 'free' };
  const field = isField(item);
  const fields = all(items).filter(isField).map((one) => ({ name: one.name, value: isHidden(one) ? '' : one.value, type: 'text', ...(isHidden(one) && { hidden: true as const }) }));
  const role = { checkbox: 'checkbox', radiobutton: 'radio', radio: 'radio', switch: 'switch', option: 'option', listitem: 'option', treeitem: 'option', row: 'option', cell: 'option' }[item.role] ?? item.role;
  const thing: Thing = {
    frame: '', selector: item.ref, print: '', tag: '', type: '', role, text: deed === 'choose' ? `${text || item.name}` : item.name, names: '', href: '', download: false, field: field && deed !== 'choose', long: false, autocomplete: '', most: -1,
    opens: item.states.includes('haspopup'), form: fields.length ? { action: '', method: 'post', role: '', fields, button: '' } : null,
  };
  const act: Act = deed === 'write' ? 'type' : deed === 'choose' ? 'choose' : 'click';
  // a line of a list is only chosen, unless it is a button in disguise
  const button = role === 'option' && deed === 'press' && plain(item.name).split(' ').length <= 4 ? judge({ ...thing, role: '' }, 'click') : null;
  const verdict = button?.say === 'ask' && ['pay', 'order'].includes(button.reason) ? button : judge(thing, act);
  if (verdict.say !== 'ask') return verdict;
  const money = (button ? verdict.reason as 'pay' : costs(verdict.reason, thing, '')) ?? (!/^(?:checkbox|radio|switch|option)$/.test(role) && ['send', 'terms', 'account', 'unsure'].includes(verdict.reason) && has(plain(title), TILLS) ? 'pay' as const : null);
  return money ? { say: 'ask', reason: money } : { say: 'free' };
}
