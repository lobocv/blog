export type Page = 'posts' | 'ideas' | 'social';

/** The status line's tabs between the posts page (P), the ideas page (I) and the thoughts (T, the social page). */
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
    </div>
  );
}
