import { useSignal } from '@preact/signals';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { Thoughts } from '../../protocol.ts';
import { type Page, PageTabs } from '../components/PageTabs.tsx';

type Thought = Thoughts['thoughts'][number];

type Props = {
  thoughts: Thought[];
  onAdd: (text: string) => Promise<void>;
  onRemove: (thought: Thought) => Promise<void>;
  /** Moves a thought that has grown past a social post to the ideas, as a blog post idea. */
  onToIdeas: (thought: Thought) => Promise<void>;
  go: (page: Page) => void;
};

/**
 * The social page: thoughts to turn into social posts, from writing/thoughts.md. The box at the top
 * has the focus when the page opens, so a thought goes down before it's gone. Esc leaves the box
 * for the list; there J/K or arrows move, N (or /) goes back to the box, M moves a thought to the
 * ideas, ⌫ removes one, and Esc or P goes to the posts page.
 */
export function SocialView({ thoughts, onAdd, onRemove, onToIdeas, go }: Props) {
  // Signals, not state: a key handler must see the previous key's effect straight away.
  const selected = useSignal(0);
  const confirming = useSignal<Thought | undefined>(undefined);
  const error = useSignal<string | undefined>(undefined);
  const box = useRef<HTMLInputElement>(null);
  const props = useRef({ thoughts, onRemove, onToIdeas, go });
  props.current = { thoughts, onRemove, onToIdeas, go };
  const index = Math.min(selected.value, thoughts.length - 1);
  const failed = (err: Error) => (error.value = err.message);
  const remove = (thought: Thought) => {
    confirming.value = undefined;
    error.value = undefined;
    onRemove(thought).catch(failed);
  };

  useLayoutEffect(() => {
    box.current?.focus();
    function onKey(e: KeyboardEvent) {
      const { thoughts, onRemove, onToIdeas, go } = props.current;
      if (e.metaKey || e.ctrlKey || e.altKey || document.activeElement === box.current) return;
      const doing = (fn: () => void) => {
        e.preventDefault();
        error.value = undefined;
        fn();
      };
      const failed = (err: Error) => (error.value = err.message);
      if (confirming.value) {
        const thought = confirming.value;
        if (e.code === 'Enter') doing(() => {
          confirming.value = undefined;
          onRemove(thought).catch(failed);
        });
        else if (e.code === 'Escape') doing(() => (confirming.value = undefined));
        return;
      }
      const move = (by: number) => (selected.value = Math.max(0, Math.min(thoughts.length - 1, selected.value + by)));
      const current = thoughts[Math.min(selected.value, thoughts.length - 1)];
      if (e.code === 'KeyN' || e.code === 'Slash') doing(() => box.current?.focus());
      else if (e.code === 'Escape' || e.code === 'KeyP') doing(() => go('posts'));
      else if (e.code === 'KeyI') doing(() => go('ideas'));
      else if (e.code === 'KeyJ' || e.code === 'ArrowDown') doing(() => move(1));
      else if (e.code === 'KeyK' || e.code === 'ArrowUp') doing(() => move(-1));
      else if (e.code === 'KeyM' && current) doing(() => void onToIdeas(current).catch(failed));
      else if ((e.code === 'Backspace' || e.code === 'Delete') && current) doing(() => (confirming.value = current));
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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
                    <span class="thought-actions">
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
        </div>
      </main>
      <footer class="status">
        <PageTabs on="social" go={go} />
        <div class="status-stats">
          <span>N new</span>
          {thoughts.length > 0 && <span>M to ideas</span>}
          {thoughts.length > 0 && <span>⌫ remove</span>}
        </div>
      </footer>
    </>
  );
}
