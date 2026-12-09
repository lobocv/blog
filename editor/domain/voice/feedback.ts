// Feedback on Calvin's voice, from his conversations with Claude in the editor. Two kinds:
// - a proposal: what Calvin asked for, what Claude wrote in answer (a social post version or a
//   suggested edit), and how it turned out
// - a remark: something Calvin said about how he wants to sound, in his exact words
// Each links back to the thread, message and Claude session it came from.

/** Where the conversation happened: a blog post's share page, a standalone post's share page, or a blog post's threads. */
export type Surface = 'share' | 'social' | 'post';

/** The surfaces where Claude writes social posts. */
export type SocialSurface = Exclude<Surface, 'post'>;

/** The conversation a piece of feedback came from, so it can be read again. */
export type Link = {
  surface: Surface;
  /** The blog post's slug, or the standalone post's id. */
  post: string;
  /** The thread's id (the share page's thread is the page thread). */
  thread: string;
  /** Which of the thread's messages (from 0): Calvin's message Claude was answering, or the one a remark quotes. */
  message: number;
  /** Claude's session, whose transcript is in ~/.claude/projects/. */
  session?: string;
};

/**
 * - `open`: Calvin hasn't settled it yet
 * - `accepted`: as Claude wrote it (copied unchanged, or a suggestion accepted as is)
 * - `edited`: accepted after Calvin changed it; `final` is his text
 * - `rejected`: a suggestion he rejected
 * - `replaced`: Claude wrote a newer version for the same network before Calvin copied this one
 */
export type Outcome = 'open' | 'accepted' | 'edited' | 'rejected' | 'replaced';

type Base = {
  /** Which proposal or remark. A later line with the same key replaces an earlier one (see `latest`). */
  key: string;
  /** When this line was written. */
  at: string;
  link: Link;
};

export type Proposal = Base & {
  type: 'proposal';
  /** Calvin's message Claude was answering. */
  asked: string;
  /** The network, for social posts. */
  network?: string;
  /** What Claude was changing: the text on screen when its turn started, or the post's words a suggestion replaces. */
  before?: string;
  proposed: string;
  outcome: Outcome;
  final?: string;
};

export type Remark = Base & {
  type: 'remark';
  /** Calvin's words, exactly as he wrote them. */
  quote: string;
  /** What they say about his voice, in a line, as Claude understood it. */
  about: string;
};

export type Feedback = Proposal | Remark;

/** Each key's last line, ordered by when it was last written. */
export function latest(entries: Feedback[]): Feedback[] {
  const byKey = new Map<string, Feedback>();
  for (const e of entries) {
    byKey.delete(e.key);
    byKey.set(e.key, e);
  }
  return [...byKey.values()];
}

const proposals = (entries: Feedback[]) => latest(entries).filter((e): e is Proposal => e.type === 'proposal');
const same = (a: string, b: string) => a.trim() === b.trim();

/**
 * Claude wrote a social post version (`versionAt` is the version's time). Returns it as a new
 * proposal, plus the open proposals for the same post and network it replaces.
 */
export function socialProposal(
  entries: Feedback[],
  p: { link: Link; asked: string; network: string; before: string; proposed: string; versionAt: string; at: string },
): Proposal[] {
  const proposal: Proposal = {
    type: 'proposal',
    key: `share/${p.link.post}/${p.network}/${p.versionAt}`,
    at: p.at,
    link: p.link,
    asked: p.asked,
    network: p.network,
    ...(p.before.trim() && { before: p.before.trim() }),
    proposed: p.proposed.trim(),
    outcome: 'open',
  };
  const older = proposals(entries).filter((e) => e.link.surface === p.link.surface && e.link.post === p.link.post && e.network === p.network && e.outcome === 'open');
  return [...older.map((e): Proposal => ({ ...e, at: p.at, outcome: 'replaced' })), proposal];
}

/**
 * Calvin copied a network's text: the outcome of Claude's latest proposal for it. Copying again
 * after more edits updates it, so the log keeps his final text. Undefined when there's no
 * proposal to settle or nothing changed.
 */
export function onCopy(entries: Feedback[], c: { surface?: SocialSurface; post: string; network: string; copied: string; at: string }): Proposal | undefined {
  if (!c.copied.trim()) return undefined;
  const surface = c.surface ?? 'share';
  const p = proposals(entries).findLast((e) => e.link.surface === surface && e.link.post === c.post && e.network === c.network && e.outcome !== 'replaced');
  if (!p || p.outcome === 'rejected') return undefined;
  const next: Proposal = same(p.proposed, c.copied)
    ? { ...p, at: c.at, outcome: 'accepted', final: undefined }
    : { ...p, at: c.at, outcome: 'edited', final: c.copied.trim() };
  if (next.final === undefined) delete next.final;
  return next.outcome === p.outcome && next.final === p.final ? undefined : next;
}

/** The key of a suggestion's proposal. A blog post's keeps its original shape; a share page's names its surface. */
const suggestionKey = (surface: Surface, post: string, id: string) => (surface === 'post' ? `post/${post}/${id}` : `${surface}/${post}/suggestion/${id}`);

/** Claude suggested an edit to a blog post or a network's draft: `find` becomes `replace`. */
export function suggestionProposal(p: { link: Link; asked: string; id: string; find: string; replace: string; at: string; network?: string }): Proposal {
  return {
    type: 'proposal',
    key: suggestionKey(p.link.surface, p.link.post, p.id),
    at: p.at,
    link: p.link,
    asked: p.asked,
    ...(p.network === undefined ? {} : { network: p.network }),
    before: p.find,
    proposed: p.replace,
    outcome: 'open',
  };
}

/**
 * Calvin settled suggestion `id` on `surface` (a blog post's when unset): its outcome. Undefined when
 * it wasn't logged as a proposal (eg a mechanical fix), or when the latest line already records this outcome.
 */
export function onSettle(
  entries: Feedback[],
  s: { surface?: Surface; post: string; id: string; status: 'accepted' | 'rejected'; replace?: string; at: string },
): Proposal | undefined {
  const key = suggestionKey(s.surface ?? 'post', s.post, s.id);
  const p = proposals(entries).find((e) => e.key === key);
  if (!p) return undefined;
  const next: Proposal =
    s.status === 'rejected'
      ? { ...p, at: s.at, outcome: 'rejected' }
      : s.replace === undefined || s.replace === p.proposed
        ? { ...p, at: s.at, outcome: 'accepted' }
        : { ...p, at: s.at, outcome: 'edited', final: s.replace };
  // The same outcome again (eg a retry after a failed write) adds nothing.
  return next.outcome === p.outcome && next.final === p.final ? undefined : next;
}

const normal = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();

/** The index of Calvin's latest message that has `quote` in it (ignoring case and spacing), or -1. */
export function quoted(messages: { author: string; text: string }[], quote: string): number {
  const q = normal(quote);
  if (!q) return -1;
  return messages.findLastIndex((m) => m.author === 'calvin' && normal(m.text).includes(q));
}

export function remark(r: { id: string; link: Link; quote: string; about: string; at: string }): Remark {
  return { type: 'remark', key: `remark/${r.id}`, at: r.at, link: r.link, quote: r.quote.trim(), about: r.about.trim() };
}
