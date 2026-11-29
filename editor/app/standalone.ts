// Standalone posts: social posts made from one of Calvin's thoughts rather than a blog post. Each
// opens on the share page (wired a second time for them), where Claude drafts one per network.
import { networks } from '../domain/social/networks/registry.ts';
import { dayOf } from '../domain/post.ts';
import { type Standalone, standaloneId, standaloneTitle } from '../domain/social/standalone.ts';
import { removeThought, type Thought } from '../domain/social/thoughts.ts';
import { comment, PAGE } from '../domain/thread.ts';
import { Refused } from './errors.ts';
import type { Clock, ShareStore, SocialStore, ThoughtsFile, ThreadStore } from './ports.ts';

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
    await deps.social.addStandalone(post);
    await deps.thoughts.write(after);
    await deps.threads.save(post.id, comment(await deps.threads.load(post.id), { id: PAGE, text: FIRST_ASK, at: now.toISOString() }));
    return { id: post.id, threadId: PAGE };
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
