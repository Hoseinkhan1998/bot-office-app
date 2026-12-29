// The name of a chat until somebody gives it a proper one: the beginning of its first message.

const END = String.raw`(?![\p{L}\p{N}\u200c])`;
/** Words with which a message begins and that say nothing about its subject. */
const HELLO = new RegExp(String.raw`^(?:سلام(?:\s+علیکم)?|درود|(?:صبح|ظهر|عصر|شب|روز|وقت)(?:\s*|\u200c)(?:ت(?:ون|ان)?\s+)?(?:به\s*خیر|بخیر)|خسته\s+نباش(?:ید|ین|ی)|hi(?:\s+there)?|hello(?:\s+there)?(?!\s+world)|hey(?:\s+there)?|good\s+(?:morning|afternoon|evening|day)|greetings)${END}`, 'iu');
/** What often follows a greeting. Taken away only behind one. */
const SMALL = new RegExp(String.raw`^(?:(?:حالت|حالتون|حالتان)\s+(?:خوبه|چطوره)|خوب(?:ی|ید|ین|ه)|چطور(?:ی|ید|ین)|چه\s+خبر|عزیز(?:م)?|دوست\s+من|رفیق|ببین(?:ید|ین)?|وقتتون\s+(?:بخیر|به\s*خیر)|how\s+are\s+you(?:\s+doing)?(?:\s+today)?|how(?:'|’)?s\s+it\s+going|everyone|all|team|listen|look)${END}`, 'iu');
const BETWEEN = /^[\s,،.;؛:!?؟…\-–—]+|^\p{Extended_Pictographic}\ufe0f?/u;

/** The line without a greeting at its beginning; empty when there was nothing else. */
export function withoutHello(line: string): string {
  let left = line.trim(), greeted = false;
  for (;;) {
    const found = HELLO.exec(left) ?? (greeted ? SMALL.exec(left) : null);
    if (!found) return left;
    greeted = true;
    left = left.slice(found[0].length);
    for (let sign = BETWEEN.exec(left); sign; sign = BETWEEN.exec(left)) left = left.slice(sign[0].length);
  }
}

const said = (line: string): boolean => /[\p{L}\p{N}]/u.test(line);
/** Whether there is more in it than a greeting. */
export const hasSubject = (text: string): boolean => text.split(/\r?\n/).some((line) => said(withoutHello(line)));

/** At most this long, with the sign that it was cut. */
export const FIRST_NAME = 48;
/** The first line that says something, cut at a word. Empty when nothing is said at all. */
export function firstName(text: string): string {
  const lines = text.split(/\r?\n/).filter(said);
  const line = (lines.map(withoutHello).find(said) ?? lines[0] ?? '').replace(/\s+/g, ' ').trim();
  if (line.length <= FIRST_NAME) return line;
  const start = line.slice(0, FIRST_NAME);
  const at = start.lastIndexOf(' ');
  return `${(at > FIRST_NAME / 3 ? start.slice(0, at) : start.replace(/[\ud800-\udbff]$/, '')).replace(/[\s,،.;؛:\-–—(«"]+$/, '')}…`;
}
