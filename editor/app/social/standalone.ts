// Standalone posts: social posts made from one of Calvin's thoughts rather than a blog post. Each
// opens on the share page (wired a second time for them), where Claude drafts one per network.
import { networks } from '../../domain/social/networks/registry.ts';
import { dayOf } from '../../domain/post.ts';
import { type Standalone, standaloneId, standaloneSubject, standaloneTitle } from '../../domain/social/standalone.ts';
import { removeThought, type Thought } from '../../domain/social/thoughts.ts';
import { comment, PAGE } from '../../domain/thread.ts';
import { NotFound, Refused } from '../errors.ts';
import type { Clock, LiveChecker, ShareStore, SocialStore, ThoughtsFile, ThreadStore } from '../ports.ts';
import { fill, refuseIfAnyScheduled, texts } from './share-post.ts';

/** What Calvin asks for when a thought becomes a post, so Claude drafts straight away. */
export const FIRST_ASK = 'Draft a post for each network from this thought.';

type StartDeps = { thoughts: ThoughtsFile; social: SocialStore; /** The standalone posts' share threads. */ threads: ThreadStore; clock: Clock };

/**
 * Makes a standalone post from a thought, takes the thought off the list and asks Claude in the
 * post's thread to draft it. Returns the post's id and the thread for Claude to reply in.
 */
export const startStandalone =
  (deps: StartDeps) =>
  async (thought: Thought): Promise<{ id: string; threadId: string }> => {
    const before = await deps.thoughts.read();
    const after = removeThought(before, thought);
    if (after === before) throw new Refused('That thought is no longer in writing/thoughts.md.');
    const now = deps.clock.now();
    const taken = (await deps.social.standalones()).map((s) => s.id);
    const post: Standalone = { id: standaloneId(dayOf(now), thought.text, taken), source: { kind: 'thought', thought }, created: now.toISOString() };
    // The post first: if taking the thought off fails, the thought is in both places rather than neither.
    await deps.social.saveStandalone(post);
    await deps.thoughts.update((current) => removeThought(current, thought));
    await deps.threads.update(post.id, (current) => comment(current, { id: PAGE, text: FIRST_ASK, at: now.toISOString() }));
    return { id: post.id, threadId: PAGE };
  };

/**
 * Sets the page a standalone post links to, with the card its OG tags give now, or clears it
 * (`url` unset) so the post is text only again. The ready-to-paste texts are written again, since
 * the link goes in them.
 */
export const setStandaloneLink =
  (deps: { social: SocialStore; share: ShareStore; checker: LiveChecker }) =>
  async (id: string, url: string | undefined): Promise<void> => {
    const current = await deps.social.standalone(id);
    if (!current) throw new NotFound(`No standalone post "${id}".`);
    refuseIfAnyScheduled(fill(await deps.share.load(id)));
    const post: Standalone = { ...current };
    delete post.link;
    const next: Standalone = url ? { ...post, link: { url, ...(await deps.checker.card(url)) } } : post;
    await deps.social.saveStandalone(next);
    const subject = standaloneSubject(next);
    await deps.share.update(id, (state) => {
      const filled = fill(state);
      return { state: filled, texts: texts(filled, subject) };
    });
  };

export type StandaloneSummary = {
  id: string;
  title: string;
  series?: string;
  /** How many networks have text, and how many of those are posted. */
  written: number;
  posted: number;
};

/** The standalone posts, newest first, with how far along each is. */
export const listStandalones =
  (deps: { social: SocialStore; share: ShareStore }) =>
  async (): Promise<StandaloneSummary[]> =>
    Promise.all(
      (await deps.social.standalones()).map(async (s) => {
        const state = await deps.share.load(s.id).catch(() => undefined);
        const posts = networks.map((n) => state?.networks[n.id]).filter((p) => p?.text.trim());
        const { thought } = s.source;
        return {
          id: s.id,
          title: standaloneTitle(thought.text),
          ...(thought.series && { series: thought.series }),
          written: posts.length,
          posted: posts.filter((p) => p?.status === 'posted').length,
        };
      }),
    );
