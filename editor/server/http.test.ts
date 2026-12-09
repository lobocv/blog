import { blogSubjects, standaloneSubjects } from '../app/social/share-post.ts';
import { listStandalones, setStandaloneLink, startStandalone } from '../app/social/standalone.ts';
import { describe, expect, it } from 'vitest';
import { deleteDraft } from '../app/delete-draft.ts';
import { createDraft } from '../app/create-draft.ts';
import { addIdea, listIdeas, removeIdea } from '../app/ideas.ts';
import { listPosts } from '../app/list-posts.ts';
import { openPost } from '../app/open-post.ts';
import { savePost } from '../app/save-post.ts';
import { scopeIdea } from '../app/scope-idea.ts';
import { addThought, listThoughts, moveThoughtToIdeas, removeThought } from '../app/social/thoughts.ts';
import { chooseLink } from '../app/social/choose-link.ts';
import { FakeAgent, FakeClock, FakeLiveChecker, FakeRenderer, FakeScheduler, MemoryIdeasFile, MemorySocialStore, MemoryShortLinks, MemoryPostLibrary, MemoryShareStore, MemoryThreadStore, MemoryVoiceLog } from '../app/testing/fakes.ts';
import { markPosted, unmarkPosted } from '../app/social/mark-posted.ts';
import { checkScheduled, reschedulePost, schedulePost, unschedulePost } from '../app/social/schedule-post.ts';
import { listScheduled, upcoming } from '../app/social/schedule-list.ts';
import { openShare, preflight } from '../app/social/open-share.ts';
import { copiedSocialPost, restoreSocialPost, saveSocialPost } from '../app/social/save-social-post.ts';
import { renderShareImage, shareImage } from '../app/social/render-share-image.ts';
import { createShareConversation } from '../app/social/share-conversation.ts';
import { decideShareSuggestion, replyToShareThread, resolveShareThread } from '../app/social/share-review.ts';
import { settleSuggestion } from '../app/suggestions.ts';
import { addComment, listThreads, replyToThread, resolveThread } from '../app/threads.ts';
import { watchPost } from '../app/watch-post.ts';
import type { ConversationEvent } from '../app/conversation.ts';
import { createApi, type ShareUseCases, type UseCases } from './http.ts';

const draft = '---\ntitle: A draft\ndraft: true\n---\none two';

function setup() {
  const lib = new MemoryPostLibrary({ a: draft, live: '---\ndraft: false\n---\n' });
  const ideasFile = new MemoryIdeasFile('## Ideas\n\n- 2026-11-21: Old\n');
  const thoughtsFile = new MemoryIdeasFile('## Thoughts\n\n- 2026-11-22: A thought\n');
  const deps = { library: lib, subjects: blogSubjects(lib), threads: new MemoryThreadStore(), clock: new FakeClock(), share: new MemoryShareStore(), links: new MemoryShortLinks(), voice: new MemoryVoiceLog() };
  const shareThreads = new MemoryThreadStore();
  const social = new MemorySocialStore();
  const standaloneDeps = { ...deps, subjects: standaloneSubjects(social), social, share: new MemoryShareStore(), threads: new MemoryThreadStore(), surface: 'social' as const };
  const checker = new FakeLiveChecker({ 'https://www.lobocv.com/posts/live/': [{ ok: false, message: 'og:image: missing' }] });
  const scheduler = new FakeScheduler();
  const asked: [string, string][] = [];
  const listeners = new Set<(e: ConversationEvent) => void>();
  const conversation = {
    ask: async (slug: string, id: string) => void asked.push([slug, id]),
    stop: () => {},
    changed: () => {},
    subscribe: (_: string, l: (e: ConversationEvent) => void) => (listeners.add(l), () => listeners.delete(l)),
  };
  // One share page's use cases, as main.ts wires them for blog posts and for standalone posts.
  const sharePage = (d: typeof deps & { surface?: 'share' | 'social' }): ShareUseCases => {
    const shareConversation = createShareConversation({ ...d, agent: new FakeAgent(['On it.']) });
    return {
    openShare: openShare(d),
    preflight: preflight({ ...d, checker }),
    chooseLink: chooseLink({ ...d, randomBytes: (n) => new Uint8Array(n) }),
    saveSocialPost: saveSocialPost(d),
    copiedSocialPost: copiedSocialPost(d),
    restoreSocialPost: restoreSocialPost(d),
    markPosted: markPosted(d),
    unmarkPosted: unmarkPosted(d),
    schedulePost: schedulePost({ ...d, checker, scheduler }),
    unschedulePost: unschedulePost({ ...d, scheduler }),
    reschedulePost: reschedulePost({ ...d, checker, scheduler }),
    checkScheduled: checkScheduled({ ...d, scheduler }),
    renderShareImage: renderShareImage({ ...d, renderer: new FakeRenderer(), origin: async () => 'http://127.0.0.1:4402' }),
    shareImage: shareImage(d),
    replyToShareThread: replyToShareThread({ ...d, ask: shareConversation.ask }),
    resolveShareThread: resolveShareThread(d),
    decideShareSuggestion: decideShareSuggestion(d),
    conversation: shareConversation,
    };
  };
  const uc: UseCases = {
    conversation,
    listPosts: listPosts(lib),
    createDraft: createDraft(lib, deps.clock),
    listIdeas: listIdeas(ideasFile),
    addIdea: addIdea(ideasFile, deps.clock),
    removeIdea: removeIdea(ideasFile),
    scopeIdea: scopeIdea({ ...deps, ideas: ideasFile }),
    listThoughts: listThoughts(thoughtsFile),
    addThought: addThought(thoughtsFile, deps.clock),
    removeThought: removeThought(thoughtsFile),
    moveThoughtToIdeas: moveThoughtToIdeas({ thoughts: thoughtsFile, ideas: ideasFile, clock: deps.clock }),
    openPost: openPost(lib),
    savePost: savePost(lib, deps.threads),
    deleteDraft: deleteDraft(lib),
    listThreads: listThreads(deps),
    addComment: addComment(deps),
    replyToThread: replyToThread(deps),
    resolveThread: resolveThread(deps),
    settleSuggestion: settleSuggestion(deps),
    watchPost: watchPost(lib),
    previewOrigin: async () => 'http://127.0.0.1:4402',
    watchFigures: () => () => {},
    share: sharePage({ ...deps, threads: shareThreads }),
    standalone: sharePage(standaloneDeps),
    listStandalones: listStandalones(standaloneDeps),
    startStandalone: startStandalone({ ...standaloneDeps, thoughts: thoughtsFile }),
    setStandaloneLink: setStandaloneLink({ ...standaloneDeps, checker }),
    upcoming: upcoming([listScheduled({ ...deps, kind: 'share', check: checkScheduled({ ...deps, scheduler }) })]),
  };
  return { lib, uc, asked, listeners, share: deps.share, shareThreads, standaloneDeps, thoughtsFile, api: createApi(uc) };
}

const put = (body: unknown) => ({ method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });

describe('editor API', () => {
  it('starts a draft, and refuses a title already taken', async () => {
    const { api, lib } = setup();
    const post = (title: string) => api.request('/api/posts', { method: 'POST', body: JSON.stringify({ title }), headers: { 'content-type': 'application/json' } });
    const res = await post('New idea');
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ slug: 'new_idea' });
    expect((await lib.read('new_idea'))?.text).toContain('draft: true');
    expect((await post('New idea')).status).toBe(409);
  });

  it('starts a draft from an idea and asks Claude to run /scope in its page thread', async () => {
    const { api, lib, asked } = setup();
    const send = (body: unknown) => api.request('/api/ideas/scope', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
    const res = await send({ idea: { date: '2026-11-21', text: 'Old' }, title: 'Old idea' });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ slug: 'old_idea' });
    expect(await lib.read('old_idea')).toBeDefined();
    expect(asked).toEqual([['old_idea', 'page']]);
    expect((await send({ title: 'No idea' })).status).toBe(400);
  });

  it('lists, adds and removes thoughts, and moves one to the ideas', async () => {
    const { api } = setup();
    const send = (path: string, method: string, body: unknown) => api.request(path, { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
    expect(await (await api.request('/api/thoughts')).json()).toEqual({ thoughts: [{ date: '2026-11-22', text: 'A thought' }] });
    const added = await send('/api/thoughts', 'POST', { text: 'New' });
    expect(added.status).toBe(201);
    expect((await added.json()).thoughts.map((t: { text: string }) => t.text)).toEqual(['New', 'A thought']);
    expect(await (await send('/api/thoughts/to-ideas', 'POST', { date: '2026-11-22', text: 'A thought' })).json()).toEqual({ thoughts: [{ date: '2026-11-25', text: 'New' }] });
    expect((await (await api.request('/api/ideas')).json()).ideas.map((i: { text: string }) => i.text)).toEqual(['A thought', 'Old']);
    expect(await (await send('/api/thoughts', 'DELETE', { date: '2026-11-25', text: 'New' })).json()).toEqual({ thoughts: [] });
    expect((await send('/api/thoughts', 'POST', { text: ' ' })).status).toBe(409);
  });

  it('lists, adds and removes ideas', async () => {
    const { api } = setup();
    const send = (method: string, body: unknown) => api.request('/api/ideas', { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
    expect(await (await api.request('/api/ideas')).json()).toEqual({ ideas: [{ date: '2026-11-21', text: 'Old' }] });
    const added = await send('POST', { text: 'New' });
    expect(added.status).toBe(201);
    expect((await added.json()).ideas.map((i: { text: string }) => i.text)).toEqual(['New', 'Old']);
    expect(await (await send('DELETE', { date: '2026-11-21', text: 'Old' })).json()).toEqual({ ideas: [{ date: '2026-11-25', text: 'New' }] });
    expect((await send('POST', { text: ' ' })).status).toBe(409);
  });

  it('lists posts', async () => {
    const res = await setup().api.request('/api/posts');
    expect((await res.json()).posts[0]).toEqual({ slug: 'a', title: 'A draft', draft: true, words: 2, minutes: 1, modified: '1970-01-01T00:00:00.000Z' });
  });

  it('adds, replies to and resolves threads', async () => {
    const { api } = setup();
    const post = (path: string, body?: unknown) =>
      api.request(path, { method: 'POST', body: JSON.stringify(body ?? {}), headers: { 'content-type': 'application/json' } });
    await post('/api/posts/a/threads', { anchor: { quote: 'one', line: 5 }, text: 'why?' });
    await post('/api/posts/a/threads/t1/replies', { text: 'because' });
    await post('/api/posts/a/threads/t1/resolve');
    const { threads } = await (await api.request('/api/posts/a/threads')).json();
    expect(threads).toMatchObject([{ id: 't1', resolved: true, messages: [{ text: 'why?' }, { text: 'because' }] }]);
    expect((await post('/api/posts/a/threads', { text: '' })).status).toBe(400);
    expect((await post('/api/posts/a/threads/nope/resolve')).status).toBe(404);
  });

  it("passes Calvin's comments and replies on to Claude", async () => {
    const { api, asked } = setup();
    const post = (path: string, body: unknown) =>
      api.request(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
    await post('/api/posts/a/threads', { anchor: { quote: 'one', line: 5 }, text: 'why?' });
    await post('/api/posts/a/threads/t1/replies', { text: 'and?' });
    await post('/api/posts/a/threads', { text: 'overall?' });
    expect(asked).toEqual([
      ['a', 't1'],
      ['a', 't1'],
      ['a', 'page'],
    ]);
  });

  it("streams Claude's events", async () => {
    const { api, listeners } = setup();
    const res = await api.request('/api/posts/a/events');
    const reader = res.body!.getReader();
    await new Promise((r) => setTimeout(r, 0));
    for (const l of listeners) l({ type: 'working', threadId: 't1', text: 'Hi' });
    expect(new TextDecoder().decode((await reader.read()).value)).toBe(': open\n\n');
    const chunk = new TextDecoder().decode((await reader.read()).value);
    expect(chunk).toBe('data: {"type":"working","threadId":"t1","text":"Hi"}\n\n');
    await reader.cancel();
  });

  it('streams edits made outside the editor', async () => {
    const { api, lib } = setup();
    const res = await api.request('/api/posts/a/events');
    const reader = res.body!.getReader();
    await new Promise((r) => setTimeout(r, 0));
    lib.editOutside('a', 'changed');
    await reader.read(); // ': open'
    const chunk = new TextDecoder().decode((await reader.read()).value);
    expect(chunk).toBe('data: {"type":"outside","text":"changed"}\n\n');
    await reader.cancel();
  });

  it('returns the preview origin once Astro answers', async () => {
    const res = await setup().api.request('/api/preview');
    expect(await res.json()).toEqual({ origin: 'http://127.0.0.1:4402' });
  });

  it('returns a post', async () => {
    const res = await setup().api.request('/api/posts/a');
    expect(await res.json()).toEqual({ slug: 'a', name: 'src/content/articles/a/index.mdx', text: draft });
  });

  it('saves a post', async () => {
    const { api, lib } = setup();
    const text = '---\ntitle: A draft\ndraft: true\n---\nnew';
    const res = await api.request('/api/posts/a', put({ text, base: draft }));
    expect(res.status).toBe(204);
    expect(lib.writes).toEqual([['a', text]]);
  });

  it('refuses a save the file has moved past', async () => {
    const { api, lib } = setup();
    const res = await api.request('/api/posts/a', put({ text: `${draft} mine`, base: 'stale' }));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'The post changed outside the editor since it was last saved.', text: draft });
    expect(lib.writes).toEqual([]);
  });

  it('rejects a save without text', async () => {
    const { api, lib } = setup();
    expect((await api.request('/api/posts/a', put({ txt: 'x' }))).status).toBe(400);
    expect(lib.writes).toEqual([]);
  });

  it('deletes a draft', async () => {
    const { api, lib } = setup();
    expect((await api.request('/api/posts/a', { method: 'DELETE' })).status).toBe(204);
    expect(lib.removed).toEqual(['a']);
  });

  it.each([
    ['GET', '/api/posts/missing', 404],
    ['GET', '/api/posts/..%2Fa', 404],
    ['DELETE', '/api/posts/live', 409],
    ['DELETE', '/api/posts/missing', 404],
  ])('%s %s is %i with a message', async (method, path, status) => {
    const res = await setup().api.request(path, { method });
    expect(res.status).toBe(status);
    expect((await res.json()).error).toBeTruthy();
  });

  describe('share page', () => {
    const send = (method: string, body?: unknown) => ({ method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json' } });

    it('opens a published post, and refuses a draft', async () => {
      const { api } = setup();
      const res = await api.request('/api/share/live');
      expect(await res.json()).toMatchObject({ post: { key: 'live', postUrl: 'https://www.lobocv.com/posts/live/' }, state: { networks: { linkedin: { text: '' } } } });
      expect((await api.request('/api/share/a')).status).toBe(409);
      expect((await api.request('/api/share/missing')).status).toBe(404);
    });

    it('starts a standalone post from a thought, lists it, and serves its share page at /api/standalone', async () => {
      const { api, thoughtsFile, standaloneDeps } = setup();
      const started = await api.request('/api/standalone', send('POST', { thought: { date: '2026-11-22', text: 'A thought' } }));
      expect(started.status).toBe(201);
      const { id } = await started.json();
      expect(id).toBe('2026-11-25-a-thought');
      expect(thoughtsFile.text).not.toContain('A thought');
      expect(await (await api.request('/api/standalone')).json()).toEqual({ posts: [{ id, title: 'A thought', written: 0, posted: 0 }] });
      const opened = await (await api.request(`/api/standalone/${id}`)).json();
      expect(opened.post).toEqual({ key: id, title: 'A thought', summary: '', categories: [], figures: [], source: { kind: 'thought', text: 'A thought' } });
      expect(await (await api.request(`/api/standalone/${id}/preflight`)).json()).toEqual({ checks: [] });
      const saved = await api.request(`/api/standalone/${id}/linkedin`, send('PUT', { text: 'Thought, posted.' }));
      expect((await saved.json()).state.networks.linkedin.text).toBe('Thought, posted.');
      expect(standaloneDeps.share.texts.get(id)?.linkedin).toBe('Thought, posted.');
      expect((await api.request(`/api/standalone/${id}/linkedin/link`, send('POST', { kind: 'short' }))).status).toBe(409);
      expect((await api.request('/api/standalone/nope')).status).toBe(404);
      // Linking it to a page makes it a link post; null makes it text only again.
      expect((await api.request(`/api/standalone/${id}/link`, send('POST', { url: 'ftp://x' }))).status).toBe(400);
      expect((await api.request(`/api/standalone/${id}/link`, send('POST', { url: 'https://trellis.technology/' }))).status).toBe(204);
      expect((await (await api.request(`/api/standalone/${id}`)).json()).post.postUrl).toBe('https://trellis.technology/');
      expect(standaloneDeps.share.texts.get(id)?.linkedin).toContain('https://trellis.technology/?utm_source=linkedin');
      expect((await api.request(`/api/standalone/${id}/link`, send('POST', { url: null }))).status).toBe(204);
      expect((await (await api.request(`/api/standalone/${id}`)).json()).post.postUrl).toBeUndefined();
      expect((await api.request('/api/standalone', send('POST', { thought: { text: 'Gone' } }))).status).toBe(409);
    });

    it('runs pre-flight on its own route', async () => {
      expect(await (await setup().api.request('/api/share/live/preflight')).json()).toEqual({ checks: [{ ok: false, message: 'og:image: missing' }] });
    });

    it('saves, copies, restores and marks posted', async () => {
      const { api, share } = setup();
      const state = async (res: Response) => (await res.json()).state.networks.linkedin;
      expect(await state(await api.request('/api/share/live/linkedin', send('PUT', { text: 'One.' })))).toMatchObject({ text: 'One.' });
      expect(share.texts.get('live')?.linkedin).toMatch(/^One\./);
      expect(await state(await api.request('/api/share/live/linkedin/copied', send('POST', { text: 'Two.' })))).toMatchObject({ status: 'ready', versions: [{ text: 'Two.' }] });
      expect(await state(await api.request('/api/share/live/linkedin/restore', send('POST', { index: 0, current: { text: 'Three.' } })))).toMatchObject({ text: 'Two.' });
      expect(await state(await api.request('/api/share/live/linkedin/posted', send('POST', { url: 'https://www.linkedin.com/feed/update/1/' })))).toMatchObject({ status: 'posted' });
      expect(await state(await api.request('/api/share/live/linkedin/posted', send('DELETE')))).toMatchObject({ status: 'ready' });
    });

    it('replies to, resolves and decides a suggestion through the share review routes', async () => {
      const { api, shareThreads } = setup();
      const base = 'The hook.';
      await api.request('/api/share/live/linkedin', send('PUT', { text: base }));
      const thread = {
        id: 'thread-1',
        network: 'linkedin',
        anchor: { quote: 'hook', line: 1 },
        resolved: false,
        messages: [
          { author: 'calvin' as const, text: 'Can this be stronger?', at: '2026-11-25T00:00:00Z' },
          { author: 'claude' as const, text: 'More direct.', at: '2026-11-25T00:00:01Z', suggestion: { id: 'suggestion-1', find: 'hook', replace: 'strong hook', line: 1, status: 'open' as const } },
        ],
      };
      await shareThreads.update('live', () => [thread]);

      const decided = await api.request('/api/share/live/linkedin/suggestions/suggestion-1', send('POST', { status: 'accepted', base }));
      expect(decided.status).toBe(200);
      expect(await decided.json()).toMatchObject({
        state: { networks: { linkedin: { text: 'The strong hook.' } } },
        threads: [
          {
            id: 'thread-1',
            anchor: { quote: 'strong hook', line: 1 },
            messages: [
              { author: 'calvin', text: 'Can this be stronger?', at: '2026-11-25T00:00:00Z' },
              { author: 'claude', text: 'More direct.', at: '2026-11-25T00:00:01Z', suggestion: { id: 'suggestion-1', find: 'hook', replace: 'strong hook', line: 1, status: 'accepted' } },
            ],
          },
        ],
      });

      const replied = await api.request('/api/share/live/linkedin/threads/thread-1/replies', send('POST', { text: 'Keep that.' }));
      expect(replied.status).toBe(200);
      expect((await replied.json()).threads[0].messages.at(-1).text).toBe('Keep that.');

      const resolved = await api.request('/api/share/live/linkedin/threads/thread-1/resolve', send('POST', {}));
      expect(resolved.status).toBe(200);
      expect((await resolved.json()).threads[0].resolved).toBe(true);
    });

    it('schedules a network post and rejects a malformed time', async () => {
      const { api } = setup();
      await api.request('/api/share/live/linkedin', send('PUT', { text: 'Scheduled copy.', media: { kind: 'link-card' } }));
      const path = '/api/share/live/linkedin/schedule';
      const scheduled = await api.request(path, send('POST', { at: '2026-11-26T09:00:00-05:00' }));
      expect((await scheduled.json()).state.networks.linkedin).toMatchObject({ status: 'scheduled', scheduled: { id: 'buffer-1' } });
      expect((await api.request(path, send('POST', { at: 'tomorrow' }))).status).toBe(400);
      expect(await (await api.request(path, send('DELETE'))).json()).toMatchObject({ state: { networks: { linkedin: { status: 'ready' } } } });
    });

    it('moves a scheduled post to a new time and rejects a malformed one', async () => {
      const { api } = setup();
      await api.request('/api/share/live/linkedin', send('PUT', { text: 'Scheduled copy.', media: { kind: 'link-card' } }));
      await api.request('/api/share/live/linkedin/schedule', send('POST', { at: '2026-11-26T09:00:00-05:00' }));
      const path = '/api/share/live/linkedin/reschedule';
      const moved = await api.request(path, send('POST', { at: '2026-11-27T12:30:00-05:00' }));
      expect((await moved.json()).state.networks.linkedin).toMatchObject({ status: 'scheduled', scheduled: { at: '2026-11-27T17:30:00.000Z' } });
      expect((await api.request(path, send('POST', { at: 'tomorrow' }))).status).toBe(400);
    });

    it('answers POST /api/schedule/check with every scheduled post', async () => {
      const { api } = setup();
      await api.request('/api/share/live/linkedin', send('PUT', { text: 'Scheduled copy.', media: { kind: 'link-card' } }));
      await api.request('/api/share/live/linkedin/schedule', send('POST', { at: '2026-11-26T09:00:00-05:00' }));
      expect(await (await api.request('/api/schedule/check', send('POST', {}))).json()).toMatchObject({
        posts: [{ kind: 'share', key: 'live', network: 'linkedin', label: 'LinkedIn', at: '2026-11-26T14:00:00.000Z' }],
        failed: [],
      });
    });

    it('renders the image, serves it, and offers it as a download', async () => {
      const { api } = setup();
      expect((await api.request('/api/share/live/linkedin/image')).status).toBe(404);
      const rendered = await api.request('/api/share/live/linkedin/image', send('POST', {}));
      expect((await rendered.json()).state.networks.linkedin.rendered).toMatchObject({ shape: 'landscape', width: 1200, height: 628 });
      const png = await api.request('/api/share/live/linkedin/image');
      expect(png.headers.get('content-type')).toBe('image/png');
      expect((await png.arrayBuffer()).byteLength).toBe(24);
      const saved = await api.request('/api/share/live/linkedin/image?download=1');
      expect(saved.headers.get('content-disposition')).toBe('attachment; filename="live-linkedin.png"');
    });

    it('switches to a short link and back', async () => {
      const { api } = setup();
      const short = await api.request('/api/share/live/linkedin/link', send('POST', { kind: 'short' }));
      expect((await short.json()).state.networks.linkedin.link).toEqual({ kind: 'short', code: 'aaaaaa' });
      const tagged = await api.request('/api/share/live/linkedin/link', send('POST', { kind: 'tagged' }));
      expect((await tagged.json()).state.networks.linkedin.link).toEqual({ kind: 'tagged', code: 'aaaaaa' });
      expect((await api.request('/api/share/live/linkedin/link', send('POST', { kind: 'long' }))).status).toBe(400);
    });

    it('saves an image choice', async () => {
      const { api } = setup();
      const res = await api.request('/api/share/live/linkedin', send('PUT', { media: { kind: 'image', figure: { kind: 'component', source: 'src/components/post/T.astro' }, theme: 'night', alt: 'A tree.' } }));
      expect((await res.json()).state.networks.linkedin.media).toEqual({ kind: 'image', figure: { kind: 'component', source: 'src/components/post/T.astro' }, theme: 'night', alt: 'A tree.' });
    });

    it('passes a message to Claude in the share thread, and streams its reply and new state', async () => {
      const { api, uc } = setup();
      const res = await api.request('/api/share/live/events');
      const reader = res.body!.getReader();
      await reader.read(); // ': open'
      const sent = await api.request('/api/share/live/thread', send('POST', { text: 'Draft the LinkedIn post.' }));
      expect((await sent.json()).threads[0].messages[0]).toMatchObject({ author: 'calvin', text: 'Draft the LinkedIn post.' });
      const seen: string[] = [];
      while (!seen.includes('idle')) {
        for (const line of new TextDecoder().decode((await reader.read()).value).split('\n')) {
          if (line.startsWith('data: ')) seen.push(JSON.parse(line.slice(6)).type);
        }
      }
      expect(seen).toContain('threads');
      const thread = await (await api.request('/api/share/live/thread')).json();
      expect(thread.threads[0].messages.map((m: { text: string }) => m.text)).toEqual(['Draft the LinkedIn post.', 'On it.']);
      expect((await api.request('/api/share/live/thread', send('POST', { text: '' }))).status).toBe(400);
      expect((await api.request('/api/share/a/thread', send('POST', { text: 'hi' }))).status).toBe(409);
      expect((await api.request('/api/share/live/stop', send('POST', {}))).status).toBe(204);
      await reader.cancel();
      void uc;
    });

    it.each([
      ['PUT', '/api/share/live/linkedin', { text: 1 }, 400],
      ['PUT', '/api/share/live/linkedin', { media: { kind: 'video' } }, 400],
      ['PUT', '/api/share/live/linkedin', { media: { kind: 'image', theme: 'dusk' } }, 400],
      ['PUT', '/api/share/live/nope', { text: 'x' }, 404],
      ['PUT', '/api/share/a/linkedin', { text: 'x' }, 409],
      ['POST', '/api/share/live/linkedin/posted', { url: 'javascript:alert(1)' }, 400],
      ['POST', '/api/share/live/linkedin/restore', { index: -1, current: { text: '' } }, 400],
    ])('%s %s %j is %i', async (method, path, body, status) => {
      expect((await setup().api.request(path, send(method, body))).status).toBe(status);
    });
  });

  it('reports a failed save', async () => {
    const failing: UseCases = {
      ...setup().uc,
      savePost: async () => {
        throw new Error('disk full');
      },
    };
    const res = await createApi(failing).request('/api/posts/x', put({ text: 'new', base: 'old' }));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'disk full' });
  });
});
