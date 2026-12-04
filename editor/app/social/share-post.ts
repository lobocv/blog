// What the share use cases have in common: the subject being shared (a published blog post or a
// standalone post), and applying a change to one network's post so share.json and the
// ready-to-paste files move together.
import { readFrontMatter } from '../../domain/front-matter.ts';
import { isDraft, isSlug, title } from '../../domain/post.ts';
import { postFigures } from '../../domain/social/figures.ts';
import { networkById, networks } from '../../domain/social/networks/registry.ts';
import type { Network } from '../../domain/social/network.ts';
import { resolvePost, type ShareContext } from '../../domain/social/resolve.ts';
import { emptyPost, SCHEMA_VERSION, type ShareState, type SocialPost, withNetworks } from '../../domain/social/social-post.ts';
import { standaloneSubject } from '../../domain/social/standalone.ts';
import type { ShareSubject } from '../../domain/social/subject.ts';
import { postUrl, previewImageUrl } from '../../domain/social/links.ts';
import { NotFound, Refused } from '../errors.ts';
import type { PostLibrary, ShareStore, ShareSubjects, ShareUpdate, SocialStore } from '../ports.ts';

/** Published blog posts, by slug. Drafts are refused: they can't be shared until they're live. */
export const blogSubjects = (library: PostLibrary): ShareSubjects => ({
  async keys() {
    return (await library.list()).filter((file) => !isDraft(file.text)).map((file) => file.slug);
  },
  async get(slug) {
    const file = isSlug(slug) ? await library.read(slug) : undefined;
    if (!file) throw new NotFound(`No post named "${slug}".`);
    if (isDraft(file.text)) throw new Refused(`"${slug}" is a draft. Publish it before sharing.`);
    const fm = readFrontMatter(file.text);
    return {
      key: slug,
      title: title(file.text) ?? slug,
      summary: fm?.summary ?? '',
      categories: fm?.categories ?? [],
      postUrl: postUrl(slug),
      image: previewImageUrl(slug),
      figures: postFigures(file.text, library.pathOf(slug)),
      source: { kind: 'post', postPath: library.pathOf(slug), briefPath: `writing/articles/${slug}/brief.md` },
    };
  },
});

/** Standalone posts, by id. */
export const standaloneSubjects = (social: SocialStore): ShareSubjects => ({
  async keys() {
    return (await social.standalones()).map((s) => s.id);
  },
  async get(id) {
    const s = isSlug(id) ? await social.standalone(id) : undefined;
    if (!s) throw new NotFound(`No standalone post "${id}".`);
    return standaloneSubject(s);
  },
});

/** The state with a post for every enabled network. */
export const fill = (state: ShareState | undefined): ShareState =>
  withNetworks(state ?? { schemaVersion: SCHEMA_VERSION, networks: {} }, networks.map((n) => n.id));

/**
 * The ready-to-paste text for each enabled network that has some, plus `changed` (so clearing a
 * post empties its file). A network nobody has written for gets no file.
 */
export function texts(state: ShareState, ctx: ShareContext, changed?: string): Record<string, string> {
  const written = networks.filter((n) => n.id === changed || state.networks[n.id]?.text.trim());
  return Object.fromEntries(written.map((n) => [n.id, resolvePost(n, state.networks[n.id] ?? emptyPost(), ctx).assembled.text]));
}

export type Deps = { subjects: ShareSubjects; share: ShareStore };

/** Changes one network's post, writing share.json and every network's text together. */
export async function changePost(
  deps: Deps,
  key: string,
  networkId: string,
  change: (post: SocialPost, network: Network, subject: ShareSubject) => SocialPost,
): Promise<ShareState> {
  const subject = await deps.subjects.get(key);
  const network = networkById(networkId);
  if (!network) throw new NotFound(`No network named "${networkId}".`);
  return deps.share.update(key, (current): ShareUpdate => {
    const state = fill(current);
    state.networks[network.id] = change(state.networks[network.id], network, subject);
    return { state, texts: texts(state, subject, network.id) };
  });
}

/** Refuses changes to a post while Buffer holds the text it will send. */
export function refuseIfScheduled(post: SocialPost, network: Network): void {
  if (post.status === 'scheduled') throw new Refused(`The ${network.label} post is scheduled. Unschedule it to change it.`);
}

/** Refuses changes that rewrite a subject's text on every network while any one is scheduled. */
export function refuseIfAnyScheduled(state: ShareState): void {
  const scheduled = networks.find((network) => state.networks[network.id]?.status === 'scheduled');
  if (scheduled) throw new Refused(`The ${scheduled.label} post is scheduled. Unschedule it to change the link.`);
}

/** Changes one network's post only when the scheduler does not hold it. */
export const editPost: typeof changePost = (deps, key, networkId, change) =>
  changePost(deps, key, networkId, (post, network, subject) => {
    refuseIfScheduled(post, network);
    return change(post, network, subject);
  });
