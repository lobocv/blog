// Reviewing one network's draft on the share page: Claude proposes an exact edit in a private
// thread, and Calvin accepts, tweaks or rejects it. The share files hold only the draft text; the
// thread holds the proposal and Calvin's decision. An accepted edit is saved first, then the
// decision is recorded, so a retry after a failed thread write finds the saved text and finishes.
import { lineOf } from '../../domain/anchor.ts';
import { networkById } from '../../domain/social/networks/registry.ts';
import { uniqueTarget } from '../../domain/social/review.ts';
import { edit, type ShareState } from '../../domain/social/social-post.ts';
import { appendSuggestion, settle, type Suggestion } from '../../domain/suggestion.ts';
import { reply, resolve, type Thread } from '../../domain/thread.ts';
import { NotFound, PostChanged, Refused } from '../errors.ts';
import type { Clock, ShareStore, ShareSubjects, ThreadStore } from '../ports.ts';
import { type FeedbackDeps, logSettle, logSuggestion, type SurfaceDeps } from '../voice.ts';
import { editPost, fill, refuseIfScheduled } from './share-post.ts';

type Deps = SurfaceDeps & { subjects: ShareSubjects; share: ShareStore; threads: ThreadStore; clock: Clock };

const surfaceOf = (deps: SurfaceDeps) => deps.surface ?? 'share';

function networkOf(id: string) {
  const network = networkById(id);
  if (!network) throw new NotFound(`No network named "${id}".`);
  return network;
}

/** The saved state, refusing when the network's post is scheduled. */
async function editableState(deps: Deps, slug: string, networkId: string): Promise<ShareState> {
  await deps.subjects.get(slug);
  const network = networkOf(networkId);
  const state = fill(await deps.share.load(slug));
  refuseIfScheduled(state.networks[network.id], network);
  return state;
}

const LONGER_QUOTE = 'Copy a longer exact quote from the current draft.';

/**
 * From Claude, during a scoped turn: an exact replacement for words in the turn's network. Refused
 * (with a message Claude can act on) when it doesn't fit the draft as the turn saw it and as it is now.
 */
export const suggestSocialEdit =
  (deps: Deps & FeedbackDeps & { turnStart: (slug: string) => Record<string, string> | undefined }) =>
  async (slug: string, s: { threadId: string; find: string; replace: string; reason: string }): Promise<Thread[]> => {
    const turn = deps.turnOf(slug);
    if (!turn) throw new Refused('There is no turn running to suggest this from.');
    if (s.threadId !== turn.thread) throw new Refused(`Suggest in the thread you are answering ("${turn.thread}").`);
    const thread = (await deps.threads.load(slug)).find((t) => t.id === turn.thread);
    const networkId = thread?.network;
    if (!networkId) throw new Refused('This turn is not about one network, so there is no draft to edit. Ask Calvin which network he means.');
    if (!s.find.trim()) throw new Refused(LONGER_QUOTE);
    if (s.find === s.replace) throw new Refused('`replace` is the same as `find`.');
    if (!s.reason.trim()) throw new Refused('Say in `reason` why the change helps.');

    const seen = deps.turnStart(slug)?.[networkId];
    if (seen !== undefined && !uniqueTarget(seen, s.find)) throw new Refused(LONGER_QUOTE);
    const state = await editableState(deps, slug, networkId);
    const text = state.networks[networkId].text;
    const at = uniqueTarget(text, s.find);
    if (!at) throw new Refused(LONGER_QUOTE);

    const suggestion: Suggestion = { id: deps.clock.id(), find: s.find, replace: s.replace, line: lineOf(text, at.from), status: 'open' };
    const sameCard = thread?.anchor?.quote === s.find && thread.anchor.line === suggestion.line;
    const next = await deps.threads.update(slug, (current) =>
      appendSuggestion(current, sameCard ? turn.thread : undefined, suggestion, s.reason, deps.clock.now().toISOString(), networkId),
    );
    await logSuggestion(deps, slug, { id: suggestion.id, find: s.find, replace: s.replace, network: networkId }, surfaceOf(deps));
    return next;
  };

/** A thread on selected text in `network`, owned by it. Refuses a thread of another network, or a page thread. */
const ownThread = (current: Thread[], network: string, id: string) => current.find((t) => t.id === id && t.network === network && t.anchor);

/** Calvin's reply in an anchored thread of one network. `ask` queues Claude's answer. */
export const replyToShareThread =
  (deps: Deps & { ask: (slug: string, threadId: string) => Promise<void> }) =>
  async (slug: string, network: string, threadId: string, text: string): Promise<{ threads: Thread[]; replied: Promise<void> }> => {
    await editableState(deps, slug, network);
    const threads = await deps.threads.update(slug, (current) => {
      if (!ownThread(current, network, threadId)) throw new NotFound(`No thread "${threadId}" on ${network}.`);
      return reply(current, threadId, { author: 'calvin', text, at: deps.clock.now().toISOString() })!;
    });
    return { threads, replied: deps.ask(slug, threadId) };
  };

export const resolveShareThread =
  (deps: Deps) =>
  async (slug: string, network: string, threadId: string): Promise<Thread[]> => {
    await editableState(deps, slug, network);
    return deps.threads.update(slug, (current) => {
      if (!ownThread(current, network, threadId)) throw new NotFound(`No thread "${threadId}" on ${network}.`);
      return resolve(current, threadId)!;
    });
  };

export type Decision = { status: 'accepted'; base: string; replace?: string } | { status: 'rejected' };

const DECIDED = 'This suggestion already has a decision.';

/**
 * Calvin's decision on a suggestion. An acceptance saves the replacement into the draft (only when
 * the draft is still the text he reviewed, `base`), then records the decision in the private thread.
 */
export const decideShareSuggestion =
  (deps: Deps & Pick<FeedbackDeps, 'voice'>) =>
  async (slug: string, networkId: string, id: string, decision: Decision): Promise<{ state: ShareState; threads: Thread[] }> => {
    await deps.subjects.get(slug);
    networkOf(networkId);
    let state: ShareState | undefined;
    let draftSaved = false;
    let settled: { replace: string } | undefined;

    const find = (current: Thread[]) => {
      const thread = current.find((t) => t.network === networkId && t.messages.some((m) => m.suggestion?.id === id));
      const suggestion = thread?.messages.find((m) => m.suggestion?.id === id)?.suggestion;
      if (!suggestion) throw new NotFound(`No suggestion "${id}" on ${networkId}.`);
      return suggestion;
    };

    const skipped: { threads?: Thread[] } = {};
    let threads: Thread[];
    try {
      threads =
        (await deps.threads.update(slug, async (current) => {
          const suggestion = find(current);
          const replacement = decision.status === 'accepted' ? (decision.replace ?? suggestion.replace) : undefined;
          if (suggestion.status !== 'open') {
            const same = suggestion.status === decision.status && (decision.status === 'rejected' || replacement === suggestion.replace);
            if (!same) throw new Refused(DECIDED);
            // Already recorded: report the current state and skip the write.
            state = fill(await deps.share.load(slug));
            settled = { replace: suggestion.replace };
            skipped.threads = current;
            return undefined;
          }
          if (decision.status === 'rejected') {
            state = await editableState(deps, slug, networkId);
            return settle(current, id, 'rejected')!;
          }
          if (replacement === suggestion.find) throw new Refused('Enter different wording or reject this suggestion.');
          const at = uniqueTarget(decision.base, suggestion.find);
          if (!at) throw new Refused('This edit no longer fits. Ask Claude for an updated suggestion.');
          const computed = decision.base.slice(0, at.from) + replacement! + decision.base.slice(at.to);
          state = await editPost(deps, slug, networkId, (post) => {
            if (post.text === decision.base) return edit(post, { text: computed });
            if (post.text === computed) return post;
            throw new PostChanged(post.text);
          });
          draftSaved = true;
          settled = { replace: replacement! };
          return settle(current, id, 'accepted', replacement)!;
        })) ?? skipped.threads!;
    } catch (err) {
      if (draftSaved) throw new Refused('The draft was saved. Retry to finish recording the decision.', { cause: err });
      throw err;
    }

    try {
      await logSettle(deps, slug, { id, status: decision.status, replace: settled?.replace }, surfaceOf(deps));
    } catch (err) {
      throw new Refused('The decision was saved, but the feedback log was not. Retry to record it.', { cause: err });
    }
    return { state: state!, threads };
  };
