// Claude may write a post's first text (eg the outline Calvin approved) while the post has none, and
// may replace an outline with a first draft, since an outline holds no prose of Calvin's. From then on
// it only suggests edits. See the Trellis decision record 2026-11-28-claude-writes-a-posts-first-draft.md.
import { isOutlineOnly, withFirstDraft } from '../domain/document.ts';
import { isSlug } from '../domain/post.ts';
import { NotFound, Refused } from './errors.ts';
import type { PostLibrary } from './ports.ts';

/** From Claude. Returns the post's new text, or is refused once the post has prose of its own. */
export const writeFirstDraft =
  (library: PostLibrary) =>
  async (slug: string, draft: string): Promise<string> => {
    const post = isSlug(slug) ? await library.read(slug) : undefined;
    if (!post) throw new NotFound(`No post named "${slug}".`);
    if (!isOutlineOnly(post.text)) throw new Refused('The post already has prose. Propose changes with suggest_edit instead.');
    if (!draft.trim()) throw new Refused('`text` is empty.');
    const text = withFirstDraft(post.text, draft);
    await library.write(slug, text);
    return text;
  };
