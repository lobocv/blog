// Messages between the browser and the editor server. Both sides validate
// with these schemas, so a change here shows up as a type error on both.
import { z } from 'zod';

export const routes = {
  posts: '/api/posts',
  ideas: '/api/ideas',
  scopeIdea: '/api/ideas/scope',
  thoughts: '/api/thoughts',
  thoughtToIdeas: '/api/thoughts/to-ideas',
  post: (slug: string) => `/api/posts/${encodeURIComponent(slug)}`,
  preview: '/api/preview',
  threads: (slug: string) => `/api/posts/${encodeURIComponent(slug)}/threads`,
  events: (slug: string) => `/api/posts/${encodeURIComponent(slug)}/events`,
  suggestion: (slug: string, id: string) => `/api/posts/${encodeURIComponent(slug)}/suggestions/${encodeURIComponent(id)}`,
  stop: (slug: string) => `/api/posts/${encodeURIComponent(slug)}/stop`,
  thread: (slug: string, id: string) => `/api/posts/${encodeURIComponent(slug)}/threads/${encodeURIComponent(id)}`,
  /** GET lists the standalone posts, POST starts one from a thought. */
  standalones: '/api/standalone',
  /** POST sets or clears the page a standalone post links to. */
  standaloneLink: (id: string) => `/api/standalone/${encodeURIComponent(id)}/link`,
  /** POST checks every scheduled post with Buffer and answers with what is still waiting. */
  schedule: '/api/schedule/check',
} as const;

/** Which share page: a published blog post's (by slug), or a standalone post's (by id). */
export type ShareKind = 'share' | 'standalone';

/** The share page's routes, the same for both kinds under their own base. */
export function shareRoutes(kind: ShareKind) {
  const at = (key: string) => `/api/${kind}/${encodeURIComponent(key)}`;
  return {
    share: at,
    preflight: (key: string) => `${at(key)}/preflight`,
    scheduled: (key: string) => `${at(key)}/scheduled`,
    /** PUT saves an edit. Add /copied, /restore or /posted (POST, and DELETE for /posted), /link, /image, or /reschedule. */
    socialPost: (key: string, network: string) => `${at(key)}/${encodeURIComponent(network)}`,
    /** GET the share thread, POST a message to Claude in it. */
    shareThread: (key: string) => `${at(key)}/thread`,
    /** POST a reply in, or resolve, an anchored thread of a network. */
    shareReply: (key: string, network: string, id: string) => `${at(key)}/${encodeURIComponent(network)}/threads/${encodeURIComponent(id)}/replies`,
    shareResolve: (key: string, network: string, id: string) => `${at(key)}/${encodeURIComponent(network)}/threads/${encodeURIComponent(id)}/resolve`,
    /** POST Calvin's decision on a suggestion (DecideShareSuggestion). Answers with a ShareReviewResult. */
    shareSuggestion: (key: string, network: string, id: string) => `${at(key)}/${encodeURIComponent(network)}/suggestions/${encodeURIComponent(id)}`,
    shareEvents: (key: string) => `${at(key)}/events`,
    shareStop: (key: string) => `${at(key)}/stop`,
    /** GET the rendered PNG (?download=1 to save it), POST to render it again. */
    socialImage: (key: string, network: string) => `${at(key)}/${encodeURIComponent(network)}/image`,
    /** POST schedules a network's post for an ISO date and time; DELETE unschedules it. */
    schedule: (key: string, network: string) => `${at(key)}/${encodeURIComponent(network)}/schedule`,
    /** POST moves a scheduled post to a new ISO date and time. */
    reschedule: (key: string, network: string) => `${at(key)}/${encodeURIComponent(network)}/reschedule`,
  };
}
export type ShareRoutes = ReturnType<typeof shareRoutes>;

/** GET /api/posts: drafts, most recently edited first, then published posts, newest first */
export const PostList = z.object({
  posts: z.array(
    z.object({
      slug: z.string(),
      title: z.string(),
      draft: z.boolean(),
      date: z.string().optional(),
      words: z.number(),
      minutes: z.number(),
      modified: z.iso.datetime(),
    }),
  ),
});
export type PostList = z.infer<typeof PostList>;

/** GET /api/ideas, in the order writing/ideas.md lists them. POST adds one ({ text }), DELETE removes one (an Idea). Both answer with the list. */
export const Idea = z.object({ date: z.string().optional(), text: z.string(), series: z.string().optional() });
export const Ideas = z.object({ ideas: z.array(Idea) });
export type Ideas = z.infer<typeof Ideas>;
export const NewIdea = z.object({ text: z.string() });
export type NewIdea = z.infer<typeof NewIdea>;
/**
 * GET /api/thoughts, in the order writing/thoughts.md lists them. POST adds one ({ text }), DELETE
 * removes one, and POST /api/thoughts/to-ideas moves one to the ideas (both take an Idea). All
 * answer with the thoughts.
 */
export const Thoughts = z.object({ thoughts: z.array(Idea) });
export type Thoughts = z.infer<typeof Thoughts>;
/** GET /api/standalone: the standalone posts, newest first, with how many networks have text and are posted. */
export const Standalones = z.object({
  posts: z.array(z.object({ id: z.string(), title: z.string(), series: z.string().optional(), written: z.number(), posted: z.number() })),
});
export type Standalones = z.infer<typeof Standalones>;
/** POST /api/standalone makes a standalone post from a thought, and asks Claude to draft it. Answers with its id. */
export const StartStandalone = z.object({ thought: Idea });
export type StartStandalone = z.infer<typeof StartStandalone>;
export const CreatedStandalone = z.object({ id: z.string() });

/** POST /api/ideas/scope starts a draft from an idea with a working title, and runs /scope in its page thread. Answers with a CreatedDraft. */
export const ScopeIdea = z.object({ idea: Idea, title: z.string() });
export type ScopeIdea = z.infer<typeof ScopeIdea>;

/** POST /api/posts starts a draft from a title, and answers with its slug. */
export const NewDraft = z.object({ title: z.string() });
export type NewDraft = z.infer<typeof NewDraft>;
export const CreatedDraft = z.object({ slug: z.string() });

/** GET /api/posts/:slug */
export const Post = z.object({ slug: z.string(), name: z.string(), text: z.string() });
export type Post = z.infer<typeof Post>;

/** PUT /api/posts/:slug, over `base`: the text the editor last knew the file to hold. DELETE on the same route deletes a draft. */
export const SavePost = z.object({ text: z.string(), base: z.string() });
export type SavePost = z.infer<typeof SavePost>;
/** PUT /api/posts/:slug refused with 409: the file no longer holds the save's base, and holds `text`. */
export const SaveConflict = z.object({ error: z.string(), text: z.string() });

const Anchor = z.object({ quote: z.string(), line: z.number().int().min(1) });
const Suggestion = z.object({
  id: z.string(),
  find: z.string(),
  replace: z.string(),
  line: z.number().int().min(1),
  status: z.enum(['open', 'accepted', 'rejected']),
  mechanical: z.boolean().optional(),
});
const Message = z.object({ author: z.enum(['calvin', 'claude']), text: z.string(), at: z.string(), suggestion: Suggestion.optional() });
const Thread = z.object({
  id: z.string(),
  network: z.string().optional(),
  anchor: Anchor.optional(),
  resolved: z.boolean(),
  lost: z.boolean().optional(),
  messages: z.array(Message),
  review: z.object({ title: z.string(), done: z.number(), total: z.number() }).optional(),
});

/** GET .../threads, and the reply to every change: all the post's threads */
export const Threads = z.object({ threads: z.array(Thread) });
export type Threads = z.infer<typeof Threads>;

/**
 * GET /api/posts/:slug/events streams these: Claude's work, and edits made outside the editor.
 * POST /api/posts/:slug/stop stops Claude.
 */
export const PostEvent = z.discriminatedUnion('type', [
  z.object({ type: z.literal('threads'), threads: z.array(Thread) }),
  z.object({ type: z.literal('working'), threadId: z.string(), text: z.string(), tool: z.string().optional() }),
  z.object({ type: z.literal('idle') }),
  z.object({ type: z.literal('failed'), threadId: z.string(), message: z.string() }),
  z.object({ type: z.literal('outside'), text: z.string() }),
  /** A figure's code changed: Source reloads its figures. */
  z.object({ type: z.literal('figures') }),
]);
export type PostEvent = z.infer<typeof PostEvent>;

/** POST .../threads. No anchor means the page thread */
export const NewComment = z.object({ anchor: Anchor.optional(), text: z.string().min(1) });
export type NewComment = z.infer<typeof NewComment>;

/** POST /api/posts/:slug/suggestions/:id, after an accepted edit was applied to the text */
export const Settle = z.object({ status: z.enum(['accepted', 'rejected']), replace: z.string().optional() });
export type Settle = z.infer<typeof Settle>;

/** POST .../threads/:id/replies */
export const NewReply = z.object({ text: z.string().min(1) });
export type NewReply = z.infer<typeof NewReply>;

/** GET /api/preview, once `astro dev` answers */
export const PreviewInfo = z.object({ origin: z.url() });
export type PreviewInfo = z.infer<typeof PreviewInfo>;

// The share page.

const Version = z.object({
  text: z.string(),
  hashtags: z.array(z.string()),
  author: z.enum(['calvin', 'claude']),
  at: z.string(),
  flags: z.array(z.string()).optional(),
  noted: z.boolean().optional(),
});
const FigureRef = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('preview') }),
  z.object({ kind: z.literal('component'), source: z.string(), props: z.record(z.string(), z.string()).optional() }),
  z.object({ kind: z.literal('image'), src: z.string() }),
]);
const Rendered = z.object({ key: z.string(), shape: z.string(), width: z.number(), height: z.number(), at: z.string() });
const SocialPost = z.object({
  text: z.string(),
  hashtags: z.array(z.string()).optional(),
  // Any kind: a later version's choice is passed through, and the page falls back to the network's default.
  media: z.looseObject({ kind: z.string() }).optional(),
  link: z.looseObject({ kind: z.string(), code: z.string().optional() }).optional(),
  status: z.enum(['draft', 'ready', 'scheduled', 'posted']),
  versions: z.array(Version),
  posted: z.object({ url: z.string(), at: z.string(), text: z.string() }).optional(),
  scheduled: z.object({ at: z.string(), id: z.string(), text: z.string() }).optional(),
  rendered: Rendered.optional(),
});
export const ShareState = z.object({ state: z.object({ schemaVersion: z.number(), networks: z.record(z.string(), SocialPost) }) });
export type ShareState = z.infer<typeof ShareState>;

/**
 * GET /api/share/:slug or /api/standalone/:id: what's being shared and its share state. A blog
 * post has a URL, a preview card and figures an image can show. A standalone post's source is the
 * thought, and it has a URL and card only when it links to a page. Drafts answer 409.
 */
export const Share = ShareState.extend({
  post: z.object({
    key: z.string(),
    title: z.string(),
    summary: z.string(),
    categories: z.array(z.string()),
    postUrl: z.url().optional(),
    image: z.url().optional(),
    figures: z.array(z.object({ key: z.string(), label: z.string(), figure: FigureRef })),
    source: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('post'), postPath: z.string(), briefPath: z.string() }),
      z.object({ kind: z.literal('thought'), text: z.string() }),
    ]),
  }),
});
export type Share = z.infer<typeof Share>;

/** GET /api/share/:slug/preflight: the live page's checks. For information only. */
export const Preflight = z.object({ checks: z.array(z.object({ ok: z.boolean(), message: z.string(), code: z.string().optional() })) });
export type Preflight = z.infer<typeof Preflight>;

/** POST .../share/:slug/scheduled: records scheduled posts Buffer sent, and brings back any it couldn't. */
export const ScheduledCheck = ShareState.extend({ failed: z.array(z.object({ network: z.string(), reason: z.string() })) });
export type ScheduledCheck = z.infer<typeof ScheduledCheck>;

/** PUT .../share/:slug/:network: what Calvin typed or chose. Answers with the ShareState. */
export const SaveSocialPost = z.object({
  text: z.string().optional(),
  /** The saved text the browser's copy started from: the save is refused (409 with the saved text) when it has moved on. */
  baseText: z.string().optional(),
  hashtags: z.array(z.string()).optional(),
  media: z
    .discriminatedUnion('kind', [
      z.object({ kind: z.literal('link-card') }),
      z.object({ kind: z.literal('text-only') }),
      z.object({ kind: z.literal('image'), figure: FigureRef.optional(), shape: z.string().optional(), theme: z.enum(['day', 'night']).optional(), alt: z.string().optional() }),
    ])
    .optional(),
});
export type SaveSocialPost = z.infer<typeof SaveSocialPost>;

const Snapshot = z.object({ text: z.string(), hashtags: z.array(z.string()).optional() });
/** POST .../copied: the text as copied, which becomes a version. */
export const Copied = Snapshot;
export type Copied = z.infer<typeof Copied>;
/** POST .../restore: the version to bring back, and the text on screen to keep first. */
export const Restore = z.object({ index: z.number().int().min(0), current: Snapshot });
export type Restore = z.infer<typeof Restore>;
/** POST .../posted records the post's URL; DELETE takes it back off. */
export const Posted = z.object({ url: z.url({ protocol: /^https?$/ }) });
export type Posted = z.infer<typeof Posted>;
/** POST .../schedule hands a post to Buffer for a chosen time; DELETE takes it back off; POST .../reschedule moves it to a new time. */
export const Schedule = z.object({ at: z.iso.datetime({ offset: true }) });
export type Schedule = z.infer<typeof Schedule>;

/** POST /api/standalone/:id/link: the page the post links to, or null for text only. Answers 204. */
export const StandaloneLink = z.object({ url: Posted.shape.url.nullable() });
export type StandaloneLink = z.infer<typeof StandaloneLink>;

/** POST /api/share/:slug/thread: Calvin's message to Claude. Answers with the share thread (as Threads). */
export const NewShareMessage = z
  .object({ text: z.string().min(1), network: z.string().optional(), anchor: Anchor.optional() })
  .refine((m) => m.anchor === undefined || m.network !== undefined, { message: 'an anchor needs a network' });
export type NewShareMessage = z.infer<typeof NewShareMessage>;

/** POST .../:network/threads/:id/replies: Calvin's reply in an anchored thread. Answers with the share thread (as Threads). */
export const NewShareReply = z.object({ text: z.string().min(1) });
export type NewShareReply = z.infer<typeof NewShareReply>;

/** POST .../:network/suggestions/:id: accept (with the text Calvin reviewed, and his tweak if any) or reject. */
export const DecideShareSuggestion = z.discriminatedUnion('status', [
  z.object({ status: z.literal('accepted'), base: z.string(), replace: z.string().optional() }),
  z.object({ status: z.literal('rejected') }),
]);
export type DecideShareSuggestion = z.infer<typeof DecideShareSuggestion>;

/** The answer to a decision: the share state and the threads, both after it. */
export const ShareReviewResult = ShareState.extend(Threads.shape);
export type ShareReviewResult = z.infer<typeof ShareReviewResult>;

/**
 * GET /api/share/:slug/events streams these: Claude's work in the share thread, and the share state
 * when Claude writes a version. POST /api/share/:slug/stop stops Claude.
 */
export const ShareEvent = z.discriminatedUnion('type', [
  z.object({ type: z.literal('threads'), threads: z.array(Thread) }),
  z.object({ type: z.literal('working'), threadId: z.string(), text: z.string(), tool: z.string().optional() }),
  z.object({ type: z.literal('idle') }),
  z.object({ type: z.literal('failed'), threadId: z.string(), message: z.string() }),
  z.object({ type: z.literal('state'), state: ShareState.shape.state }),
]);
export type ShareEvent = z.infer<typeof ShareEvent>;

/** POST .../share/:slug/:network/link: tagged or short. Answers with the ShareState. */
export const ChooseLink = z.object({ kind: z.enum(['tagged', 'short']) });
export type ChooseLink = z.infer<typeof ChooseLink>;

/** Any failed request */
export const Failure = z.object({ error: z.string() });

const SubjectKind = z.enum(['share', 'standalone']);

/** POST /api/schedule/check: every scheduled social post, after recording any Buffer sent. */
export const Upcoming = z.object({
  posts: z.array(z.object({ kind: SubjectKind, key: z.string(), title: z.string(), network: z.string(), label: z.string(), at: z.string(), text: z.string() })),
  failed: z.array(z.object({ kind: SubjectKind, key: z.string(), title: z.string(), network: z.string(), reason: z.string() })),
});
export type Upcoming = z.infer<typeof Upcoming>;
