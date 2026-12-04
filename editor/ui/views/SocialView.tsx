import { useSignal } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { Standalones, Thoughts } from '../../protocol.ts';
import { type Page, PageTabs } from '../components/PageTabs.tsx';

type Thought = Thoughts['thoughts'][number];
type Post = Standalones['posts'][number];
/** One row: a thought, or a standalone post made from one. The keys move through both lists as one. */
type Row = { kind: 'thought'; thought: Thought } | { kind: 'post'; post: Post };

type Props = {
  thoughts: Thought[];
  /** Standalone posts made from thoughts, newest first. */
  posts: Post[];
  onAdd: (text: string) => Promise<void>;
  onRemove: (thought: Thought) => Promise<void>;
  /** Moves a thought that has grown past a social post to the ideas, as a blog post idea. */
  onToIdeas: (thought: Thought) => Promise<void>;
  /** Makes a standalone post from the thought and opens it on the share page, where Claude drafts it. */
  onStart: (thought: Thought) => Promise<void>;
  /** Opens a standalone post on the share page. */
  onOpen: (id: string) => void;
  go: (page: Page) => void;
};

/** How far along a post is, eg "2 of 3 posted" or "drafting". */
function progress(p: Post): string {
  if (p.posted) return `${p.posted} of ${p.written} posted`;
  return p.written ? `${p.written} drafted` : 'drafting';
}

/**
 * The thoughts page (the social page): thoughts to turn into social posts, from
 * writing/thoughts.md, and the posts made from them. The box at the top has the focus when the
 * page opens, so a thought goes down before it's gone. Esc leaves the box for the list; there J/K
 * or arrows move, ↵ makes a post from a thought (or opens a post), N (or /) goes back to the box,
 * M moves a thought to the ideas, ⌫ removes one, and Esc or P goes to the posts page.
 */
export function SocialView({ thoughts, posts, onAdd, onRemove, onToIdeas, onStart, onOpen, go }: Props) {
  // Signals, not state: a key handler must see the previous key's effect straight away.
  const selected = useSignal(0);
  const confirming = useSignal<Thought | undefined>(undefined);
  const starting = useSignal<Thought | undefined>(undefined);
  const error = useSignal<string | undefined>(undefined);
  const box = useRef<HTMLInputElement>(null);
  const rows: Row[] = [...thoughts.map((thought) => ({ kind: 'thought' as const, thought })), ...posts.map((post) => ({ kind: 'post' as const, post }))];
  const index = Math.min(selected.value, rows.length - 1);
  const failed = (err: Error) => (error.value = err.message);
  const remove = (thought: Thought) => {
    confirming.value = undefined;
    error.value = undefined;
    onRemove(thought).catch(failed);
  };
  // Starting a post waits on the server, so a second ↵ meanwhile is ignored.
  const start = (thought: Thought) => {
    if (starting.value) return;
    starting.value = thought;
    error.value = undefined;
    onStart(thought).catch((err: Error) => {
      starting.value = undefined;
      failed(err);
    });
  };
  const props = useRef({ rows, onToIdeas, go, start, remove, onOpen });
  props.current = { rows, onToIdeas, go, start, remove, onOpen };

  useLayoutEffect(() => {
    box.current?.focus();
    function onKey(e: KeyboardEvent) {
      const { rows, onToIdeas, go, start, remove, onOpen } = props.current;
      if (e.metaKey || e.ctrlKey || e.altKey || document.activeElement === box.current) return;
      const doing = (fn: () => void) => {
        e.preventDefault();
        error.value = undefined;
        fn();
      };
      if (confirming.value) {
        const thought = confirming.value;
        if (e.code === 'Enter') doing(() => remove(thought));
        else if (e.code === 'Escape') doing(() => (confirming.value = undefined));
        return;
      }
      const move = (by: number) => (selected.value = Math.max(0, Math.min(rows.length - 1, selected.value + by)));
      const row = rows[Math.min(selected.value, rows.length - 1)];
      const thought = row?.kind === 'thought' ? row.thought : undefined;
      if (e.code === 'KeyN' || e.code === 'Slash') doing(() => box.current?.focus());
      else if (e.code === 'Escape' || e.code === 'KeyP') doing(() => go('posts'));
      else if (e.code === 'KeyI') doing(() => go('ideas'));
      else if (e.code === 'KeyW') doing(() => go('schedule'));
      else if (e.code === 'KeyJ' || e.code === 'ArrowDown') doing(() => move(1));
      else if (e.code === 'KeyK' || e.code === 'ArrowUp') doing(() => move(-1));
      else if (e.code === 'Enter' && row) doing(() => (row.kind === 'thought' ? start(row.thought) : onOpen(row.post.id)));
      else if (e.code === 'KeyM' && thought) doing(() => void onToIdeas(thought).catch((err: Error) => (error.value = err.message)));
      else if ((e.code === 'Backspace' || e.code === 'Delete') && thought) doing(() => (confirming.value = thought));
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const current = rows[index];

  return (
    <>
      <main class="page page-centered">
        <div class="column drafts">
          <div class="drafts-head">
            <h1 class="drafts-title">Thoughts</h1>
          </div>
          <input
            ref={box}
            class="drafts-name"
            aria-label="A new thought"
            placeholder="A thought, then ↵. Start with [series] to tag it"
            onKeyDown={(e) => {
              e.stopPropagation();
              const input = e.currentTarget;
              if (e.key === 'Escape') input.blur();
              else if (e.key === 'Enter' && !e.isComposing && input.value.trim()) {
                error.value = undefined;
                onAdd(input.value).then(
                  () => {
                    input.value = '';
                    selected.value = 0;
                  },
                  (err: Error) => (error.value = err.message),
                );
              }
            }}
          />
          {error.value && <p class="drafts-error">{error.value}</p>}
          {thoughts.length === 0 && <p class="drafts-empty">No thoughts yet.</p>}
          <ul class="drafts-list ideas-list" role="listbox" aria-label="Thoughts">
            {thoughts.map((thought, i) => (
              <li
                key={`${thought.date}${thought.text}`}
                role="option"
                aria-selected={i === index}
                class={`draft idea${i === index ? ' on' : ''}`}
                onMouseEnter={() => !confirming.value && (selected.value = i)}
              >
                {confirming.value === thought ? (
                  <span class="draft-meta draft-confirm idea-meta">
                    Remove this thought? ↵ remove · esc keep
                    <span class="thought-actions">
                      <button type="button" class="thought-remove" onClick={() => remove(thought)}>
                        Remove
                      </button>
                      <button type="button" onClick={() => (confirming.value = undefined)}>
                        Keep
                      </button>
                    </span>
                  </span>
                ) : (
                  <span class="draft-meta idea-meta">
                    {thought.date}
                    {thought.series && <span class="idea-series">{thought.series}</span>}
                    {starting.value === thought && <span>Starting a post…</span>}
                    <span class="thought-actions">
                      <button type="button" title="Make a post from it (↵)" onClick={() => start(thought)}>
                        Make a post
                      </button>
                      <button type="button" title="Move to the ideas (M)" onClick={() => void onToIdeas(thought).catch(failed)}>
                        To ideas
                      </button>
                      <button type="button" class="thought-remove" title="Remove (⌫)" onClick={() => (confirming.value = thought)}>
                        Remove
                      </button>
                    </span>
                  </span>
                )}
                <span class="idea-text">{thought.text}</span>
              </li>
            ))}
          </ul>
          {posts.length > 0 && (
            <>
              <h2 class="drafts-title drafts-title-later">Posts</h2>
              <ul class="drafts-list ideas-list" role="listbox" aria-label="Posts">
                {posts.map((post, j) => {
                  const i = thoughts.length + j;
                  return (
                    <li
                      key={post.id}
                      role="option"
                      aria-selected={i === index}
                      class={`draft idea${i === index ? ' on' : ''}`}
                      onMouseEnter={() => !confirming.value && (selected.value = i)}
                      onClick={() => onOpen(post.id)}
                    >
                      <span class="draft-meta idea-meta">
                        {post.id.slice(0, 10)}
                        {post.series && <span class="idea-series">{post.series}</span>}
                        <span>{progress(post)}</span>
                      </span>
                      <span class="idea-text">{post.title}</span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </main>
      <footer class="status">
        <PageTabs on="social" go={go} />
        <div class="status-stats">
          <span>N new</span>
          {current?.kind === 'thought' && <span>↵ make a post</span>}
          {current?.kind === 'post' && <span>↵ open</span>}
          {current?.kind === 'thought' && <span>M to ideas</span>}
          {current?.kind === 'thought' && <span>⌫ remove</span>}
        </div>
      </footer>
    </>
  );
}
