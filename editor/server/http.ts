import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import type { Conversation } from '../app/conversation.ts';
import { NotFound, PostChanged, Refused } from '../app/errors.ts';
import type { deleteDraft } from '../app/delete-draft.ts';
import type { createDraft } from '../app/create-draft.ts';
import type { addIdea, listIdeas, removeIdea } from '../app/ideas.ts';
import type { addThought, listThoughts, moveThoughtToIdeas, removeThought } from '../app/social/thoughts.ts';
import type { listPosts } from '../app/list-posts.ts';
import type { openPost } from '../app/open-post.ts';
import type { savePost } from '../app/save-post.ts';
import type { scopeIdea } from '../app/scope-idea.ts';
import type { settleSuggestion } from '../app/suggestions.ts';
import type { watchPost } from '../app/watch-post.ts';
import type { addComment, listThreads, replyToThread, resolveThread } from '../app/threads.ts';
import type { markPosted, unmarkPosted } from '../app/social/mark-posted.ts';
import type { checkScheduled, reschedulePost, schedulePost, unschedulePost } from '../app/social/schedule-post.ts';
import type { upcoming } from '../app/social/schedule-list.ts';
import type { openShare, preflight } from '../app/social/open-share.ts';
import type { copiedSocialPost, restoreSocialPost, saveSocialPost } from '../app/social/save-social-post.ts';
import type { renderShareImage, shareImage } from '../app/social/render-share-image.ts';
import type { chooseLink } from '../app/social/choose-link.ts';
import type { ShareConversation } from '../app/social/share-conversation.ts';
import type { decideShareSuggestion, replyToShareThread, resolveShareThread } from '../app/social/share-review.ts';
import type { listStandalones, setStandaloneLink, startStandalone } from '../app/social/standalone.ts';
import {
  ChooseLink,
  Copied,
  CreatedDraft,
  Idea,
  Ideas,
  NewDraft,
  NewIdea,
  Thoughts,
  Standalones,
  StandaloneLink,
  StartStandalone,
  CreatedStandalone,
  PostEvent,
  PostList,
  NewComment,
  NewReply,
  Post,
  Posted,
  Schedule,
  Preflight,
  PreviewInfo,
  Restore,
  SavePost,
  SaveSocialPost,
  ScopeIdea,
  Settle,
  DecideShareSuggestion,
  NewShareMessage,
  NewShareReply,
  ShareReviewResult,
  Share,
  ShareEvent,
  ScheduledCheck,
  Upcoming,
  ShareState,
  Threads,
  SaveConflict,
} from '../protocol.ts';

export type UseCases = {
  listPosts: ReturnType<typeof listPosts>;
  createDraft: ReturnType<typeof createDraft>;
  listIdeas: ReturnType<typeof listIdeas>;
  addIdea: ReturnType<typeof addIdea>;
  removeIdea: ReturnType<typeof removeIdea>;
  scopeIdea: ReturnType<typeof scopeIdea>;
  listThoughts: ReturnType<typeof listThoughts>;
  addThought: ReturnType<typeof addThought>;
  removeThought: ReturnType<typeof removeThought>;
  moveThoughtToIdeas: ReturnType<typeof moveThoughtToIdeas>;
  openPost: ReturnType<typeof openPost>;
  savePost: ReturnType<typeof savePost>;
  deleteDraft: ReturnType<typeof deleteDraft>;
  listThreads: ReturnType<typeof listThreads>;
  addComment: ReturnType<typeof addComment>;
  replyToThread: ReturnType<typeof replyToThread>;
  resolveThread: ReturnType<typeof resolveThread>;
  settleSuggestion: ReturnType<typeof settleSuggestion>;
  watchPost: ReturnType<typeof watchPost>;
  /** Claude's replies. Every comment and reply Calvin sends is passed on to Claude. */
  conversation: Pick<Conversation, 'ask' | 'stop' | 'subscribe'>;
  /** Waits for `astro dev` to answer. */
  previewOrigin: () => Promise<string>;
  watchFigures: (onChange: () => void) => () => void;
  /** The share page for published blog posts, at /api/share. */
  share: ShareUseCases;
  /** The share page for standalone posts (made from thoughts), at /api/standalone. */
  standalone: ShareUseCases;
  listStandalones: ReturnType<typeof listStandalones>;
  startStandalone: ReturnType<typeof startStandalone>;
  setStandaloneLink: ReturnType<typeof setStandaloneLink>;
  /** Every scheduled social post across articles and thoughts, after checking each with Buffer. */
  upcoming: ReturnType<typeof upcoming>;
};

/** One share page's use cases. Wired once for blog posts and once for standalone posts. */
export type ShareUseCases = {
  openShare: ReturnType<typeof openShare>;
  preflight: ReturnType<typeof preflight>;
  saveSocialPost: ReturnType<typeof saveSocialPost>;
  copiedSocialPost: ReturnType<typeof copiedSocialPost>;
  restoreSocialPost: ReturnType<typeof restoreSocialPost>;
  markPosted: ReturnType<typeof markPosted>;
  unmarkPosted: ReturnType<typeof unmarkPosted>;
  schedulePost: ReturnType<typeof schedulePost>;
  unschedulePost: ReturnType<typeof unschedulePost>;
  reschedulePost: ReturnType<typeof reschedulePost>;
  checkScheduled: ReturnType<typeof checkScheduled>;
  renderShareImage: ReturnType<typeof renderShareImage>;
  shareImage: ReturnType<typeof shareImage>;
  chooseLink: ReturnType<typeof chooseLink>;
  replyToShareThread: ReturnType<typeof replyToShareThread>;
  resolveShareThread: ReturnType<typeof resolveShareThread>;
  decideShareSuggestion: ReturnType<typeof decideShareSuggestion>;
  /** Claude on the share page. Every message Calvin sends there is passed on to Claude. */
  conversation: Pick<ShareConversation, 'ask' | 'list' | 'send' | 'stop' | 'subscribe' | 'subscribeState' | 'publishState' | 'changed'>;
};

type Schema<E> = { parse: (e: unknown) => E };

/**
 * Server-sent events: one `data:` line of JSON per event, from every source until the page goes away.
 * Each source starts listening when called with `push` and returns a function that stops it.
 */
function events<E>(c: Parameters<typeof streamSSE>[0], schema: Schema<E>, sources: ((push: (e: E) => void) => () => void)[]) {
  return streamSSE(c, async (stream) => {
    const queue: E[] = [];
    let wake: (() => void) | undefined;
    const push = (e: E) => {
      queue.push(e);
      wake?.();
    };
    const stops = sources.map((start) => start(push));
    stream.onAbort(() => {
      for (const stop of stops) stop();
      wake?.();
    });
    // A comment line, which EventSource ignores, so the response starts straight away.
    await stream.write(': open\n\n');
    while (!stream.aborted) {
      const e = queue.shift();
      if (e) await stream.writeSSE({ data: JSON.stringify(schema.parse(e)) });
      else await new Promise<void>((r) => (wake = r));
    }
  });
}

/** Turns requests from the UI into use-case calls. No logic of its own. */
export function createApi(uc: UseCases) {
  const api = new Hono();

  api.get('/api/posts', async (c) => {
    const posts = (await uc.listPosts()).map((p) => ({ ...p, modified: p.modified.toISOString() }));
    return c.json(PostList.parse({ posts }));
  });

  const ideas = (list: Ideas['ideas']) => Ideas.parse({ ideas: list });
  api.get('/api/ideas', async (c) => c.json(ideas(await uc.listIdeas())));
  api.post('/api/ideas', async (c) => {
    const body = NewIdea.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'expected { text: string }' }, 400);
    return c.json(ideas(await uc.addIdea(body.data.text)), 201);
  });
  api.delete('/api/ideas', async (c) => {
    const body = Idea.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'expected an idea' }, 400);
    return c.json(ideas(await uc.removeIdea(body.data)));
  });
  api.post('/api/ideas/scope', async (c) => {
    const body = ScopeIdea.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'expected { idea, title: string }' }, 400);
    const { slug, threadId } = await uc.scopeIdea(body.data.idea, body.data.title);
    void uc.conversation.ask(slug, threadId);
    return c.json(CreatedDraft.parse({ slug }), 201);
  });

  const thoughts = (list: Thoughts['thoughts']) => Thoughts.parse({ thoughts: list });
  api.get('/api/thoughts', async (c) => c.json(thoughts(await uc.listThoughts())));
  api.post('/api/thoughts', async (c) => {
    const body = NewIdea.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'expected { text: string }' }, 400);
    return c.json(thoughts(await uc.addThought(body.data.text)), 201);
  });
  api.delete('/api/thoughts', async (c) => {
    const body = Idea.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'expected a thought' }, 400);
    return c.json(thoughts(await uc.removeThought(body.data)));
  });
  api.post('/api/schedule/check', async (c) => c.json(Upcoming.parse(await uc.upcoming())));
  api.post('/api/thoughts/to-ideas', async (c) => {
    const body = Idea.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'expected a thought' }, 400);
    return c.json(thoughts(await uc.moveThoughtToIdeas(body.data)));
  });

  api.post('/api/posts', async (c) => {
    const body = NewDraft.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'expected { title: string }' }, 400);
    return c.json(CreatedDraft.parse({ slug: await uc.createDraft(body.data.title) }), 201);
  });

  api.get('/api/posts/:slug', async (c) => c.json(Post.parse(await uc.openPost(c.req.param('slug')))));

  api.put('/api/posts/:slug', async (c) => {
    const body = SavePost.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'expected { text: string, base: string }' }, 400);
    await uc.savePost(c.req.param('slug'), body.data.text, body.data.base);
    return c.body(null, 204);
  });

  api.delete('/api/posts/:slug', async (c) => {
    await uc.deleteDraft(c.req.param('slug'));
    return c.body(null, 204);
  });

  const threads = (list: Threads['threads']) => Threads.parse({ threads: list });

  api.get('/api/posts/:slug/threads', async (c) => c.json(threads(await uc.listThreads(c.req.param('slug')))));

  api.post('/api/posts/:slug/threads', async (c) => {
    const body = NewComment.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'expected { anchor?: { quote, line }, text }' }, 400);
    const slug = c.req.param('slug');
    const added = await uc.addComment(slug, body.data);
    void uc.conversation.ask(slug, added.id);
    return c.json(threads(added.threads));
  });

  api.post('/api/posts/:slug/threads/:id/replies', async (c) => {
    const body = NewReply.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'expected { text }' }, 400);
    const [slug, id] = [c.req.param('slug'), c.req.param('id')];
    const list = await uc.replyToThread(slug, id, body.data.text);
    void uc.conversation.ask(slug, id);
    return c.json(threads(list));
  });

  api.post('/api/posts/:slug/threads/:id/resolve', async (c) =>
    c.json(threads(await uc.resolveThread(c.req.param('slug'), c.req.param('id')))),
  );

  api.post('/api/posts/:slug/suggestions/:id', async (c) => {
    const body = Settle.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "expected { status: 'accepted' | 'rejected', replace? }" }, 400);
    const { status, replace } = body.data;
    return c.json(threads(await uc.settleSuggestion(c.req.param('slug'), c.req.param('id'), status, replace)));
  });

  api.post('/api/posts/:slug/stop', (c) => {
    uc.conversation.stop(c.req.param('slug'));
    return c.body(null, 204);
  });

  // Claude's work and outside edits, as server-sent events.
  api.get('/api/posts/:slug/events', (c) => {
    const slug = c.req.param('slug');
    return events(c, PostEvent, [
      (push) => uc.conversation.subscribe(slug, push),
      (push) => uc.watchPost(slug, (text) => push({ type: 'outside', text })),
      (push) => uc.watchFigures(() => push({ type: 'figures' })),
    ]);
  });

  // The share page, for blog posts and for standalone posts.
  shareRoutes(api, '/api/share', uc.share);
  shareRoutes(api, '/api/standalone', uc.standalone);
  api.get('/api/standalone', async (c) => c.json(Standalones.parse({ posts: await uc.listStandalones() })));
  api.post('/api/standalone', async (c) => {
    const body = StartStandalone.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'expected { thought }' }, 400);
    const { id, threadId } = await uc.startStandalone(body.data.thought);
    void uc.standalone.conversation.ask(id, threadId);
    return c.json(CreatedStandalone.parse({ id }), 201);
  });
  api.post('/api/standalone/:id/link', async (c) => {
    const body = StandaloneLink.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'expected { url } with an http(s) link, or null' }, 400);
    await uc.setStandaloneLink(c.req.param('id'), body.data.url ?? undefined);
    return c.body(null, 204);
  });

  api.get('/api/preview', async (c) => c.json(PreviewInfo.parse({ origin: await uc.previewOrigin() })));

  api.onError((err, c) => {
    if (err instanceof PostChanged) return c.json(SaveConflict.parse({ error: err.message, text: err.text }), 409);
    const status = err instanceof NotFound ? 404 : err instanceof Refused ? 409 : 500;
    return c.json({ error: err.message }, status);
  });

  return api;
}

/** One share page's routes under `base` (eg /api/share/:slug/...). */
function shareRoutes(api: Hono, base: string, uc: ShareUseCases) {
  const threads = (list: Threads['threads']) => Threads.parse({ threads: list });
  api.get(`${base}/:slug`, async (c) => c.json(Share.parse(await uc.openShare(c.req.param('slug')))));
  api.get(`${base}/:slug/preflight`, async (c) => c.json(Preflight.parse({ checks: await uc.preflight(c.req.param('slug')) })));

  api.post(`${base}/:slug/scheduled`, async (c) => {
    const { state, failed } = await uc.checkScheduled(c.req.param('slug'));
    return c.json(ScheduledCheck.parse({ state, failed }));
  });

  const shared = (state: ShareState['state']) => ShareState.parse({ state });
  api.put(`${base}/:slug/:network`, async (c) => {
    const body = SaveSocialPost.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'expected { text?, hashtags?, media? }' }, 400);
    return c.json(shared(await uc.saveSocialPost(c.req.param('slug'), c.req.param('network'), body.data)));
  });
  api.post(`${base}/:slug/:network/copied`, async (c) => {
    const body = Copied.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'expected { text, hashtags? }' }, 400);
    return c.json(shared(await uc.copiedSocialPost(c.req.param('slug'), c.req.param('network'), body.data)));
  });
  api.post(`${base}/:slug/:network/restore`, async (c) => {
    const body = Restore.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'expected { index, current: { text, hashtags? } }' }, 400);
    return c.json(shared(await uc.restoreSocialPost(c.req.param('slug'), c.req.param('network'), body.data.index, body.data.current)));
  });
  api.post(`${base}/:slug/:network/posted`, async (c) => {
    const body = Posted.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'expected { url } with an http(s) link' }, 400);
    return c.json(shared(await uc.markPosted(c.req.param('slug'), c.req.param('network'), body.data.url)));
  });
  api.delete(`${base}/:slug/:network/posted`, async (c) => c.json(shared(await uc.unmarkPosted(c.req.param('slug'), c.req.param('network')))));
  api.post(`${base}/:slug/:network/schedule`, async (c) => {
    const body = Schedule.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'expected { at } as an ISO date and time with its offset' }, 400);
    return c.json(shared(await uc.schedulePost(c.req.param('slug'), c.req.param('network'), new Date(body.data.at))));
  });
  api.delete(`${base}/:slug/:network/schedule`, async (c) => c.json(shared(await uc.unschedulePost(c.req.param('slug'), c.req.param('network')))));
  api.post(`${base}/:slug/:network/reschedule`, async (c) => {
    const body = Schedule.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'expected { at } as an ISO date and time with its offset' }, 400);
    return c.json(shared(await uc.reschedulePost(c.req.param('slug'), c.req.param('network'), new Date(body.data.at))));
  });
  // Claude on the share page: its thread, its work as it happens, and the state when it writes a version.
  api.get(`${base}/:slug/thread`, async (c) => c.json(threads(await uc.conversation.list(c.req.param('slug')))));
  api.post(`${base}/:slug/thread`, async (c) => {
    const body = NewShareMessage.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'expected { text, network?, anchor? }' }, 400);
    const { text, network, anchor } = body.data;
    return c.json(threads((await uc.conversation.send(c.req.param('slug'), text, network ? { network, anchor } : undefined)).threads));
  });
  // Review of one network's draft: replies and resolving in its anchored threads, and Calvin's decision on a suggestion.
  api.post(`${base}/:slug/:network/threads/:id/replies`, async (c) => {
    const body = NewShareReply.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'expected { text }' }, 400);
    const { slug, network, id } = c.req.param();
    const sent = await uc.replyToShareThread(slug, network, id, body.data.text);
    uc.conversation.changed(slug, sent.threads);
    return c.json(threads(sent.threads));
  });
  api.post(`${base}/:slug/:network/threads/:id/resolve`, async (c) => {
    const { slug, network, id } = c.req.param();
    const list = await uc.resolveShareThread(slug, network, id);
    uc.conversation.changed(slug, list);
    return c.json(threads(list));
  });
  api.post(`${base}/:slug/:network/suggestions/:id`, async (c) => {
    const body = DecideShareSuggestion.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'expected { status: "accepted", base, replace? } or { status: "rejected" }' }, 400);
    const { slug, network, id } = c.req.param();
    const { state, threads: list } = await uc.decideShareSuggestion(slug, network, id, body.data);
    // The share state first, then the threads, so the page never shows a settled card beside the old text.
    uc.conversation.publishState(slug, state);
    uc.conversation.changed(slug, list);
    return c.json(ShareReviewResult.parse({ state, threads: list }));
  });
  api.post(`${base}/:slug/stop`, (c) => {
    uc.conversation.stop(c.req.param('slug'));
    return c.body(null, 204);
  });
  api.get(`${base}/:slug/events`, (c) => {
    const slug = c.req.param('slug');
    return events(c, ShareEvent, [
      // Share turns have no tool that writes the post, so no outside edits come from them.
      (push) => uc.conversation.subscribe(slug, (e) => e.type !== 'outside' && push(e)),
      (push) => uc.conversation.subscribeState(slug, (state) => push({ type: 'state', state })),
      // The state as it is now, so a version Claude wrote between the page loading and this stream
      // opening (eg the first draft of a post made from a thought) still reaches the page.
      (push) => {
        uc.openShare(slug).then(
          ({ state }) => push({ type: 'state', state }),
          () => {},
        );
        return () => {};
      },
    ]);
  });
  api.post(`${base}/:slug/:network/link`, async (c) => {
    const body = ChooseLink.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: "expected { kind: 'tagged' | 'short' }" }, 400);
    return c.json(shared(await uc.chooseLink(c.req.param('slug'), c.req.param('network'), body.data.kind)));
  });
  api.post(`${base}/:slug/:network/image`, async (c) => c.json(shared(await uc.renderShareImage(c.req.param('slug'), c.req.param('network')))));
  api.get(`${base}/:slug/:network/image`, async (c) => {
    const [slug, network] = [c.req.param('slug'), c.req.param('network')];
    const png = await uc.shareImage(slug, network);
    const headers: Record<string, string> = { 'content-type': 'image/png', 'cache-control': 'no-store' };
    if (c.req.query('download')) headers['content-disposition'] = `attachment; filename="${slug}-${network}.png"`;
    return c.body(new Uint8Array(png), 200, headers);
  });

}
