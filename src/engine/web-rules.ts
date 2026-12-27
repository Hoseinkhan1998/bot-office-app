// What an employee may do on a page alone, what the CEO is asked about each time, and what only the CEO does.
// The office judges the element and its form as it finds them; the words of the employee count for nothing here.
// Whatever it does not know, it asks about.
import type { ActReason, HandReason, SentField } from '../shared/web-types';

/** An element as it was found on the page. All words in it come from the page. */
export interface Thing {
  /** Which frame of the page, and by which name the element is found in it. */
  frame: string;
  selector: string;
  /** Changes when anything a person would decide by changes. */
  print: string;
  tag: string;
  /** Of inputs and buttons, as the browser understands it: a plain button in a form is "submit". */
  type: string;
  role: string;
  /** What can be read on it. */
  text: string;
  /** Its other names: label, aria-label, title, placeholder, name, id. */
  names: string;
  /** Where a link leads; empty for everything else, and for links that lead nowhere. */
  href: string;
  download: boolean;
  /** It takes text. */
  field: boolean;
  /** contenteditable or a text area: Enter means a new line or "send", and nobody can tell which. */
  long: boolean;
  autocomplete: string;
  most: number;
  /** It opens or closes something on the page: a menu, a tab, a details box. */
  opens: boolean;
  form: { action: string; method: string; role: string; fields: (SentField & { type: string })[]; /** What its sending button says. */ button: string } | null;
}
export type Act = 'click' | 'type' | 'choose' | 'enter';
export type Verdict = { say: 'free' } | { say: 'ask'; reason: ActReason } | { say: 'hand'; reason: HandReason };

export const SECRET = [
  'passwords?', 'passwd', 'pwd', 'pass ?phrase', 'pass ?code', 'pin', 'pin ?code', 'otp', 'one time (?:code|password|pin)', '2fa', 'mfa', 'totp', '(?:verification|security|sms|auth|authentication|login|confirmation|activation) ?code', 'cvv2?', 'cvc2?', 'csc', 'card ?(?:number|no|num|holder|expiry)', 'cc ?(?:number|num|exp|csc|name)?', 'credit ?card', 'debit ?card', 'expiry(?: date)?', 'expiration(?: date)?', 'iban', 'account ?number', 'secret', 'recovery (?:code|phrase)', 'seed phrase', 'private key', 'api ?key', 'token',
  'رمز(?: \\S+)*', 'گذرواژه', 'گذر واژه', 'کلمه عبور', 'پسورد', 'پین', 'کد (?:تایید|فعال ?سازی|ورود|یک ?بار مصرف|پیامک ?شده|پیامکی|امنیتی|دو مرحله ای)', 'شماره کارت', 'تاریخ انقضا(?:ی کارت)?', 'انقضا', 'شماره شبا', 'شبا', 'شماره حساب',
].join('|');
/**
 * How words are read, and which fields nobody but the user types in and nobody reads.
 * It also becomes part of a script inside the page, so that such a value never leaves it: it may use nothing from outside.
 */
export function wording(secret: string) {
  /** One way of writing for words that look the same. */
  const plain = (text: string): string => text.normalize('NFKC').toLowerCase().replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[ۀة]/g, 'ه').replace(/[أإآ]/g, 'ا').replace(/[\u064b-\u0655\u0670\u0640]/g, '')
    .replace(/[\u200b-\u200f\u00ad\u2060]/g, ' ').replace(/[^\p{L}\p{N}+@]+/gu, ' ').trim();
  /** Whole words only, so that "display" is not "pay". */
  const has = (text: string, words: string): boolean => new RegExp(`(?:^| )(?:${words})(?= |$)`).test(text);
  /** Names of fields are often written together: "cardNumber", "user_password", "newPassword1". */
  const spread = (names: string): string => plain(names.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/([A-Za-z])(\d)/g, '$1 $2'));
  const isSecret = ({ type, autocomplete, names, most }: { type: string; autocomplete: string; names: string; most: number }): boolean => {
    if (type === 'password' || /(?:^|\s)(?:current-password|new-password|one-time-code|cc-[a-z-]+)(?:\s|$)/i.test(autocomplete)) return true;
    if (/^(?:checkbox|radio|submit|button|reset|image|file|search|range|color)$/.test(type)) return false;
    // one box for each digit
    if (most === 1 && /^(?:text|tel|number)$/.test(type)) return true;
    return has(spread(names), secret) || has(plain(names), secret);
  };
  return { plain, has, spread, isSecret };
}
export const { plain, has, spread, isSecret } = wording(SECRET);

const FREE: Verdict = { say: 'free' };
const ask = (reason: ActReason): Verdict => ({ say: 'ask', reason });

/** Things on the page itself that are called like dangerous ones. Taken out before the words are judged. */
const HARMLESS_PAIRS = new RegExp(`(?:^| )(?:${[
  '(?:delete|remove|clear|reset|save|add|apply) (?:all |the |this |my )?(?:\\w+ )?(?:filters?|search|sort|sorting)', 'clear (?:the )?selection', '(?:sort|order|ordered) by(?: \\w+)*', 'pay attention', 'order of(?: \\w+)*',
  '(?:حذف|پاک کردن|برداشتن|اعمال|ثبت) (?:همه |این )?(?:فیلتر(?: ?ها)?|جستجو|جست و جو|مرتب سازی)', 'ترتیب(?: \\S+)*',
].join('|')})(?= |$)`, 'g');

/** Strong words: they name an act with a result outside this page. The order counts, because one button may say several. */
const ACTS: [ActReason, string][] = [
  ['pay', 'pay|pay now|payment|checkout|check out|donate|transfer|send money|top up|پرداخت|پرداخت کن|پرداخت و\\S*|تسویه|تسویه حساب|واریز|انتقال وجه|کارت به کارت|شارژ|کمک مالی'],
  ['order', 'order|order now|buy|buy now|purchase|reserve|book|book now|add to (?:cart|bag|basket)|place order|subscribe|start (?:free )?trial|bid|سفارش|ثبت سفارش|خرید|بخر|میخرم|رزرو|رزرو کن|افزودن به سبد(?: خرید)?|اضافه به سبد(?: خرید)?|اشتراک|نوبت بگیر|ثبت نوبت'],
  ['delete', 'delete|remove|erase|destroy|discard|empty trash|clear all|clear data|unsubscribe|cancel (?:order|subscription|membership|booking|account|plan)|حذف|حذف کن|پاک کن|پاک کردن|لغو (?:سفارش|اشتراک|عضویت|رزرو|حساب)|از بین بردن'],
  ['sign', 'log ?in|sign ?in|log ?out|sign ?out|sign ?up|register|create account|create an account|join|join now|(?:continue|log in|sign in|sign up) with \\w+|ورود|وارد شوید|وارد شدن|خروج|خارج شوید|خروج از حساب|ثبت ?نام|عضویت|عضو شوید|ایجاد حساب|ساخت حساب|ورود با \\S+'],
  ['publish', 'publish|post|tweet|share|comment|reply|release|deploy|go live|upload|like|follow|vote|rate|review|انتشار|منتشر کن|منتشر کردن|اشتراک گذاری|به اشتراک بگذار\\S*|ارسال نظر|ثبت نظر|نظر دادن|پاسخ|پسندیدن|دنبال کردن|رای دادن|امتیاز دادن'],
  ['terms', 'accept|accept all|agree|i agree|allow|allow all|consent|i consent|terms|terms (?:and|of) \\w+|got it accept|پذیرش|پذیرفتن|می ?پذیرم|قبول|قبول دارم|قبول میکنم|قبول می کنم|موافقم|موافقت|موافق هستم|قوانین|شرایط|اجازه میدهم'],
  ['account', 'save changes|update (?:profile|account|settings|password|email|address)|change (?:password|email|plan|name|address)|save|connect|disconnect|link account|verify|activate|deactivate|enable|disable|revoke|invite|ذخیره|ذخیره تغییرات|ثبت تغییرات|تغییر رمز|تغییر ایمیل|ویرایش حساب|به روز ?رسانی|فعال ?سازی|فعال کردن|غیرفعال کردن|تایید حساب|دعوت'],
  ['send', 'send|submit|contact|request|apply|apply now|confirm|yes|ok|okay|done|finish|complete|continue|proceed|ارسال|ارسال کن|بفرست|فرستادن|ثبت|ثبت کن|درخواست|تایید|تایید می ?کنم|بله|باشه|تمام|پایان|ادامه|تکمیل'],
];
const actIn = (text: string, only?: ActReason[]): ActReason | null => ACTS.find(([reason, words]) => (!only || only.includes(reason)) && has(text, words))?.[0] ?? null;

const CARD = 'card ?(?:number|no|num|holder|expiry)|cc ?(?:number|num|exp|csc|name)|credit ?card|debit ?card|cvv2?|cvc2?|csc|iban|شماره کارت|شماره شبا|شبا|تاریخ انقضا(?:ی کارت)?';
const PRICE = /[$€£¥₹]\s?\d|\d[\d.,٬٫]*\s?(?:[$€£¥₹]|usd\b|eur\b|gbp\b|تومان|تومن|ریال)/iu;
const TILL = /(?:^|[.-])(?:pay|payments?|checkout|paypal|stripe|shaparak|zarinpal|idpay|zibal|nextpay|sadad|behpardakht)(?:[.-]|$)/;
const TILLS = 'pay|payments?|checkout|check out|billing|orders?|purchase|cart|basket|subscribe|پرداخت|تسویه(?: حساب)?|خرید|سبد خرید|سفارش';

const BASKET = 'add to (?:cart|bag|basket)|افزودن به سبد(?: خرید)?|اضافه به سبد(?: خرید)?';
/** Putting something into a basket and subscribing spend nothing by themselves; what is left of the words says whether more is meant. */
const buys = (words: string): boolean => actIn(words.replace(new RegExp(`(?:^| )(?:${BASKET}|subscribe|اشتراک)(?= |$)`, 'g'), ' ').replace(/ +/g, ' ').trim(), ['pay', 'order']) !== null;
/** Whether opening this address by itself orders or pays. */
export const spends = (url: string): ActReason | null => {
  const reason = actOf(url);
  if (reason !== 'pay' && reason !== 'order') return null;
  return reason === 'pay' || ordersBy(url) ? reason : null;
};

/**
 * Whether a step that would be asked about is about money. With full access that is all that is left to ask, so a plain
 * "Continue" counts too when a price stands on it, a card is in its form, or its page is a till.
 */
export function costs(reason: ActReason, thing: Pick<Thing, 'text' | 'names' | 'href' | 'type' | 'role' | 'form'>, url: string): ActReason | null {
  const words = [plain(thing.text), plain(thing.names)].join(' ').replace(/ +/g, ' ').trim();
  const gathers = reason === 'order' && !buys(words) && !buys(plain(thing.form?.button ?? '')) && !(thing.href && spends(thing.href));
  if (reason === 'pay' || (reason === 'order' && !gathers)) return reason;
  if (!['send', 'terms', 'account', 'unsure', 'order'].includes(reason) || /^(?:checkbox|radio|switch|option)$/.test(thing.type || thing.role)) return null;
  if (thing.form?.fields.some((one) => has(spread(one.name), CARD) || has(plain(one.name), CARD)) || PRICE.test(thing.text.normalize('NFKC'))) return 'pay';
  // the basket itself is no till for what is put into it
  const tills = has(`${words} ${plain(thing.form?.button ?? '')}`, BASKET) ? TILLS.replace('cart|basket|', '').replace('سبد خرید|', '') : TILLS;
  return [url, thing.form?.action ?? ''].some((one) => {
    try {
      const { hostname, pathname } = new URL(one);
      return TILL.test(hostname) || pathname.split('/').some((part) => { let word = part; try { word = decodeURIComponent(part); } catch { /* as it stands */ } return new RegExp(`^(?:${tills})$`).test(plain(word.replace(/\.\w{2,5}$/, ''))); });
    } catch { return false; }
  }) ? 'pay' : null;
}

/** Buttons that only change what is shown. */
const SHOWS = 'next|next page|previous|previous page|prev|back|more|show more|load more|read more|see more|view more|show|show all|view|view all|see all|expand|collapse|open|open menu|close|hide|dismiss|cancel|no|no thanks|not now|skip|reject|reject all|decline|deny|only necessary|menu|navigation|search|find|filters?|sort|details|play|pause|stop|zoom in|zoom out|up|down|left|right|today|copy|print|tab|language|dark mode|light mode|table of contents|contents|بعدی|صفحه بعد|قبلی|صفحه قبل|بازگشت|بیشتر|نمایش|نمایش بیشتر|موارد بیشتر|مشاهده|مشاهده همه|مشاهده بیشتر|همه|باز کردن|بستن|پنهان کردن|انصراف|خیر|نه|بعدا|رد|رد کردن|رد همه|نمی پذیرم|منو|فهرست|جستجو|جست و جو|یافتن|فیلتر(?: ?ها)?|مرتب سازی|جزئیات|جزییات|پخش|توقف|بزرگ نمایی|بالا|پایین|امروز|کپی|چاپ|زبان|حالت شب';
/** "Show the map": what comes after the verb is only shown. Words that name an act are judged before. */
const SHOWN = '(?:show|view|see|hide|expand|collapse)(?: \\S+){1,4}|(?:نمایش|مشاهده|دیدن|نشان دادن)(?: \\S+){1,4}';
const shows = (text: string): boolean => text !== '' && new RegExp(`^(?:(?:${SHOWS})(?: \\d+)?|${SHOWN})$`).test(text);

const CAPTCHA = 'captcha|re ?captcha|h ?captcha|turnstile|i m not a robot|i am not a robot|not a robot|i am human|i m human|verify you are human|من ربات نیستم|ربات نیستم|کپچا|کد (?:تصویر|تصویری|امنیتی تصویر|داخل تصویر)|عبارت (?:تصویر|امنیتی)|حروف تصویر';

export const isCaptcha = (thing: Pick<Thing, 'text' | 'names'>): boolean => has(plain(thing.text), CAPTCHA) || has(spread(thing.names), CAPTCHA) || has(plain(thing.names), CAPTCHA);

/** Whether one of the parts of an address is one of these words. */
function saysIn(url: string): (list: string) => boolean {
  let words: string[] = [];
  try {
    const { pathname, searchParams } = new URL(url);
    words = [...pathname.split('/'), ...[...searchParams].flat()].map((one) => { try { return decodeURIComponent(one); } catch { return one; } }).map((one) => plain(one.replace(/\.\w{2,5}$/, '')));
  } catch { /* no address says nothing */ }
  return (list) => words.some((one) => new RegExp(`^(?:${list})$`).test(one));
}
const ordersBy = (url: string): boolean => saysIn(url)('place order|buy now|purchase');

/** Addresses that do something just by being opened. */
export function actOf(url: string): ActReason | null {
  const is = saysIn(url);
  if (is('log ?out|sign ?out|log ?off|sign ?off|خروج')) return 'sign';
  if (is('delete|remove|destroy|unsubscribe|deactivate|delete account|حذف|لغو عضویت')) return 'delete';
  if (is('add to cart|add to basket|place order|buy now|purchase')) return 'order';
  if (is('pay|pay now|پرداخت')) return 'pay';
  if (is('publish|vote|like|follow')) return 'publish';
  if (is('confirm|verify|activate|approve|accept|revoke|authorize|oauth|confirm email|verify email')) return 'account';
  return null;
}

/** A form that only asks for a list: nothing is left behind on the other side. */
function searches(form: NonNullable<Thing['form']>, words: string): boolean {
  if (form.method !== 'get' || form.fields.some((one) => one.hidden || one.type === 'password' || one.type === 'file')) return false;
  if (actIn(`${plain(form.button)} ${words}`.replace(HARMLESS_PAIRS, ' '), ['pay', 'order', 'delete', 'sign', 'publish', 'terms', 'account'])) return false;
  return form.role === 'search' || form.fields.some((one) => one.type === 'search' || /^(?:q|query|s|search|keywords?|term)$/i.test(one.name)) || has(plain(form.button), 'search|find|filters?|sort|show|جستجو|جست و جو|یافتن|فیلتر(?: ?ها)?|نمایش');
}

/** What the office says to one step on one element. */
export function judge(thing: Thing, act: Act): Verdict {
  const text = plain(thing.text);
  const words = `${text} ${plain(thing.names)}`.replace(HARMLESS_PAIRS, ' ').replace(/ +/g, ' ').trim();
  if (isCaptcha(thing)) return { say: 'hand', reason: 'captcha' };
  if (thing.type === 'file') return { say: 'hand', reason: 'upload' };
  if (thing.field && isSecret(thing)) return { say: 'hand', reason: 'secret' };
  if (act === 'type') return FREE;
  if (act === 'choose') return actIn(words, ['terms']) ? ask('terms') : FREE;
  if (act === 'enter' && thing.field) {
    if (thing.form && searches(thing.form, '')) return FREE;
    if (!thing.form && !thing.long && (thing.type === 'search' || /^(?:searchbox|combobox)$/.test(thing.role))) return FREE;
    return ask((thing.form && actIn(plain(thing.form.button))) || 'send');
  }

  if (thing.field) return FREE; // a click only puts the cursor there
  if (/^(?:checkbox|radio)$/.test(thing.type) || /^(?:checkbox|radio|switch|option)$/.test(thing.role)) return actIn(words, ['terms']) ? ask('terms') : thing.role === 'switch' ? ask('account') : FREE;
  if (thing.href) {
    // a link opens a page; only its address, or short words that name an act, make it more than that
    const known = actOf(thing.href);
    if (known) return ask(known);
    const short = words.split(' ').length <= 4 ? words : '';
    if (has(short, '(?:continue|log in|sign in|sign up) with \\w+|log ?out|sign ?out|خروج|خروج از حساب|ورود با \\S+')) return ask('sign');
    const first = /^(?:pay now|pay|place order|buy now|add to (?:cart|bag|basket)|delete|remove|erase|unsubscribe|publish|accept all|i agree|پرداخت|ثبت سفارش|افزودن به سبد خرید|حذف|لغو عضویت|انتشار|موافقم)$/.exec(plain(thing.text).replace(HARMLESS_PAIRS, ' ').trim());
    return first ? ask(actIn(first[0]) ?? 'unsure') : FREE;
  }
  if (/^(?:upload|choose file|browse files?|attach|attach file|بارگذاری فایل|انتخاب فایل|بارگذاری|پیوست)/.test(text)) return { say: 'hand', reason: 'upload' };
  if (thing.form && /^(?:submit|image)$/.test(thing.type)) return searches(thing.form, words) ? FREE : ask(actIn(words) ?? 'send');
  const known = actIn(words);
  if (known) return ask(known);
  // inside a form that somebody filled in, "next" may send it
  if (thing.form?.fields.some((one) => one.value !== '' && !/^(?:search|hidden)$/.test(one.type)) && !thing.opens && !has(text, 'close|cancel|back|previous|بستن|انصراف|بازگشت|قبلی')) return ask('unsure');
  if (thing.opens || shows(text) || (text === '' && shows(plain(thing.names)))) return FREE;
  // words were taken out because they only name something on the page
  if (words === '' && text !== '') return FREE;
  return ask('unsure');
}
