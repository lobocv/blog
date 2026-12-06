// What Claude is told for each turn. It keeps the post in mind across turns (one session per
// post), but every message still names the thread and quotes its words, since lines move.
import { type Figure, figureIn } from './figure.ts';
import { REPLY_STYLE } from './reply-style.ts';
import { PAGE, type Thread } from './thread.ts';

/** Appended to Claude's system prompt for every turn in the editor. */
export const EDITOR_SYSTEM_PROMPT = [
  "You are replying in comment threads in Calvin's writing editor, on one of his blog posts.",
  'Whatever you write goes straight into the thread as your reply, so write only the reply.',
  REPLY_STYLE,
  'You cannot edit the post, with one exception: while it has',
  'no prose yet (nothing below its front matter, or only an outline of headings, comments and @@ notes),',
  'write its body with the write_first_draft tool, eg the approved outline, or a first draft that replaces',
  'the outline. Never send a first draft as suggestions: long text is hard to read in a suggestion, and',
  'accepting one reads as Calvin agreeing with the wording. After that, to propose a change, call the suggest_edit tool with the',
  "thread's id, and keep the reply to a line or two since the suggestion shows in the thread.",
  'When Calvin asks for prose (eg a section from his notes), draft it in his voice (docs/voice.md)',
  'with these tools; follow docs/writing.md.',
  'When a skill (eg critique) says to edit the post, call suggest_edit for each change instead,',
  'with mechanical: true for mechanical fixes (typos, spacing, punctuation, capitalisation), which the editor applies straight away.',
  'While working through a checklist, call review_progress as each item is done.',
  'Figures are different: their components (in src/components/) are code, not prose, so edit',
  'them directly when Calvin asks for a change, following docs/figures.md. The preview reloads',
  'when you save. Read an image file to see it.',
  'When Calvin says something about how he wants to sound that should apply beyond this text (eg a word he never',
  'uses, a tone he wants), call note_voice_feedback with his exact words and mention in a few words that you noted it.',
].join(' ');

const about = (f: Figure | undefined) =>
  !f
    ? 'these words'
    : f.kind === 'image'
      ? `the image ${f.src}`
      : `the figure ${f.name}${f.source ? ` (its code is in ${f.source})` : ''}`;

/**
 * The message for one turn: where the thread is, what it quotes, and the conversation so far.
 * `postText` lets it say which figure a thread is on. `voice` is what Claude should know about
 * Calvin's voice this turn (domain/voice/context.ts), if anything.
 */
export function threadPrompt(path: string, thread: Thread, postText = '', voice = ''): string {
  const quote = thread.anchor?.quote.replace(/\n/g, '\n> ');
  const where =
    thread.id === PAGE
      ? `Calvin wrote in the page thread (comments on the whole post) for ${path}.`
      : thread.anchor
        ? `Calvin wrote in thread ${thread.id} on ${path}, about ${about(figureIn(thread.anchor.quote, postText, path))} near line ${thread.anchor.line}:\n> ${quote}`
        : `Calvin wrote in thread ${thread.id} on ${path}.`;
  const lost = thread.lost ? '\nThe quoted words are no longer in the post.' : '';
  const talk = thread.messages.map((m) => `${m.author === 'claude' ? 'You' : 'Calvin'}: ${m.text}`).join('\n\n');
  // A message like "/critique line" asks for a skill, as it would in a terminal.
  const latest = thread.messages.at(-1);
  const command = latest?.author === 'calvin' ? /^\/([\w-]+)\s*(.*)$/s.exec(latest.text.trim()) : null;
  const skill = command ? `\n\nCalvin's last message is a command: run the \`${command[1]}\` skill${command[2] ? ` with "${command[2]}"` : ''} on this post.` : '';
  const learn = voice.trim() ? `${voice.trim()}\n\n` : '';
  return `${where}${lost}\n\nRead the post if you need more context. Lines may have moved since.\n\n${learn}${talk}${skill}`;
}
