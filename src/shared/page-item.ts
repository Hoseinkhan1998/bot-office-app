import type { PageItem } from './browser-types';
import type { Attachment } from './engine-types';

export const MOST_TEXT = 600;

/** Letters nobody can see: they could carry words to the model that the card does not show. */
const UNSEEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180f\u200b\u200d-\u200f\u202a-\u202e\u2060-\u206f\u2800\u3164\ufe00-\ufe0f\ufeff\uffa0\ufff0-\ufffb]|[\u{1d173}-\u{1d17a}\u{e0000}-\u{e0fff}]/gu;
export const seen = (text: string, most: number): string => {
  const clean = text.replace(UNSEEN, '').replace(/[^\S\n]+/g, ' ').replace(/ ?\n\s*/g, '\n').trim();
  return clean.length > most ? `${clean.slice(0, most)}…` : clean;
};

/** The words of a card. The card shows exactly these and the PM gets exactly these. */
export function itemText(item: PageItem): string {
  const page = `Page: ${item.page}`;
  if (item.kind === 'picture') return page;
  if (item.kind === 'errors') return [page, ...item.errors.map((one) => `- ${one.text}${one.from ? ` (${one.from})` : ''}`)].join('\n');
  return [page, `Element: ${item.selector}`, `Size: ${item.width} × ${item.height}`, `Text: ${item.text || '-'}`].join('\n');
}

/** What goes along with the message, marked as coming from a page. */
export function itemFiles(item: PageItem, index: number): Attachment[] {
  const name = `${item.kind}-${index + 1}`;
  const picture = item.kind === 'errors' ? null : item.picture;
  return [
    { name: `${name}.txt`, mime: 'text/plain', data: itemText(item), page: true },
    ...(picture ? [{ name: `${name}.jpg`, mime: 'image/jpeg', data: picture, page: true }] : []),
  ];
}
