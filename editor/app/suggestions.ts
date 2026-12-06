// Claude suggests edits through its suggest_edit tool; Calvin settles them in the editor.
import { isSlug } from '../domain/post.ts';
import { settle, suggest } from '../domain/suggestion.ts';
import type { Thread } from '../domain/thread.ts';
import { NotFound, Refused } from './errors.ts';
import type { Clock, PostLibrary, ThreadStore, VoiceLog } from './ports.ts';
import { type FeedbackDeps, logSettle, logSuggestion } from './voice.ts';

type Deps = { library: PostLibrary; threads: ThreadStore; clock: Clock };

async function postText(library: PostLibrary, slug: string) {
  const post = isSlug(slug) ? await library.read(slug) : undefined;
  if (!post) throw new NotFound(`No post named "${slug}".`);
  return post.text;
}

/**
 * From Claude. Refused (with a message Claude can act on) when the suggestion doesn't fit the post.
 * It's logged as a proposal, linked to the turn that made it.
 */
export const suggestEdit =
  (deps: Deps & FeedbackDeps) =>
  async (
    slug: string,
    s: { threadId: string; find: string; replace: string; reason: string; mechanical?: boolean },
  ): Promise<Thread[]> => {
    const { library, threads, clock } = deps;
    const text = await postText(library, slug);
    const id = clock.id();
    const next = await threads.update(slug, (current) => {
      const result = suggest(current, text, { ...s, id, at: clock.now().toISOString() });
      if ('error' in result) throw new Refused(result.error);
      return result.threads;
    });
    await logSuggestion(deps, slug, { id, find: s.find, replace: s.replace, mechanical: s.mechanical });
    return next;
  };

/** From Calvin, after the editor has applied an accepted edit to the text. Logs how the proposal turned out. */
export const settleSuggestion =
  ({ library, threads, clock, voice }: Deps & { voice: VoiceLog }) =>
  async (slug: string, id: string, status: 'accepted' | 'rejected', replace?: string): Promise<Thread[]> => {
    await postText(library, slug);
    const next = await threads.update(slug, (current) => settle(current, id, status, replace));
    if (!next) throw new NotFound(`No suggestion "${id}" on "${slug}".`);
    await logSettle({ voice, clock }, slug, { id, status, replace });
    return next;
  };
