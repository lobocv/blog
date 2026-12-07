import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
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

/** How close to the bottom, in pixels, still counts as reading the newest message. */
const NEAR_BOTTOM_PX = 40;

/**
 * A conversation's messages in a box that scrolls. It opens at the newest message and follows new ones
 * (and Claude's reply as it streams) while Calvin is at the bottom. Once he scrolls up to read, it stays put.
 */
export function MessageList({ class: cls, children }: { class: string; children: ComponentChildren }) {
  const box = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  useLayoutEffect(() => {
    if (atBottom.current && box.current) box.current.scrollTop = box.current.scrollHeight;
  });
  const onScroll = () => {
    const el = box.current!;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
  };
  return (
    <div class={cls} ref={box} onScroll={onScroll}>
      {children}
    </div>
  );
}
