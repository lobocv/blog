export type Page = 'posts' | 'ideas' | 'social' | 'schedule';

/** The status line's tabs between the posts page (P), the ideas page (I), the thoughts (T, the social page) and the schedule (W, for week). */
export function PageTabs({ on, go }: { on: Page; go: (page: Page) => void }) {
  const tab = (page: Page, label: string, key: string) => (
    <button type="button" class={`status-view${on === page ? ' on' : ''}`} aria-pressed={on === page} title={`${label} (${key})`} onClick={() => go(page)}>
      {label}
    </button>
  );
  return (
    <div class="status-views">
      {tab('posts', 'Posts', 'P')}
      {tab('ideas', 'Ideas', 'I')}
      {tab('social', 'Thoughts', 'T')}
      {tab('schedule', 'Schedule', 'W')}
    </div>
  );
}
