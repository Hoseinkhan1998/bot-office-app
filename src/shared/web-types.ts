// Websites that employees use: what the CEO allows, what is asked, and what the window shows of it.

/** The browser of the office, or the user's own Chrome. */
export type Where = 'office' | 'chrome';
/** What employees may do on a site. */
export type SiteRule = 'look' | 'use' | 'never';
/** An answer of the CEO that counts for every task, until it is taken back. It is for one browser; only a no is for both. */
export interface SiteChoice { site: string; rule: SiteRule; at: number; where?: 'chrome' }

/** Why a step on a website is asked each time. `unsure`: the office cannot tell what it does. */
export type ActReason = 'send' | 'order' | 'pay' | 'publish' | 'delete' | 'sign' | 'terms' | 'account' | 'unsure';
/** Why only the CEO can do something on the page. */
export type HandReason = 'secret' | 'captcha' | 'upload' | 'asked';

/** One field of what would be sent. `hidden`: its value is nobody's business, so it is not even here. */
export interface SentField { name: string; value: string; hidden?: true }

/** The question about a website, as the card shows it. Everything that comes from the page is only content. */
export type WebAsk = { site: string; url: string; /** It is about a tab in the user's Chrome. */ where?: 'chrome'; /** It is no website but a window of this computer, and this is its program. `site` is its title then. */ window?: string } & (
  | { type: 'site'; wants: 'look' | 'use'; /** The site has cookies of the user. */ known: boolean; /** The user may choose Chrome for it. `wanted`: they spoke of it. `away`: they did, but it is not connected. */ chrome?: 'ready' | 'wanted' | 'away' }
  | { type: 'act'; reason: ActReason; label: string; /** The site it goes to, when that is another one. */ to: string | null; /** Where it goes cannot be told. */ lost?: true; values: SentField[]; more: number }
  | { type: 'hand'; reason: HandReason; label: string });

/** The last picture of a site, and what was sent there. */
export interface SeenSite {
  site: string;
  url: string;
  title: string;
  at: number;
  picture: string | null;
  where?: 'chrome';
  sent: { reason: ActReason; label: string; to: string | null; values: SentField[]; at: number; /** Nobody was asked: the person has full access. */ free?: true }[];
}

/** What an employee does on a page just now. */
export type WebDoing = 'opens' | 'looks' | 'reads' | 'clicks' | 'types' | 'scrolls' | 'waits' | 'thinks' | 'asks';
/** An employee has this tab. */
export interface Grip {
  projectId: string;
  employeeId: string;
  conversationId: string;
  /** `taken`: the user has the page, and the employee waits. */
  state: 'works' | 'paused' | 'taken';
  doing: WebDoing;
  /** The word or the element it is about. */
  detail: string;
  /** A card asks the user to do something in this page. */
  wants?: true;
}

/** A page that waits for the user, as the strip above the message box shows it. */
export interface WaitingPage {
  projectId: string;
  employeeId: string;
  conversationId: string;
  site: string;
  /** `asked`: the card is still open. `taken`: the user has the page. `kept`: the user paused the work or took the page on purpose. */
  state: 'asked' | 'taken' | 'kept';
}
