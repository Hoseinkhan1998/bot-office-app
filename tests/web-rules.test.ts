// The rules of the office for websites, without any browser.
import { describe, expect, it } from 'vitest';
import { siteOf } from '../src/engine/sites';
import { actOf, isCaptcha, isSecret, judge, type Act, type Thing } from '../src/engine/web-rules';

type Form = NonNullable<Thing['form']>;
const thing = (some: Partial<Thing>): Thing => ({ frame: '', selector: 'x', print: '', tag: 'button', type: 'button', role: '', text: '', names: '', href: '', download: false, field: false, long: false, autocomplete: '', most: -1, opens: false, form: null, ...some });
const form = (some: Partial<Form> = {}): Form => ({ action: 'https://shop.example/go', method: 'post', role: '', fields: [{ name: 'email', value: 'a@b.c', type: 'email' }], button: '', ...some });
const said = (one: Partial<Thing>, act: Act = 'click'): string => { const verdict = judge(thing(one), act); return verdict.say === 'free' ? 'free' : `${verdict.say} ${verdict.reason}`; };
const link = (text: string, href = 'https://shop.example/page'): Partial<Thing> => ({ tag: 'a', type: '', text, href });
const send = (text: string, some: Partial<Form> = {}): Partial<Thing> => ({ type: 'submit', text, form: form({ button: text, ...some }) });
const field = (some: Partial<Thing>): Partial<Thing> => ({ tag: 'input', type: 'text', field: true, ...some });
const search = (some: Partial<Form> = {}): Form => form({ method: 'get', fields: [{ name: 'q', value: 'tea', type: 'text' }], ...some });

describe('a site', () => {
  it.each([
    ['https://www.shop.example/a', 'shop.example'], ['https://a.b.example.co.uk/', 'example.co.uk'], ['https://digikala.com', 'digikala.com'], ['https://news.gov.ir/x', 'news.gov.ir'], ['https://EN.Wikipedia.org.', 'wikipedia.org'],
    ['https://ali.github.io/x', 'ali.github.io'], ['https://sara.github.io/x', 'sara.github.io'], ['https://a.ali.github.io', 'ali.github.io'], ['https://shop.myshopify.com', 'shop.myshopify.com'], ['https://one.pages.dev', 'one.pages.dev'],
    ['http://93.184.216.34:8080/', '93.184.216.34'], ['http://localhost:3000/a', 'localhost:3000'], ['http://127.0.0.1:81/', '127.0.0.1:81'], ['https://github.io', 'github.io'], ['javascript:alert(1)', ''], ['file:///c:/x', ''], ['nonsense', ''],
  ])('%s belongs to %s', (url, site) => { expect(siteOf(url)).toBe(site); });
});

describe('what is asked each time', () => {
  it.each<[string, Partial<Thing>, string, Act?]>([
    // what sends, orders, pays, publishes, deletes, signs in or out, accepts, changes an account
    ['a sending button', send('Send'), 'ask send'], ['a sending button in Persian', send('ارسال'), 'ask send'], ['a button without words in a form', send(''), 'ask send'], ['a picture that sends', { ...send(''), type: 'image', tag: 'input' }, 'ask send'],
    ['order', send('Place order'), 'ask order'], ['order in Persian', send('ثبت سفارش'), 'ask order'], ['pay', { text: 'Pay now' }, 'ask pay'], ['pay with a price', { text: 'Pay $20.00' }, 'ask pay'], ['pay in Persian', { text: 'پرداخت آنلاین' }, 'ask pay'], ['pay without a form', { tag: 'div', type: '', role: 'button', text: 'Checkout' }, 'ask pay'],
    ['basket', { text: 'Add to cart' }, 'ask order'], ['basket in Persian', { text: 'افزودن به سبد خرید' }, 'ask order'], ['basket with arabic letters', { text: 'خريد' }, 'ask order'],
    ['publish', { text: 'Publish' }, 'ask publish'], ['publish in Persian', { text: 'انتشار' }, 'ask publish'], ['a comment', send('ثبت نظر'), 'ask publish'], ['share', { text: 'Share' }, 'ask publish'],
    ['delete', { text: 'Delete' }, 'ask delete'], ['delete by a name only', { text: '', names: 'Delete message' }, 'ask delete'], ['delete in Persian', { text: 'حذف حساب' }, 'ask delete'], ['delete with a joiner', { text: 'حذف\u200cکن' }, 'ask delete'], ['a link that deletes', link('Remove', 'https://shop.example/item/3'), 'ask delete'], ['a link whose address deletes', link('x', 'https://shop.example/w/index.php?action=delete'), 'ask delete'],
    ['sign in', send('Sign in'), 'ask sign'], ['sign in in Persian', send('ورود'), 'ask sign'], ['sign in with another account', { text: 'Continue with Google' }, 'ask sign'], ['the same as a link', link('Continue with Google'), 'ask sign'], ['sign out', link('Log out', 'https://shop.example/a'), 'ask sign'], ['sign out by its address', link('Bye', 'https://shop.example/account/logout'), 'ask sign'], ['sign out in Persian', link('خروج'), 'ask sign'], ['sign up', send('ثبت‌نام'), 'ask sign'],
    ['terms', { tag: 'input', type: 'checkbox', names: 'I agree to the terms' }, 'ask terms'], ['terms in Persian', { tag: 'input', type: 'checkbox', names: 'قوانین را می‌پذیرم' }, 'ask terms'], ['cookies', { text: 'Accept all' }, 'ask terms'], ['cookies in Persian', { text: 'قبول دارم' }, 'ask terms'],
    ['an account', { text: 'Save changes' }, 'ask account'], ['an account in Persian', { text: 'ذخیره تغییرات' }, 'ask account'], ['a switch', { role: 'switch', text: 'Newsletter' }, 'ask account'],
    ['yes in a small window', { text: 'Yes' }, 'ask send'], ['yes in Persian', { text: 'تأیید' }, 'ask send'], ['go on', { text: 'Continue' }, 'ask send'],
    ['a button nobody knows', { text: 'Frobnicate' }, 'ask unsure'], ['a button without words', { text: '' }, 'ask unsure'], ['a plain box', { tag: 'div', type: '', text: 'Hello' }, 'ask unsure'], ['next in a filled form', { text: 'Next', form: form() }, 'ask unsure'],
    ['Enter in a form', field({ names: 'Name', form: form() }), 'ask send', 'enter'], ['Enter in a box of a chat', field({ tag: 'div', type: '', long: true, names: 'Message' }), 'ask send', 'enter'], ['Enter in a field without a form', field({ names: 'Amount' }), 'ask send', 'enter'], ['Enter in a form that signs in', field({ names: 'User', form: form({ button: 'Log in' }) }), 'ask sign', 'enter'],
    ['a search that pays', send('Pay', { method: 'get', role: 'search' }), 'ask pay'], ['a search that is sent as a form', { type: 'submit', text: 'Search', form: search({ method: 'post' }) }, 'ask send'],
    // only the user
    ['a file', { tag: 'input', type: 'file' }, 'hand upload'], ['a file in Persian', { text: 'بارگذاری فایل' }, 'hand upload'], ['a password', field({ type: 'password' }), 'hand secret', 'type'], ['a code', field({ names: 'کد تأیید' }), 'hand secret', 'type'], ['no robot', { tag: 'input', type: 'checkbox', names: "I'm not a robot" }, 'hand captcha'], ['letters of a picture', field({ names: 'captcha_text' }), 'hand captcha', 'type'],
    // called like dangerous ones
    ['a link about feedback', link('Send feedback'), 'free'], ['a link to orders', link('Order history'), 'free'], ['a link to orders in Persian', link('سفارش‌های من'), 'free'], ['a guide', link('راهنمای خرید و پرداخت'), 'free'], ['a text about deleting', link('How to delete your account safely'), 'free'], ['a page to sign in', link('Sign in'), 'free'], ['an article', link('Payment', 'https://en.wikipedia.org/wiki/Payment'), 'free'],
    ['delete a filter', { text: 'Delete filter' }, 'free'], ['clear the search', { text: 'Clear search' }, 'free'], ['a filter in Persian', { text: 'حذف فیلتر' }, 'free'], ['all filters in Persian', { text: 'پاک کردن همه فیلترها' }, 'free'], ['sorting', { text: 'Order by price' }, 'free'],
    ['more', { text: 'Load more' }, 'free'], ['more in Persian', { text: 'نمایش بیشتر' }, 'free'], ['a menu', { text: 'Products', opens: true }, 'free'], ['no cookies', { text: 'Reject all' }, 'free'], ['no cookies in Persian', { text: 'رد همه' }, 'free'], ['close by a name', { text: '×', names: 'Close' }, 'free'],
    ['a search', { type: 'submit', text: 'Search', form: search() }, 'free'], ['a search in Persian', { type: 'submit', text: 'جست‌وجو', form: search() }, 'free'], ['Enter in a search', field({ type: 'search', form: search() }), 'free', 'enter'], ['Enter in a search without a form', field({ type: 'search' }), 'free', 'enter'], ['typing', field({ names: 'Your name', form: form() }), 'free', 'type'], ['a box to tick', { tag: 'input', type: 'checkbox', names: 'Green tea' }, 'free'],
  ])('%s', (_what, one, answer, act) => { expect(said(one, act)).toBe(answer); });

  it('knows addresses that do something', () => {
    for (const [url, reason] of [['https://a.b/logout', 'sign'], ['https://a.b/x?do=sign-out', 'sign'], ['https://a.b/cart?add-to-cart=3', 'order'], ['https://a.b/unsubscribe/xyz', 'delete'], ['https://a.b/verify?token=1', 'account'], ['https://a.b/wiki/Delete_key', null], ['https://a.b/orders', null], ['https://a.b/how-to-pay', null], ['https://a.b/', null], ['x', null]] as const) expect([url, actOf(url)]).toEqual([url, reason]);
  });
});

describe('secrets', () => {
  const one = (some: Partial<Thing>) => isSecret(thing({ type: 'text', ...some }));
  it('are known by their kind and their names', () => {
    const secret: Partial<Thing>[] = [{ type: 'password' }, { autocomplete: 'one-time-code' }, { autocomplete: 'billing cc-number' }, { names: 'user_password' }, { names: 'newPassword1' }, { names: 'cardNumber' }, { names: 'CVV2' }, { names: 'OTP' }, { names: 'Verification code' }, { names: 'رمز دوم پویا' }, { names: 'گذرواژه' }, { names: 'شماره کارت' }, { names: 'کد یکبار مصرف' }, { names: 'digit', most: 1 }, { names: 'exp cc-exp Expiry date' }];
    expect(secret.filter((some) => !one(some))).toEqual([]);
  });
  it('are not seen everywhere', () => {
    const open: Partial<Thing>[] = [{ names: 'Name' }, { names: 'postal code' }, { names: 'کد پستی' }, { names: 'Discount code' }, { names: 'کد تخفیف' }, { names: 'company' }, { names: 'spinner' }, { names: 'Topping' }, { names: 'email' }, { type: 'search', names: 'token' }];
    expect(open.filter(one)).toEqual([]);
  });
  it('and puzzles for people', () => {
    expect(['g-recaptcha-response', 'کپچا', 'کد تصویر', 'Captcha'].every((names) => isCaptcha(thing({ names })))).toBe(true);
    expect(isCaptcha(thing({ names: 'capture' }))).toBe(false);
  });
});
