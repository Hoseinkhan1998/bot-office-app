// A talk as one Markdown file: who said what and when, and what came of the tasks. No thoughts and nothing of the program.
import type { Conversation, EngineEvent, Question, SentFile, Task } from '../shared/engine-types';
import type { Proposal } from '../shared/hiring';

interface Known { chat: Conversation; project: string; events: EngineEvent[]; simulated: boolean; fa: boolean; name(id: string): string; task(id: string): Task | undefined; question(id: string): Question | undefined }

const WORDS = {
  en: { project: 'Project', simulated: 'Simulated: nothing here was done by a real agent.', files: 'Files', task: 'Task for', brief: 'Brief', result: 'Result', asks: 'asks', answer: 'Answer', team: 'proposes people', hired: 'hired', declined: 'declined', forked: 'Forked here. What stands above comes from another chat.', back: 'Changes taken back', troubled: 'could not go on', plan: 'only a plan' },
  fa: { project: 'پروژه', simulated: 'نمایشی: هیچ‌چیز این‌جا کار یک ایجنت واقعی نیست.', files: 'فایل‌ها', task: 'کار برای', brief: 'شرح', result: 'نتیجه', asks: 'می‌پرسد', answer: 'جواب', team: 'افرادی را پیشنهاد می‌کند', hired: 'استخدام شد', declined: 'رد شد', forked: 'فورک از همین‌جا. آنچه بالاتر است از گفت‌وگوی دیگری آمده.', back: 'تغییرهای پس گرفته‌شده', troubled: 'نتوانست ادامه دهد', plan: 'فقط نقشه' },
};
const STATES: Record<string, [string, string]> = {
  accepted: ['accepted', 'پذیرفته‌شده'], reported: ['reported', 'گزارش‌شده'], returned: ['returned', 'برگشته'], running: ['at work', 'در حال کار'], waiting: ['waiting', 'در انتظار'], queued: ['waiting', 'در انتظار'],
  stopped: ['stopped', 'متوقف'], interrupted: ['interrupted', 'نیمه‌کاره'], failed: ['failed', 'ناموفق'], blocked: ['blocked', 'گیرکرده'],
};
const two = (n: number): string => String(n).padStart(2, '0');
const when = (at: number): string => { const day = new Date(at); return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())} ${two(day.getHours())}:${two(day.getMinutes())}`; };
const read = (data: Record<string, unknown>, key: string): string => (typeof data[key] === 'string' ? data[key] : '');

export function talkText({ chat, project, events, simulated, fa, name, task, question }: Known): string {
  const say = WORDS[fa ? 'fa' : 'en'];
  const parts = [`# ${chat.title}`, `${say.project}: ${project} · ${when(chat.createdAt)}`, ...(simulated ? [`**${say.simulated}**`] : [])];
  const head = (who: string, at: number, what = ''): string => `## ${name(who)}${what && ` ${what}`} · ${when(at)}`;
  for (const { type, at, taskId, employeeId, data } of events) {
    if (type === 'message' && taskId === null) {
      const to = read(data, 'to'), files = ((data['files'] as SentFile[] | undefined) ?? []).map((one) => one.name);
      parts.push(head(read(data, 'from'), at, data['from'] === 'ceo' && to && to !== 'pm' ? `${fa ? '←' : '→'} ${name(to)}` : ''), ...(data['plan'] ? [`(${say.plan})`] : []), read(data, 'text'), ...(files.length ? [`${say.files}: ${files.join(fa ? '، ' : ', ')}`] : []));
    } else if (type === 'task' && data['title'] !== undefined) {
      const one = (data['was'] as Task | undefined) ?? task(taskId!);
      if (!one || one.direct) continue;
      const { report } = one;
      parts.push(`### ${say.task} ${name(one.to)}: ${one.title} (${STATES[one.status]?.[fa ? 1 : 0] ?? one.status}) · ${when(at)}`, `${say.brief}: ${one.brief}`,
        ...(report ? [`${say.result}: ${report.summary}`, ...(report.changes.length ? [report.changes.map((line) => `- ${line}`).join('\n')] : [])] : []));
    } else if (type === 'question') {
      const answer = data['answer'] ?? question(read(data, 'id'))?.answer;
      parts.push(head(employeeId ?? 'pm', at, say.asks), read(data, 'text'), ...(answer ? [`${say.answer}: ${String(answer)}`] : []));
    } else if (type === 'proposal-decided' || (type === 'proposal' && data['was'])) {
      const was = data['was'] as Proposal;
      parts.push(head('pm', at, say.team), was.why, was.people.filter((one) => !one.out).map((one) => `- ${one.name}, ${one.title}`).join('\n'), `(${was.status === 'hired' ? say.hired : say.declined})`);
    } else if (type === 'problem') parts.push(`*${name(employeeId ?? 'pm')} ${say.troubled} · ${when(at)}*`);
    else if (type === 'taken-back') parts.push(`*${say.back}: ${(data['files'] as string[]).join(fa ? '، ' : ', ')} · ${when(at)}*`);
    else if (type === 'forked') parts.push('---', `*${say.forked}*`);
  }
  return `${parts.filter(Boolean).join('\n\n')}\n`;
}
