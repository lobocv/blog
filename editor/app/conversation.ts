// Claude's side of the threads: one turn at a time per post, each streamed to whoever is
// listening (the open editor), with its reply added to the thread when it finishes.
import { threadPrompt } from '../domain/prompt.ts';
import { reply, type Thread } from '../domain/thread.ts';
import type { Agent, AgentTurn, Clock, PostLibrary, ThreadStore } from './ports.ts';
import type { VoicePrompt } from './voice.ts';

export type ConversationEvent =
  /** The threads changed (eg Claude's reply was added). */
  | { type: 'threads'; threads: Thread[] }
  /** Claude is working on `threadId`. `text` is its reply so far; `tool` what it's reading or running. */
  | { type: 'working'; threadId: string; text: string; tool?: string }
  | { type: 'idle' }
  | { type: 'failed'; threadId: string; message: string }
  /** Claude wrote the post's first text: the editor loads it as it would an outside edit. */
  | { type: 'outside'; text: string };

type Deps = {
  /** The posts, for the default prompt. Not needed with `prompt`. */
  library?: PostLibrary;
  threads: ThreadStore;
  clock: Clock;
  agent: Agent;
  /** The URL of the editor's MCP tools for a post (eg suggest_edit). */
  toolsUrl?: (slug: string) => string;
  /** The message for a turn. `session` is the one being resumed (none on a session's first turn). Defaults to the post threads' prompt. */
  prompt?: (slug: string, thread: Thread, session: string | undefined) => Promise<string>;
  /** The system prompt addition and the tools Claude may use, when not the writing editor's. */
  turn?: Pick<AgentTurn, 'system' | 'allow'>;
  /** Calvin's voice, for the default prompt (Claude suggests edits to his posts). */
  voicePrompt?: VoicePrompt;
};
type Listener = (e: ConversationEvent) => void;

/** The turn Claude is running on a post: the thread, Calvin's message it answers, and its session. */
export type Turn = { thread: string; message: number; asked: string; session: string };

/** Per post: the running turn, the turns waiting behind it, and who's listening. */
type PostState = {
  chain: Promise<void>;
  waiting: number;
  current?: AbortController;
  generation: number;
  listeners: Set<Listener>;
  /** The latest progress of the running turn, for listeners that join late. */
  lastWorking?: ConversationEvent;
  turn?: Turn;
};

export function createConversation({ library, threads, clock, agent, toolsUrl, prompt, turn: options, voicePrompt }: Deps) {
  const promptFor =
    prompt ??
    (async (slug: string, thread: Thread, session: string | undefined) => {
      if (!library) throw new Error('A conversation without a post library needs its own prompt.');
      return threadPrompt(library.pathOf(slug), thread, (await library.read(slug))?.text, await voicePrompt?.(`post/${slug}`, { first: !session }));
    });
  const posts = new Map<string, PostState>();
  const stateOf = (slug: string) => {
    let s = posts.get(slug);
    if (!s) posts.set(slug, (s = { chain: Promise.resolve(), waiting: 0, generation: 0, listeners: new Set() }));
    return s;
  };
  const publish = (slug: string, e: ConversationEvent) => {
    const s = stateOf(slug);
    if (e.type === 'working') s.lastWorking = e;
    else if (e.type !== 'threads' && e.type !== 'outside') s.lastWorking = undefined;
    for (const l of s.listeners) l(e);
  };

  async function turn(slug: string, threadId: string, signal: AbortSignal) {
    const thread = (await threads.load(slug)).find((t) => t.id === threadId);
    if (!thread) return;
    publish(slug, { type: 'working', threadId, text: '' });
    let text = '';
    const session = await threads.session(slug);
    // A new session gets its id from here, so feedback logged during the turn can link to it.
    const newSession = clock.id();
    const message = thread.messages.findLastIndex((m) => m.author === 'calvin');
    stateOf(slug).turn = { thread: threadId, message, asked: thread.messages[message]?.text ?? '', session: session ?? newSession };
    const result = await agent.ask(
      { prompt: await promptFor(slug, thread, session), session, newSession, tools: toolsUrl?.(slug), ...options },
      (e) => {
        if (e.type === 'text') text = e.text;
        publish(slug, { type: 'working', threadId, text, tool: e.type === 'tool' ? e.name : undefined });
      },
      signal,
    );
    if (result.session) await threads.saveSession(slug, result.session);
    const body = result.text.trim();
    if (!body) return;
    const next = await threads.update(slug, (current) =>
      reply(current, threadId, {
        author: 'claude',
        text: result.stopped ? `${body} (stopped)` : body,
        at: clock.now().toISOString(),
      }),
    );
    if (!next) return;
    publish(slug, { type: 'threads', threads: next });
  }

  return {
    /** Asks Claude to reply in a thread, after any turns already running or waiting. */
    ask(slug: string, threadId: string): Promise<void> {
      const s = stateOf(slug);
      const generation = s.generation;
      s.waiting++;
      s.chain = s.chain.then(async () => {
        s.waiting--;
        // Stopping drops the turns that were waiting.
        if (generation !== s.generation) return;
        const controller = (s.current = new AbortController());
        try {
          await turn(slug, threadId, controller.signal);
        } catch (err) {
          publish(slug, { type: 'failed', threadId, message: (err as Error).message });
        } finally {
          s.current = undefined;
          s.turn = undefined;
          if (!s.waiting) publish(slug, { type: 'idle' });
        }
      });
      return s.chain;
    },

    /** Stops the running turn (keeping what Claude wrote so far) and drops the ones waiting. */
    stop(slug: string) {
      const s = stateOf(slug);
      s.generation++;
      s.current?.abort();
    },

    /** Tells listeners the threads changed during a turn (eg Claude suggested an edit). */
    changed(slug: string, list: Thread[]) {
      publish(slug, { type: 'threads', threads: list });
      // The turn is still running: say so again, so the editor keeps showing it.
      const s = stateOf(slug);
      if (s.current && s.lastWorking) publish(slug, s.lastWorking);
    },

    /** Tells listeners Claude wrote the post's text (its first draft), during a turn. */
    wrote(slug: string, text: string) {
      publish(slug, { type: 'outside', text });
      const s = stateOf(slug);
      if (s.current && s.lastWorking) publish(slug, s.lastWorking);
    },

    /** The turn Claude is running on the post, if any (eg for a tool call to say where it came from). */
    turnOf: (slug: string): Turn | undefined => posts.get(slug)?.turn,

    /** Calls `listener` with every event for the post. Starts with the turn in progress, if any. */
    subscribe(slug: string, listener: Listener): () => void {
      const s = stateOf(slug);
      s.listeners.add(listener);
      if (s.lastWorking) listener(s.lastWorking);
      return () => s.listeners.delete(listener);
    },
  };
}

export type Conversation = ReturnType<typeof createConversation>;
