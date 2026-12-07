import type { Author } from '../../domain/thread.ts';
import { markdown } from '../markdown.tsx';

/** What Claude is doing before any of its reply has arrived. */
export const activity = (tool?: string) => (tool ? `using ${tool}…` : 'thinking…');

/** A message's text without the name above it, eg the reason on a suggested edit. */
export const MessageText = ({ author, text }: { author: Author; text: string }) =>
  author === 'claude' ? <div class="message-text formatted">{markdown(text)}</div> : <div class="message-text">{text}</div>;

/** One message in a conversation. Claude writes Markdown, so its text shows formatted; Calvin's shows as he typed it. */
export function MessageView({ author, text }: { author: Author; text: string }) {
  return (
    <div class="message">
      <span class={`message-who ${author}`}>{author === 'claude' ? 'claude' : 'you'}</span>
      <MessageText author={author} text={text} />
    </div>
  );
}

/** Claude's reply as it streams in. */
export function LiveReply({ text, tool }: { text: string; tool?: string }) {
  return (
    <div class="message claude-working" aria-live="polite">
      <span class="message-who claude">claude</span>
      {text ? <MessageText author="claude" text={text} /> : <div class="message-text">{activity(tool)}</div>}
    </div>
  );
}
