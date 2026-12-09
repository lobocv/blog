// What the use cases need from the outside world. Adapters in infra/ implement
// these, and testing/fakes.ts has an in-memory version of each.
import type { PostFile } from '../domain/post.ts';
import type { Size } from '../domain/social/network.ts';
import type { ShareState, Theme } from '../domain/social/social-post.ts';
import type { ShortLink } from '../domain/social/links.ts';
import type { Thread } from '../domain/thread.ts';
import type { LinkCard, Standalone } from '../domain/social/standalone.ts';
import type { ShareSubject } from '../domain/social/subject.ts';
import type { Feedback } from '../domain/voice/feedback.ts';

/**
 * The posts in src/content/articles, by slug. The files on disk are the only copy.
 * Callers check slugs with `isSlug` first.
 */
export interface PostLibrary {
  list(): Promise<PostFile[]>;
  /** Undefined when there is no such post. */
  read(slug: string): Promise<PostFile | undefined>;
  /** The post's path relative to the repo, for display. */
  pathOf(slug: string): string;
  /**
   * Writes one post's file, one write at a time, each seeing the last one's result. With `base`, writes
   * only if the file still holds it, and otherwise throws `PostChanged` with the text it holds.
   */
  write(slug: string, text: string, base?: string): Promise<void>;
  /** Moves the post, its brief, images and threads somewhere they can be restored from. */
  remove(slug: string): Promise<void>;
  /**
   * Calls `onOutsideEdit` with the new text whenever something else (eg Zed, or Claude Code in a
   * terminal) changes the post. Its own writes don't count. Returns a function that stops watching.
   */
  watch(slug: string, onOutsideEdit: (text: string) => void): () => void;
}

/** The site as `astro dev` serves it, for the preview view. */
export interface Preview {
  /** Resolves once the server answers. Rejects with Astro's output if it fails to start. */
  origin(): Promise<string>;
  /**
   * Calls `onChange` when a figure's code or styles change (src/components/, src/styles/). Source
   * reloads its figures then, since their pages don't reload by themselves. Returns a function that stops.
   */
  watchFigures(onChange: () => void): () => void;
  stop(): void;
}

/** Each subject's threads and Claude session (eg an article's, in writing/articles/<slug>/local/threads.json). */
export interface ThreadStore {
  /** An empty list when the post has no threads yet. */
  load(slug: string): Promise<Thread[]>;
  /**
   * Runs `change` on the subject's threads as they are now, one change at a time per subject, and saves
   * what it returns. Returning undefined saves nothing; throwing saves nothing and rejects with that
   * error. Resolves with what `change` returned. `change` may be asynchronous: the next change for
   * the subject waits for it, so keep it free of anything that waits on another subject's queue.
   */
  update<R extends Thread[] | undefined>(slug: string, change: (current: Thread[]) => R | Promise<R>): Promise<R>;
  /** The Claude session for the post, so each turn resumes the same conversation. */
  session(slug: string): Promise<string | undefined>;
  saveSession(slug: string, session: string): Promise<void>;
}

/** writing/ideas.md, where /idea adds post ideas. */
export interface IdeasFile {
  /** An empty string when there is no file yet. */
  read(): Promise<string>;
  /**
   * Runs `change` on the file's text as it is now, one change at a time, and writes what it returns
   * unless it's the same text. Throwing writes nothing and rejects with that error. Resolves with the text after.
   */
  update(change: (current: string) => string): Promise<string>;
}

/** writing/thoughts.md, the social page's thoughts. The same kind of file as the ideas. */
export type ThoughtsFile = IdeasFile;

export interface Clock {
  now(): Date;
  /** A new unique id (eg for a thread). */
  id(): string;
}

/** What Claude is doing while it works on a reply. */
export type AgentEvent = { type: 'text'; text: string } | { type: 'tool'; name: string };

export type AgentTurn = {
  prompt: string;
  /** The session to resume. */
  session?: string;
  /**
   * The id for the session when it starts a new one (no `session`, or the one to resume is gone),
   * so the editor knows it before the turn ends (eg to link Calvin's feedback to it).
   */
  newSession?: string;
  /** The URL of the editor's MCP tools for this post. */
  tools?: string;
  /** Replaces the agent's default system prompt addition (the writing editor's). */
  system?: string;
  /** Replaces the tools Claude may use without asking (eg `mcp__editor__write_social_post`, `Edit(docs/voice.md)`). */
  allow?: string[];
};

/** Claude, run once per turn. */
export interface Agent {
  /**
   * Runs one turn and resolves with the final reply and the session to resume next time.
   * `onEvent` gets the reply as it streams. Aborting `signal` stops Claude and resolves with
   * `stopped: true` and whatever it had written.
   */
  ask(
    turn: AgentTurn,
    onEvent: (e: AgentEvent) => void,
    signal: AbortSignal,
  ): Promise<{ text: string; session?: string; stopped: boolean }>;
}

/** A change to a post's share state: the new state, and the ready-to-paste text per network id. */
export type ShareUpdate = { state: ShareState; texts: Record<string, string> };

/**
 * Each published post's share state, in writing/share/<slug>/: share.json, and a <network>.txt per
 * network that's always ready to paste. Callers check slugs with `isSlug` first.
 */
/**
 * What the share page shares, by key: published blog posts by slug, or standalone posts (made from
 * Calvin's thoughts) by id. The share use cases are wired once for each.
 */
export interface ShareSubjects {
  /** Rejects with NotFound when there's no such key, or Refused when it can't be shared yet (eg a draft). */
  get(key: string): Promise<ShareSubject>;
  /** Every key that can be shared now (published articles, or every standalone post), for lists across subjects. */
  keys(): Promise<string[]>;
}

/** Standalone posts, one folder each in writing/social/ (their share state sits next to them). */
export interface SocialStore {
  /** Newest first. */
  standalones(): Promise<Standalone[]>;
  /** Undefined when there's no such post. */
  standalone(id: string): Promise<Standalone | undefined>;
  /** Adds the post, or replaces the one with its id. */
  saveStandalone(s: Standalone): Promise<void>;
}

export interface ShareStore {
  /**
   * Undefined when the post hasn't been shared yet. Rejects with Refused when the saved state
   * can't be read (eg broken JSON, or a newer format), so nothing overwrites it.
   */
  load(slug: string): Promise<ShareState | undefined>;
  /**
   * `change` gets the current state and returns the new one. Updates to the same post run one at
   * a time, each seeing the last one's result, so none is lost.
   */
  update(slug: string, change: (current: ShareState | undefined) => ShareUpdate): Promise<ShareState>;
  /** Writes a network's rendered image where the site serves it. */
  writeImage(slug: string, network: string, png: Uint8Array): Promise<void>;
  /** Undefined when the network has no rendered image yet. */
  readImage(slug: string, network: string): Promise<Uint8Array | undefined>;
}

/**
 * What to render: `page` is the preview server's page for one figure (/_editor/figure). With
 * `image`, the page shows that image (on the same server) in place of a component.
 */
export type RenderTarget = { page: string; image?: string };

/** Renders a figure to a PNG, the way it looks in the post. */
export interface ImageRenderer {
  /**
   * `size` gets the figure's own size, as laid out in the post's column, and returns the PNG's
   * size; the figure is centred and padded to fill it. Resolves with the PNG and the figure's size.
   */
  render(target: RenderTarget, options: { theme: Theme; size: (figure: Size) => Size }): Promise<{ png: Uint8Array; figure: Size }>;
}

/** One pre-flight result, eg { ok: true, message: 'og:title: ...' }. `code` marks a short link's check, so the page can show it by that link. */
export type LiveCheck = { ok: boolean; message: string; code?: string };

/** Pre-flight against the deployed site (or the page a post links to). For information only: it never blocks anything. */
export interface LiveChecker {
  /** Never rejects: a page that doesn't load is a failed check. */
  check(url: string): Promise<LiveCheck[]>;
  /** What a link card shows for the page, from its OG tags. Never rejects: a page that doesn't load has an empty card. */
  card(url: string): Promise<LinkCard>;
  /** Whether a short link's page is live and sends the browser to `to` (a site path with its query). Never rejects. */
  redirects(url: string, to: string): Promise<LiveCheck>;
  /** Whether an image loads at `url`, as an image. Never rejects. */
  imageLoads(url: string): Promise<LiveCheck>;
}

/** The short link codes, in src/data/short-links.json, which the blog builds a page for each of. */
export interface ShortLinks {
  all(): Promise<Record<string, ShortLink>>;
  /** Rejects with Refused when the code is taken. Adds made at once all land. */
  add(code: string, link: ShortLink): Promise<void>;
}

/** One network's post handed to the service that schedules it. */
export type Outgoing = { service: string; label: string; text: string; imageUrl?: string; at: Date };

/** What the scheduler says about a post it was handed. `gone` is a post it no longer knows (eg deleted in Buffer). */
export type QueueStatus = { kind: 'waiting' } | { kind: 'sent'; url: string; at: string } | { kind: 'failed'; reason: string } | { kind: 'gone' };

/** Schedules posts to go out without the editor running. */
export interface Scheduler {
  /** Returns the service's id for the queued post. */
  schedule(post: Outgoing): Promise<string>;
  /** Removes a queued post; resolves when it is gone, including if it was already absent. */
  cancel(id: string): Promise<void>;
  /** Where each post is now, with an answer for every id asked about. Rejects only when the service can't be reached. */
  status(ids: string[]): Promise<Record<string, QueueStatus>>;
}

/**
 * writing/voice/feedback.jsonl: Claude's proposals and how they turned out, and Calvin's remarks
 * about his voice. Lines are only ever added; a later line with the same key replaces an earlier one.
 */
export interface VoiceLog {
  /** Adds lines at the end, in order. Adds made at once all land, none mixed into another. */
  add(entries: Feedback[]): Promise<void>;
  /** Every line, oldest first. Empty before the first. */
  list(): Promise<Feedback[]>;
}
