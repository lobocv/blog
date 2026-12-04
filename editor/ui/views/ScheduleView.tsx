import { useLayoutEffect, useRef } from 'preact/hooks';
import type { Upcoming } from '../../protocol.ts';
import { type Page, PageTabs } from '../components/PageTabs.tsx';

type Props = {
  schedule: Upcoming;
  /** Fixed by the caller so the days shown don't depend on the clock. */
  now: Date;
  /** Opens the share page of the article or thought a post belongs to. */
  onOpen: (kind: Upcoming['posts'][number]['kind'], key: string) => void;
  go: (page: Page) => void;
};

const DAYS_SHOWN = 14;

const dayStart = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
/** The Monday that starts the week holding `date`. */
const weekStart = (date: Date) => addDays(dayStart(date), -((date.getDay() + 6) % 7));

const dayHeading = (date: Date) => date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const clock = (at: string) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(at));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * The schedule page: every scheduled social post by day, from today to two weeks out (further when
 * something is scheduled later), with empty days marked so gaps stand out. Click a post to open
 * its share page. P, I and T (or Esc) go to the other pages.
 */
export function ScheduleView({ schedule, now, onOpen, go }: Props) {
  const props = useRef({ go });
  props.current = { go };

  useLayoutEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const { go } = props.current;
      const to: Record<string, Page> = { Escape: 'posts', KeyP: 'posts', KeyI: 'ideas', KeyT: 'social' };
      if (!to[e.code]) return;
      e.preventDefault();
      go(to[e.code]);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const today = dayStart(now);
  const last = schedule.posts.reduce((latest, p) => Math.max(latest, dayStart(new Date(p.at)).getTime()), 0);
  const length = Math.max(DAYS_SHOWN, Math.round((last - today.getTime()) / 86_400_000) + 1);
  const days = Array.from({ length }, (_, i) => addDays(today, i));
  const byDay = Map.groupBy(schedule.posts, (p) => dayKey(new Date(p.at)));

  const thisWeek = weekStart(now);
  const nextWeek = addDays(thisWeek, 7);
  const inWeek = (start: Date) => schedule.posts.filter((p) => weekStart(new Date(p.at)).getTime() === start.getTime()).length;

  return (
    <>
      <main class="page page-centered">
        <div class="column drafts">
          <div class="drafts-head">
            <h1 class="drafts-title">Schedule</h1>
          </div>
          <p class="drafts-empty">
            {schedule.posts.length
              ? `${plural(schedule.posts.length, 'post')} lined up over the next ${plural(Math.ceil(length / 7), 'week')}. Click one to open its share page.`
              : 'Nothing scheduled yet.'}
          </p>
          {schedule.failed.map((f) => (
            <p class="share-error" key={`${f.kind}/${f.key}/${f.network}`}>
              {`Buffer couldn't post the ${f.network} post for “${f.title}”: ${f.reason}. It's back to ready.`}
            </p>
          ))}
          <div class="sched-weeks">
            <span class="sched-week">This week: {inWeek(thisWeek)}</span>
            <span class="sched-week">Next week: {inWeek(nextWeek)}</span>
          </div>
          {days.map((day) => {
            const posts = byDay.get(dayKey(day)) ?? [];
            return (
              <section class="sched-day" key={dayKey(day)}>
                <h2 class="sched-day-head">
                  {dayHeading(day)}
                  {!posts.length && <span class="sched-empty">Nothing scheduled</span>}
                </h2>
                {posts.map((p) => (
                  <button type="button" class="sched-post" key={`${p.kind}/${p.key}/${p.network}`} onClick={() => onOpen(p.kind, p.key)}>
                    <span class="sched-time">{clock(p.at)}</span>
                    <span class="sched-net">{p.label}</span>
                    <span class="sched-what">
                      {p.title}
                      <small>{p.kind === 'share' ? 'article' : 'from a thought'}</small>
                    </span>
                  </button>
                ))}
              </section>
            );
          })}
        </div>
      </main>
      <footer class="status">
        <PageTabs on="schedule" go={go} />
      </footer>
    </>
  );
}
