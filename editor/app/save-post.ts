import { isSlug } from '../domain/post.ts';
import { publishedWithProblems } from '../domain/front-matter.ts';
import { NotFound, Refused } from './errors.ts';
import { reanchor } from '../domain/thread.ts';
import type { PostLibrary, ThreadStore } from './ports.ts';

/**
 * Saves Calvin's typing, and moves thread anchors along with the text so the stored line hints
 * stay close. Claude never calls this: its edits arrive as suggestions.
 * Refused with `PostChanged` when the file no longer holds `base`, the text the editor last knew it to hold.
 */
export const savePost = (library: PostLibrary, threads: ThreadStore) => async (slug: string, text: string, base: string): Promise<void> => {
  // Only existing posts, so a save after a delete can't bring the post back.
  const stored = isSlug(slug) ? await library.read(slug) : undefined;
  if (!stored) throw new NotFound(`No post named "${slug}".`);
  // Already-broken articles remain editable, but a save can't newly break a published one.
  if (publishedWithProblems(text) && !publishedWithProblems(stored.text)) {
    throw new Refused(`A published article needs a title, a date and a summary, so "${slug}" wasn't saved.`);
  }
  // Only on top of the text the editor last knew; the library refuses it otherwise.
  await library.write(slug, text, base);
  const current = await threads.load(slug);
  if (current.length) await threads.save(slug, reanchor(current, text));
};
