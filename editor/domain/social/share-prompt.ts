// What Claude is told on the share page, where it writes social posts for a published post or for
// a standalone post made from one of Calvin's thoughts. Unlike blog posts, these are Claude's to
// write; Calvin edits and posts them.
import type { FigureOption } from './figures.ts';
import { figureKey } from './figures.ts';
import { REPLY_STYLE } from '../reply-style.ts';
import type { Failure, MediaKind, Network } from './network.ts';
import type { Resolved } from './resolve.ts';
import type { ShareSource } from './subject.ts';
import type { Version } from './social-post.ts';

// What both kinds of share page tell Claude about saving, the voice and replying.
const COMMON = [
  'These posts are yours to write: save each one with the write_social_post tool, which puts it in the text box',
  "(or, if Calvin is typing, in his Versions menu). Calvin edits it and posts it himself; you never post.",
  'No em-dashes, and none of the phrases in shared/banned-words.json.',
  "Trellis is Calvin's own project and a showcase of his work: you may name it, say what it does and link to its site",
  '(https://trellis.technology), but never sell it. No calls to action, sign-ups, waitlists or "try it", no offer of',
  'access, and nothing that implies others can use it, now or later.',
  "Your reply goes in the share page's thread. Don't repeat the post text, since it shows in the text box.",
  REPLY_STYLE,
  'When a message shows that Calvin rewrote part of your text, ask him once, in a sentence, whether the change is a',
  'voice rule worth adding to docs/voice.md. Only if he says yes, add it there in the file\'s style. Edit no other file.',
  'When Calvin says something about how he wants to sound that should apply beyond this post (eg a word he never',
  'uses, a tone he wants), call note_voice_feedback with his exact words and mention in a few words that you noted it.',
];

/** Appended to Claude's system prompt for every share page turn on a published blog post. */
export const SHARE_SYSTEM_PROMPT = [
  "You are on the share page of Calvin's writing editor, writing social posts that share one of his published blog posts.",
  ...COMMON,
  "Write in Calvin's voice, following docs/voice.md. State only what the post, its brief or Calvin says:",
  'no invented numbers, dates, durations or experiences. If a claim you want to make isn\'t there, leave it out,',
  'or keep it and list it in claims_to_check so Calvin sees it. Never pitch any other product the post mentions.',
  'Hashtags go in the tool\'s hashtags field without the #, within the network\'s range; the editor adds them and',
  'the link to the text, so leave both out of the text. When the post carries an image, pick the figure that best',
  'shows the post\'s argument by its key, and write alt text that says what it shows.',
  'To draft, write from the post. To critique a draft of Calvin\'s, say in a few lines what to change (length',
  'against the limit, phrases that read as AI-written, whether the first line gives a reason to click), then save',
  'the rewrite, keeping his phrasing wherever it already works.',
].join(' ');

/** Appended to Claude's system prompt for every share page turn on a standalone post (one of Calvin's thoughts). */
export const STANDALONE_SYSTEM_PROMPT = [
  "You are on the share page of Calvin's writing editor, turning one of his thoughts into a social post for each",
  'network. There is no blog post behind it. When it links to a page (shown as Link under each network), the editor',
  'adds the link to the text, so leave it out; without one the posts are text only. Add no URL of your own.',
  ...COMMON,
  "Write in Calvin's voice, following docs/voice.md. The thought and what Calvin says in the thread are the only",
  'source: add no arguments, experiences, numbers or examples that aren\'t there. If a claim you want to make isn\'t',
  'there, leave it out, or keep it and list it in claims_to_check so Calvin sees it. Never pitch any other product,',
  'and name no internal package or code from a private repo.',
  'Every network\'s post makes the same point: tailor length, order and tone to the network, not the point.',
  'If the thought is too thin to post as it is, ask Calvin one question about it (eg what he saw that made him',
  'think it) instead of drafting, and draft once he answers.',
  'Hashtags go in the tool\'s hashtags field without the #, within the network\'s range; the editor adds them, so',
  'leave them out of the text.',
  'To critique a draft of Calvin\'s, say in a few lines what to change (length against the limit, phrases that read',
  'as AI-written, whether the first line makes someone stop scrolling), then save the rewrite, keeping his',
  'phrasing wherever it already works.',
].join(' ');

/** A network's rules, as Claude needs them to write for it. `media` is what this post can carry (eg only text without a link). */
export function describeNetwork(n: Network, allowed: MediaKind[] = n.media): string {
  const fold = n.fold.kind === 'lines' ? ` The feed cuts posts after about ${n.fold.lines} lines on a ${n.fold.viewport}.` : '';
  const media = allowed.length > 1 ? ` It can carry: ${allowed.join(', ')}.` : allowed[0] === 'text-only' ? ' This post is text only.' : '';
  return `${n.label} (network "${n.id}"): at most ${n.limit.toLocaleString('en')} characters, ${n.hashtags.min} to ${n.hashtags.max} hashtags.${fold}${media} ${n.guide}`.trim();
}

/**
 * One network's post as it stands. `media` is what it can carry (the network's media, less what the
 * subject can't show, eg only text without a link). `rewrite` is Claude's last version when Calvin has since rewritten it.
 */
export type NetworkNow = { network: Network; resolved: Resolved; failures: Failure[]; media?: MediaKind[]; rewrite?: Version };

export type ShareTurn = {
  /** The first turn of a session, which says what to read. */
  first: boolean;
  title: string;
  source: ShareSource;
  figures: FigureOption[];
  networks: NetworkNow[];
  /** The share thread so far, oldest first. */
  messages: { author: 'calvin' | 'claude'; text: string }[];
  /** What Claude should know about Calvin's voice this turn (domain/voice/context.ts), if anything. */
  voice?: string;
  /** Set when the turn is a review of one network's draft: the thread it answers, and the words Calvin selected. */
  scope?: { thread: string; network: Network; quote?: string };
};

const quoted = (text: string) => (text.trim() ? `"""\n${text.trim()}\n"""` : '(empty)');

function now({ network, resolved, failures, rewrite }: NetworkNow, figures: FigureOption[]): string {
  const lines = [`## ${network.label}`, `Text on screen:\n${quoted(resolved.parts.text)}`];
  lines.push(`Hashtags: ${resolved.parts.hashtags.map((t) => `#${t}`).join(' ') || '(none)'}`);
  if (resolved.link) lines.push(`Link: ${resolved.link.url}`);
  if (resolved.image) {
    const label = figures.find((f) => f.key === figureKey(resolved.image!.figure))?.label ?? figureKey(resolved.image.figure);
    lines.push(`Image: ${label} (${resolved.image.theme}), alt text ${resolved.image.alt ? `"${resolved.image.alt}"` : '(none)'}`);
  } else lines.push(`Media: ${resolved.media}`);
  if (failures.length) lines.push(`Failing checks: ${failures.map((f) => f.message).join('; ')}`);
  if (rewrite) lines.push(`Calvin rewrote your last version. Yours was:\n${quoted(rewrite.text)}`);
  return lines.join('\n');
}

function scoped(s: NonNullable<ShareTurn['scope']>): string {
  return [
    `This turn is about the ${s.network.label} draft (network "${s.network.id}"). Your thread_id is "${s.thread}".`,
    ...(s.quote ? [`Calvin selected these words in it:\n${quoted(s.quote)}`] : []),
    'Use suggest_edit for changes to existing text. Each suggestion replaces one exact quote.',
    'If it repeats, include enough surrounding words to identify it.',
    'Write directly only to fill an empty draft.',
  ].join('\n');
}

/** The message for one share page turn. */
export function sharePrompt(t: ShareTurn): string {
  const parts: string[] = [];
  if (t.first) {
    parts.push(
      t.source.kind === 'post'
        ? `This is the share page for "${t.title}" (${t.source.postPath}). Before writing, read the post, its brief (${t.source.briefPath}, if it exists) and docs/voice.md.`
        : `This is a standalone post, made from this thought of Calvin's:\n${quoted(t.source.text)}\nBefore writing, read docs/voice.md.`,
      `Networks:\n${t.networks.map((n) => `- ${describeNetwork(n.network, n.media)}`).join('\n')}`,
    );
    if (t.figures.length) parts.push(`Figures an image can show (pass the key):\n${t.figures.map((f) => `- ${f.key}: ${f.label}`).join('\n')}`);
  }
  parts.push(`Where things stand:\n\n${t.networks.map((n) => now(n, t.figures)).join('\n\n')}`);
  if (t.scope) parts.push(scoped(t.scope));
  if (t.voice?.trim()) parts.push(t.voice.trim());
  parts.push(t.messages.map((m) => `${m.author === 'claude' ? 'You' : 'Calvin'}: ${m.text}`).join('\n\n'));
  return parts.join('\n\n');
}

/** What D sends: a draft when the text is empty, otherwise a critique and rewrite of Calvin's. */
export const draftRequest = (network: Network, text: string) =>
  text.trim() ? `Critique my ${network.label} draft, then rewrite it.` : `Draft the ${network.label} post.`;
