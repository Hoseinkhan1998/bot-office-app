/** The sample day: words that both the scripted team and the window need. */
export type Language = 'fa' | 'en';

/** How long a question of the sample waits for the visitor before the day goes on without an answer. */
export const SAMPLE_WAIT = 15_000;

/** What the visitor "writes" at the beginning. */
export const SAMPLE_MESSAGE: Record<Language, string> = {
  en: 'Our customers cannot find the cheaper teas. Let them sort the list by price, please.',
  fa: 'مشتری‌ها چای‌های ارزان‌تر را پیدا نمی‌کنند. لطفاً کاری کنید که بتوانند فهرست را بر اساس قیمت بچینند.',
};
