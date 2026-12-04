import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Upcoming } from '../../protocol.ts';
import { type Page, PageTabs } from '../components/PageTabs.tsx';

type Props = {
  schedule: Upcoming;
  /** Fixed by the caller so the days shown don't depend on the clock. */
  now: Date;
  /** Opens the share page of the article or thought a post belongs to. */
  onOpen: (kind: Upcoming['posts'][number]['kind'], key: string) => void;
  /** Moves a post to the ISO date and time `at`. The caller reloads the list. */
  onMove: (post: Post, at: string) => Promise<void>;
  /** Takes a post off Buffer's queue. The caller reloads the list. */
  onUnschedule: (post: Post) => Promise<void>;
  go: (page: Page) => void;
};

type Post = Upcoming['posts'][number];

const DAYS_SHOWN = 14;

const dayStart = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const addDays = (date: Date, days: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
/** The Monday that starts the week holding `date`. */
const weekStart = (date: Date) => addDays(dayStart(date), -((date.getDay() + 6) % 7));

const dayHeading = (date: Date) => date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const pad = (n: number) => String(n).padStart(2, '0');
const dayValue = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const timeValue = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;
const clock = (at: string) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(at));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * The schedule page: every scheduled social post by day, from today to two weeks out (further when
 * something is scheduled later), with empty days marked so gaps stand out. Click a post to open
 * its share page, or Move or Unschedule it. P, I and T (or Esc) go to the other pages.
 */
export function ScheduleView({ schedule, now, onOpen, onMove, onUnschedule, go }: Props) {
  const [moving, setMoving] = useState<string>();
  const [error, setError] = useState('');
  const idOf = (p: Post) => `${p.kind}/${p.key}/${p.network}`;
  /** Runs a change; the caller reloads the list either way, so only the message is kept here. */
  const run = async (change: () => Promise<void>) => {
    setError('');
    try {
      await change();
    } catch (err) {
      setError((err as Error).message);
    }
  };
  const props = useRef({ go });
  props.current = { go };

  useLayoutEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement) return; // typing a new day or time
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
          {error && <p class="share-error">{error}</p>}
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
                  <div class="sched-row" key={idOf(p)}>
                    <button type="button" class="sched-post" onClick={() => onOpen(p.kind, p.key)}>
                      <span class="sched-time">{clock(p.at)}</span>
                      <span class="sched-net">{p.label}</span>
                      <span class="sched-what">
                        {p.title}
                        <small>{p.kind === 'share' ? 'article' : 'from a thought'}</small>
                      </span>
                    </button>
                    {moving === idOf(p) ? (
                      <form
                        class="sched-actions"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const form = new FormData(e.currentTarget as HTMLFormElement);
                          setMoving(undefined);
                          void run(() => onMove(p, new Date(`${form.get('day')}T${form.get('time')}`).toISOString()));
                        }}
                      >
                        <input class="share-field" type="date" name="day" aria-label="New day" required defaultValue={dayValue(new Date(p.at))} />
                        <input class="share-field" type="time" name="time" aria-label="New time" required defaultValue={timeValue(new Date(p.at))} />
                        <button type="submit" class="sched-action">Save</button>
                        <button type="button" class="sched-action" onClick={() => setMoving(undefined)}>Cancel</button>
                      </form>
                    ) : (
                      <span class="sched-actions">
                        <button type="button" class="sched-action" onClick={() => setMoving(idOf(p))}>Move</button>
                        <button type="button" class="sched-action" onClick={() => void run(() => onUnschedule(p))}>Unschedule</button>
                      </span>
                    )}
                  </div>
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
