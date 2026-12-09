// Claude on the share page: its own thread and session per post, separate from the post's
// writing threads, so share talk doesn't fill up the writing conversation. Wired once for blog
// posts and once for standalone posts, each with its own subjects, store and threads.
import { checkPost } from '../../domain/social/checks.ts';
import { type Anchor, lineOf, locate } from '../../domain/anchor.ts';
import { networkById, networks } from '../../domain/social/networks/registry.ts';
import { reviewPageId } from '../../domain/social/review.ts';
import { mediaFor, resolvePost } from '../../domain/social/resolve.ts';
import { sharePrompt } from '../../domain/social/share-prompt.ts';
import { markNoted, type ShareState, unnotedRewrite, type Version } from '../../domain/social/social-post.ts';
import { comment, PAGE, type Thread } from '../../domain/thread.ts';
import { createConversation } from '../conversation.ts';
import { NotFound, Refused } from '../errors.ts';
import type { Agent, AgentTurn, Clock, ShareStore, ShareSubjects, ThreadStore } from '../ports.ts';
import { fill, refuseIfScheduled, texts } from './share-post.ts';
import type { SurfaceDeps, VoicePrompt } from '../voice.ts';

type Deps = SurfaceDeps & {
  subjects: ShareSubjects;
  share: ShareStore;
  /** The share threads (eg writing/articles/<slug>/local/share-threads.json), one file per subject. */
  threads: ThreadStore;
  clock: Clock;
  agent: Agent;
  toolsUrl?: (slug: string) => string;
  turn?: Pick<AgentTurn, 'system' | 'allow'>;
  /** Calvin's voice: his recent corrections and what he posted. */
  voicePrompt?: VoicePrompt;
};

export function createShareConversation(deps: Deps) {
  const { subjects, share, threads, clock } = deps;
  // Each network's text when Claude's latest turn started, so its versions only replace the text
  // on screen when Calvin hasn't typed since.
  const starts = new Map<string, Record<string, string>>();
  const stateListeners = new Map<string, Set<(state: ShareState) => void>>();

  async function prompt(slug: string, thread: Thread, session: string | undefined) {
    const post = await subjects.get(slug);
    // Claude's versions Calvin has since rewritten: shown once each, so Claude asks about each once.
    const rewrites: Record<string, Version> = {};
    let state = fill(await share.load(slug));
    if (networks.some((n) => unnotedRewrite(state.networks[n.id]))) {
      state = await share.update(slug, (current) => {
        const next = fill(current);
        for (const n of networks) {
          const found = unnotedRewrite(next.networks[n.id]);
          if (!found) continue;
          rewrites[n.id] = found.version;
          next.networks[n.id] = markNoted(next.networks[n.id], found.index);
        }
        return { state: next, texts: texts(next, post) };
      });
    }
    starts.set(slug, Object.fromEntries(networks.map((n) => [n.id, state.networks[n.id].text])));
    const scopeNetwork = thread.network ? networkById(thread.network) : undefined;
    return sharePrompt({
      scope: scopeNetwork && { thread: thread.id, network: scopeNetwork, quote: thread.anchor?.quote },
      first: !session,
      title: post.title,
      source: post.source,
      figures: post.figures,
      networks: networks.map((network) => {
        const resolved = resolvePost(network, state.networks[network.id], post);
        return {
          network,
          resolved,
          failures: checkPost(network, resolved.parts, undefined, resolved.image),
          media: mediaFor(network, post),
          rewrite: rewrites[network.id],
        };
      }),
      messages: thread.messages.map((m) => ({ author: m.author, text: m.text })),
      voice: await deps.voicePrompt?.(`${deps.surface ?? 'share'}/${slug}`, { first: !session, examples: true }),
    });
  }

  const conversation = createConversation({ threads, clock, agent: deps.agent, toolsUrl: deps.toolsUrl, turn: deps.turn, prompt });

  return {
    ask: conversation.ask,
    stop: conversation.stop,
    turnOf: conversation.turnOf,
    subscribe: conversation.subscribe,
    changed: conversation.changed,

    /** The share thread's messages, oldest first. */
    async list(slug: string): Promise<Thread[]> {
      await subjects.get(slug);
      return threads.load(slug);
    },

    /**
     * Calvin's message, passed on to Claude. Resolves once it's saved; `replied` once Claude's turn ends.
     * With `review`, it's about one network's draft (and the selected words, when given): it goes in
     * that network's own thread, and Claude proposes edits to that draft.
     */
    async send(slug: string, text: string, review?: { network: string; anchor?: Anchor }): Promise<{ threads: Thread[]; replied: Promise<void> }> {
      await subjects.get(slug);
      const at = clock.now().toISOString();
      if (!review) {
        const next = await threads.update(slug, (current) => comment(current, { id: PAGE, text, at }));
        return { threads: next, replied: conversation.ask(slug, PAGE) };
      }
      const network = networkById(review.network);
      if (!network) throw new NotFound(`No network named "${review.network}".`);
      const saved = fill(await share.load(slug)).networks[network.id];
      refuseIfScheduled(saved, network);
      if (review.anchor) {
        const found = locate(saved.text, review.anchor);
        if (!found || lineOf(saved.text, found.from) !== review.anchor.line) throw new Refused('Selected text changed. Select it again.');
      }
      const id = review.anchor ? clock.id() : reviewPageId(network.id);
      const next = await threads.update(slug, (current) =>
        comment(current, { id, anchor: review.anchor, text, at, network: network.id, pageId: reviewPageId(network.id) }),
      );
      return { threads: next, replied: conversation.ask(slug, id) };
    },

    /** Each network's text when Claude's latest turn on the post started. */
    turnStart: (slug: string) => starts.get(slug),

    /** Tells the open share page that Claude changed the share state (eg wrote a version). */
    publishState(slug: string, state: ShareState) {
      for (const l of stateListeners.get(slug) ?? []) l(state);
    },

    subscribeState(slug: string, listener: (state: ShareState) => void): () => void {
      const set = stateListeners.get(slug) ?? new Set();
      stateListeners.set(slug, set.add(listener));
      return () => void set.delete(listener);
    },
  };
}

export type ShareConversation = ReturnType<typeof createShareConversation>;
