// The panel of the demo office, which only a developer switch starts: a label that is always there while the office is
// simulated, and behind it a few controls for trying things out.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ACTIVITIES, type Activity, type Role } from '../../shared/office/types';
import { demo, world } from './office';

const source = demo!;

type Language = 'fa' | 'en';

const TEXT = {
  en: {
    badge: 'Simulated',
    off: 'Demo off',
    title: 'Demo office',
    note: 'Temporary controls. Nothing here is real work.',
    demo: 'Demo running',
    add: 'Add a robot',
    idle: 'Idle',
    remove: 'Remove',
    full: 'All six desks are taken. Remove a robot first.',
    leaving: 'leaving',
    arriving: 'arriving',
    close: 'Close',
    roles: { developer: 'Developer', researcher: 'Researcher', designer: 'Designer', analyst: 'Analyst', writer: 'Writer', reviewer: 'Reviewer', pm: 'Product manager', ceo: 'CEO' },
    activities: { idle: 'Idle', thinking: 'Thinking', coding: 'Coding', researching: 'Researching', designing: 'Designing', data: 'Data', writing: 'Writing', reviewing: 'Reviewing', waiting: 'Waiting for approval', done: 'Done', error: 'Error' },
  },
  fa: {
    badge: 'نمایشی',
    off: 'نمایش خاموش است',
    title: 'دفتر نمایشی',
    note: 'کنترل‌های موقت. هیچ‌کدام کار واقعی نیست.',
    demo: 'نمایش روشن باشد',
    add: 'افزودن ربات',
    idle: 'بیکار',
    remove: 'حذف',
    full: 'هر شش میز پر است. اول یک ربات را حذف کنید.',
    leaving: 'در حال رفتن',
    arriving: 'در حال آمدن',
    close: 'بستن',
    roles: { developer: 'برنامه‌نویس', researcher: 'پژوهشگر', designer: 'طراح', analyst: 'تحلیل‌گر', writer: 'نویسنده', reviewer: 'بازبین', pm: 'مدیر محصول', ceo: 'مدیرعامل' },
    activities: { idle: 'بیکار', thinking: 'فکر کردن', coding: 'برنامه‌نویسی', researching: 'پژوهش', designing: 'طراحی', data: 'داده', writing: 'نوشتن', reviewing: 'بازبینی', waiting: 'منتظر تأیید', done: 'تمام شد', error: 'خطا' },
  },
} satisfies Record<Language, unknown>;

let version = 0;
source?.subscribe(() => version++);
world.subscribe(() => version++);
const subscribe = (changed: () => void) => {
  const stop = [source.subscribe(changed), world.subscribe(changed)];
  return () => stop.forEach((end) => end());
};

export function Panel() {
  useSyncExternalStore(subscribe, () => version);
  const [open, setOpen] = useState(false);
  const [language, setLanguage] = useState<Language>('fa');
  const [refused, setRefused] = useState(false);
  const text = TEXT[language];

  useEffect(() => {
    if (!refused) return;
    const timer = setTimeout(() => setRefused(false), 5000);
    return () => clearTimeout(timer);
  }, [refused]);

  const records = source.list();
  // those who have been removed stay on the list until they have walked out
  const gone = [...world.actors.values()].filter((a) => !records.some((r) => r.id === a.id));

  return (
    <>
      <button type="button" className="badge" data-on={source.enabled} aria-expanded={open} onClick={() => setOpen(!open)}>
        {source.enabled ? `${TEXT.fa.badge} · ${TEXT.en.badge}` : `${TEXT.fa.off} · ${TEXT.en.off}`}
      </button>
      {open && (
        <section className="panel" dir={language === 'fa' ? 'rtl' : 'ltr'} lang={language} aria-label={text.title}>
          <header>
            <h2>{text.title}</h2>
            <button type="button" onClick={() => setLanguage(language === 'fa' ? 'en' : 'fa')}>
              {language === 'fa' ? 'EN' : 'فا'}
            </button>
            <button type="button" onClick={() => setOpen(false)} aria-label={text.close}>
              ×
            </button>
          </header>
          <p>{text.note}</p>
          <label>
            <input type="checkbox" checked={source.enabled} onChange={(event) => source.setEnabled(event.target.checked)} />
            {text.demo}
          </label>
          <ul>
            {records.map((r) => (
              <li key={r.id}>
                <i style={{ background: r.look.color }} />
                <span>
                  {text.roles[r.role as Role]}
                  {world.actors.get(r.id)?.arriving ? <small> ({text.arriving})</small> : null}
                </span>
                <select
                  aria-label={text.roles[r.role as Role]}
                  value={r.activity}
                  onChange={(event) => source.setActivity(r.id, event.target.value as Activity)}
                >
                  {ACTIVITIES.map((activity) => (
                    <option key={activity} value={activity}>
                      {text.activities[activity]}
                    </option>
                  ))}
                </select>
                <button type="button" onClick={() => source.setActivity(r.id, 'idle')}>
                  {text.idle}
                </button>
                <button type="button" disabled={r.role === 'pm' || r.role === 'ceo'} onClick={() => source.remove(r.id)}>
                  {text.remove}
                </button>
              </li>
            ))}
            {gone.map((a) => (
              <li key={a.id}>
                <i style={{ background: a.look.color }} />
                <span>
                  {text.roles[a.role]} <small>({text.leaving})</small>
                </span>
              </li>
            ))}
          </ul>
          <button type="button" className="add" onClick={() => setRefused(!source.add().ok)}>
            {text.add}
          </button>
          {refused && <p role="alert">{text.full}</p>}
        </section>
      )}
    </>
  );
}
