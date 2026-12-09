// Calvin's voice, for Claude: logging feedback from his conversations with Claude in the editor
// (proposals and how they turned out, and his remarks), and the voice part of each turn's prompt.
import { isDraft } from '../domain/post.ts';
import { type Example, voiceSection } from '../domain/voice/context.ts';
import {
  type Feedback,
  latest,
  type Link,
  onCopy,
  onSettle,
  quoted,
  type Remark,
  remark,
  type SocialSurface,
  type Surface,
  socialProposal,
  suggestionProposal,
} from '../domain/voice/feedback.ts';
import type { Turn } from './conversation.ts';
import { Refused } from './errors.ts';
import type { Clock, PostLibrary, ShareStore, ThreadStore, VoiceLog } from './ports.ts';

/** What logging a proposal needs: the log, the time, and the turn Claude is running on a post. */
export type FeedbackDeps = { voice: VoiceLog; clock: Clock; turnOf: (slug: string) => Turn | undefined };

/** Which share page a social post's feedback came from. A blog post's when unset. */
export type SurfaceDeps = { surface?: SocialSurface };

const linkTo = (surface: Surface, post: string, turn: Turn, message = turn.message): Link => ({ surface, post, thread: turn.thread, message, session: turn.session });

/**
 * Claude wrote a social post version during a turn: log it as an open proposal, replacing its
 * earlier open ones for the network. Nothing without a turn, since there'd be nothing to link it to.
 */
export async function logSocialProposal(deps: FeedbackDeps & SurfaceDeps, slug: string, p: { network: string; before: string; proposed: string; versionAt: string }) {
  const turn = deps.turnOf(slug);
  if (!turn) return;
  const at = deps.clock.now().toISOString();
  await deps.voice.add(socialProposal(await deps.voice.list(), { ...p, link: linkTo(deps.surface ?? 'share', slug, turn), asked: turn.asked, at }));
}

/** Calvin copied a network's text: the outcome of Claude's latest proposal for it. */
export async function logCopy(deps: Pick<FeedbackDeps, 'voice' | 'clock'> & SurfaceDeps, slug: string, network: string, copied: string) {
  const settled = onCopy(await deps.voice.list(), { surface: deps.surface, post: slug, network, copied, at: deps.clock.now().toISOString() });
  if (settled) await deps.voice.add([settled]);
}

/** Claude suggested an edit during a turn. Mechanical fixes (typos, spacing) say nothing about voice, so aren't logged. */
export async function logSuggestion(
  deps: FeedbackDeps,
  slug: string,
  s: { id: string; find: string; replace: string; mechanical?: boolean; network?: string },
  surface: Surface = 'post',
) {
  const turn = deps.turnOf(slug);
  if (!turn || s.mechanical) return;
  const { mechanical: _, ...proposal } = s;
  void _;
  await deps.voice.add([suggestionProposal({ ...proposal, link: linkTo(surface, slug, turn), asked: turn.asked, at: deps.clock.now().toISOString() })]);
}

/** Calvin settled a suggestion: its outcome. */
export async function logSettle(
  deps: Pick<FeedbackDeps, 'voice' | 'clock'>,
  slug: string,
  s: { id: string; status: 'accepted' | 'rejected'; replace?: string },
  surface: Surface = 'post',
) {
  const settled = onSettle(await deps.voice.list(), { ...s, surface, post: slug, at: deps.clock.now().toISOString() });
  if (settled) await deps.voice.add([settled]);
}

/**
 * Claude's note_voice_feedback tool: something Calvin said about how he wants to sound. Refused
 * unless `quote` is his own words in the thread of the running turn, so the log only ever holds
 * what he actually said.
 */
export const noteVoiceRemark =
  (deps: FeedbackDeps & { threads: ThreadStore; surface: Surface }) =>
  async (slug: string, r: { quote: string; about: string }): Promise<Remark> => {
    const turn = deps.turnOf(slug);
    if (!turn) throw new Refused('There is no turn running to note this from.');
    if (!r.about.trim()) throw new Refused('Say in `about` what it tells you about his voice.');
    const thread = (await deps.threads.load(slug)).find((t) => t.id === turn.thread);
    const message = quoted(thread?.messages ?? [], r.quote);
    if (message < 0) throw new Refused("`quote` isn't in any of Calvin's messages in this thread. Copy his exact words.");
    const noted = remark({ id: deps.clock.id(), link: linkTo(deps.surface, slug, turn, message), quote: r.quote, about: r.about, at: deps.clock.now().toISOString() });
    await deps.voice.add([noted]);
    return noted;
  };

/** What Calvin posted on each network, newest first, from every published post's share state. */
async function postedExamples(library: PostLibrary, share: ShareStore): Promise<Example[]> {
  const out: Example[] = [];
  for (const file of await library.list()) {
    if (isDraft(file.text)) continue;
    // A share.json that can't be read is the share page's problem, not a reason to stop drafting.
    const state = await share.load(file.slug).catch(() => undefined);
    for (const [network, post] of Object.entries(state?.networks ?? {})) {
      if (post.posted?.text.trim()) out.push({ network, text: post.posted.text, at: post.posted.at });
    }
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/**
 * The voice part of a turn's prompt. A conversation's first turn (or the first since the editor
 * started) gets the recent feedback and, with `examples`, what Calvin posted; later turns get only
 * what's new since, so a long session keeps learning without repeating itself.
 */
export function createVoicePrompt({ voice, library, share }: { voice: VoiceLog; library: PostLibrary; share?: ShareStore }) {
  // When the newest feedback each conversation has been shown was written, by its key (eg "share/<slug>").
  const seen = new Map<string, string>();

  return async (conversation: string, o: { first: boolean; examples?: boolean }): Promise<string> => {
    const feedback: Feedback[] = latest(await voice.list()).reverse();
    const shown = o.first ? undefined : seen.get(conversation);
    seen.set(conversation, feedback[0]?.at ?? '');
    if (shown !== undefined) return voiceSection({ feedback: feedback.filter((f) => f.at > shown), since: true });
    const examples = o.examples && share ? await postedExamples(library, share) : [];
    return voiceSection({ feedback, examples });
  };
}

export type VoicePrompt = ReturnType<typeof createVoicePrompt>;
