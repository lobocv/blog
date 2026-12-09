import type { FileChanged } from './autosave.ts';
import {
  type Copied,
  CreatedDraft,
  Failure,
  Ideas,
  type NewIdea,
  type NewDraft,
  type NewComment,
  type NewReply,
  type NewShareMessage,
  type ChooseLink,
  Post,
  PostList,
  type Posted,
  Preflight,
  PreviewInfo,
  type Restore,
  routes,
  SaveConflict,
  type ShareKind,
  shareRoutes,
  Standalones,
  type StandaloneLink,
  type StartStandalone,
  CreatedStandalone,
  type SavePost,
  type SaveSocialPost,
  type ScopeIdea,
  Thoughts,
  Upcoming,
  type Settle,
  Share,
  ScheduledCheck,
  ShareState,
  Threads,
} from '../protocol.ts';

async function failure(res: Response, fallback: string): Promise<Error> {
  const body = Failure.safeParse(await res.json().catch(() => null));
  return new Error(body.success ? body.data.error : `${fallback} (${res.status})`);
}

export async function loadPosts(): Promise<PostList['posts']> {
  const res = await fetch(routes.posts);
  if (!res.ok) throw await failure(res, "Couldn't list the posts");
  return PostList.parse(await res.json()).posts;
}

export async function loadPost(slug: string): Promise<Post> {
  const res = await fetch(routes.post(slug));
  if (!res.ok) throw await failure(res, "Couldn't open the post");
  return Post.parse(await res.json());
}

/** Saves `text` over `base`. When the file no longer holds `base`, saves nothing and returns what it holds. */
export async function savePost(slug: string, text: string, base: string): Promise<FileChanged | void> {
  const body = JSON.stringify({ text, base } satisfies SavePost);
  const res = await fetch(routes.post(slug), {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body,
    // Lets a save started as the window closes finish. Browsers cap keepalive bodies at 64 KB.
    keepalive: body.length < 60_000,
  });
  if (res.status === 409) {
    const changed = SaveConflict.safeParse(await res.clone().json().catch(() => null));
    if (changed.success) return { fileText: changed.data.text };
  }
  if (!res.ok) throw await failure(res, 'Save failed');
}

export async function loadIdeas(): Promise<Ideas['ideas']> {
  const res = await fetch(routes.ideas);
  if (!res.ok) throw await failure(res, "Couldn't read the ideas");
  return Ideas.parse(await res.json()).ideas;
}

async function changeIdeas(method: 'POST' | 'DELETE', body: unknown, fallback: string): Promise<Ideas['ideas']> {
  const res = await fetch(routes.ideas, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw await failure(res, fallback);
  return Ideas.parse(await res.json()).ideas;
}

export const addIdea = (text: string) => changeIdeas('POST', { text } satisfies NewIdea, "Couldn't add the idea");
export const removeIdea = (idea: Ideas['ideas'][number]) => changeIdeas('DELETE', idea, "Couldn't remove the idea");

/** Asks Buffer about every scheduled post (recording the ones it sent), then lists what's still waiting. */
export async function checkSchedule(): Promise<Upcoming> {
  const res = await fetch(routes.schedule, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  if (!res.ok) throw await failure(res, "Couldn't check the schedule");
  return Upcoming.parse(await res.json());
}

export async function loadThoughts(): Promise<Thoughts['thoughts']> {
  const res = await fetch(routes.thoughts);
  if (!res.ok) throw await failure(res, "Couldn't read the thoughts");
  return Thoughts.parse(await res.json()).thoughts;
}

async function changeThoughts(path: string, method: 'POST' | 'DELETE', body: unknown, fallback: string): Promise<Thoughts['thoughts']> {
  const res = await fetch(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw await failure(res, fallback);
  return Thoughts.parse(await res.json()).thoughts;
}

type Thought = Thoughts['thoughts'][number];
export const addThought = (text: string) => changeThoughts(routes.thoughts, 'POST', { text } satisfies NewIdea, "Couldn't add the thought");
export const removeThought = (t: Thought) => changeThoughts(routes.thoughts, 'DELETE', t, "Couldn't remove the thought");
export const moveThoughtToIdeas = (t: Thought) => changeThoughts(routes.thoughtToIdeas, 'POST', t, "Couldn't move the thought to the ideas");

/** Starts a draft from an idea with a working title, with /scope running in its page thread. Resolves with its slug. */
export async function scopeIdea(idea: Ideas['ideas'][number], title: string): Promise<string> {
  const body: ScopeIdea = { idea, title };
  const res = await fetch(routes.scopeIdea, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw await failure(res, "Couldn't start the post");
  return CreatedDraft.parse(await res.json()).slug;
}

/** Starts a draft from a title. Resolves with its slug. */
export async function createDraft(title: string): Promise<string> {
  const body: NewDraft = { title };
  const res = await fetch(routes.posts, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw await failure(res, "Couldn't start the draft");
  return CreatedDraft.parse(await res.json()).slug;
}

export async function deleteDraft(slug: string): Promise<void> {
  const res = await fetch(routes.post(slug), { method: 'DELETE' });
  if (!res.ok) throw await failure(res, "Couldn't delete the draft");
}

/** Waits until the preview server is up. */
export async function loadPreviewOrigin(): Promise<string> {
  const res = await fetch(routes.preview);
  if (!res.ok) throw await failure(res, "The preview didn't start");
  return PreviewInfo.parse(await res.json()).origin;
}

async function threadsFrom(res: Response, fallback: string): Promise<Threads['threads']> {
  if (!res.ok) throw await failure(res, fallback);
  return Threads.parse(await res.json()).threads;
}

const postJson = (url: string, body: unknown) =>
  fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export async function loadThreads(slug: string) {
  return threadsFrom(await fetch(routes.threads(slug)), "Couldn't load the threads");
}

export async function addComment(slug: string, comment: NewComment) {
  return threadsFrom(await postJson(routes.threads(slug), comment), "Couldn't add the comment");
}

export async function replyToThread(slug: string, id: string, reply: NewReply) {
  return threadsFrom(await postJson(`${routes.thread(slug, id)}/replies`, reply), "Couldn't send the reply");
}

export async function resolveThread(slug: string, id: string) {
  return threadsFrom(await postJson(`${routes.thread(slug, id)}/resolve`, {}), "Couldn't resolve the thread");
}

export async function stopClaude(slug: string) {
  await fetch(routes.stop(slug), { method: 'POST' });
}

export async function settleSuggestion(slug: string, id: string, settle: Settle) {
  return threadsFrom(await postJson(routes.suggestion(slug, id), settle), "Couldn't save the suggestion");
}

// The share page, for a published blog post (kind 'share') or a standalone post ('standalone').

async function shareState(res: Response, fallback: string): Promise<ShareState['state']> {
  if (!res.ok) throw await failure(res, fallback);
  return ShareState.parse(await res.json()).state;
}

const json = (method: string, body?: unknown) => ({ method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });

/** The share page's calls for one kind of post, by its key (a slug, or a standalone post's id). */
export function shareApi(kind: ShareKind) {
  const r = shareRoutes(kind);
  return {
    routes: r,
    async load(key: string): Promise<Share> {
      const res = await fetch(r.share(key));
      if (!res.ok) throw await failure(res, "Couldn't open the share page");
      return Share.parse(await res.json());
    },
    async preflight(key: string): Promise<Preflight['checks']> {
      const res = await fetch(r.preflight(key));
      if (!res.ok) throw await failure(res, "Couldn't check the live page");
      return Preflight.parse(await res.json()).checks;
    },
    async checkScheduled(key: string): Promise<ScheduledCheck> {
      const res = await fetch(r.scheduled(key), json('POST', {}));
      if (!res.ok) throw await failure(res, "Couldn't check Buffer");
      return ScheduledCheck.parse(await res.json());
    },
    /** Saves Calvin's edit. When the saved text has moved past `change.baseText`, saves nothing and returns the saved text. */
    save: async (key: string, network: string, change: SaveSocialPost): Promise<{ state: ShareState['state'] } | { savedText: string }> => {
      const res = await fetch(r.socialPost(key, network), { ...json('PUT', change), keepalive: true });
      if (res.status === 409) {
        const changed = SaveConflict.safeParse(await res.clone().json().catch(() => null));
        if (changed.success) return { savedText: changed.data.text };
      }
      return { state: await shareState(res, 'Save failed') };
    },
    copied: async (key: string, network: string, copied: Copied) =>
      shareState(await fetch(`${r.socialPost(key, network)}/copied`, json('POST', copied)), "Couldn't keep the copied version"),
    restore: async (key: string, network: string, restore: Restore) =>
      shareState(await fetch(`${r.socialPost(key, network)}/restore`, json('POST', restore)), "Couldn't restore that version"),
    markPosted: async (key: string, network: string, posted: Posted) =>
      shareState(await fetch(`${r.socialPost(key, network)}/posted`, json('POST', posted)), "Couldn't mark it posted"),
    unmarkPosted: async (key: string, network: string) => shareState(await fetch(`${r.socialPost(key, network)}/posted`, json('DELETE')), "Couldn't undo posted"),
    schedule: async (key: string, network: string, at: { at: string }) => shareState(await fetch(r.schedule(key, network), json('POST', at)), "Couldn't schedule it"),
    unschedule: async (key: string, network: string) => shareState(await fetch(r.schedule(key, network), json('DELETE')), "Couldn't unschedule it"),
    reschedule: async (key: string, network: string, at: { at: string }) => shareState(await fetch(r.reschedule(key, network), json('POST', at)), "Couldn't move it"),
    /** Renders the network's image again from its current choices. */
    renderImage: async (key: string, network: string) => shareState(await fetch(r.socialImage(key, network), json('POST', {})), "Couldn't render the image"),
    /** The share thread: Calvin's messages to Claude on the share page, and its replies. */
    thread: async (key: string) => threadsFrom(await fetch(r.shareThread(key)), "Couldn't load the share thread"),
    send: async (key: string, message: NewShareMessage) => threadsFrom(await postJson(r.shareThread(key), message), "Couldn't send the message"),
    async stop(key: string) {
      await fetch(r.shareStop(key), { method: 'POST' });
    },
    /** Tagged or short link for a network's post. A short link gets its code the first time. */
    chooseLink: async (key: string, network: string, choice: ChooseLink) =>
      shareState(await fetch(`${r.socialPost(key, network)}/link`, json('POST', choice)), "Couldn't change the link"),
  };
}
export type ShareApi = ReturnType<typeof shareApi>;

/** The standalone posts, newest first. */
export async function loadStandalones(): Promise<Standalones['posts']> {
  const res = await fetch(routes.standalones);
  if (!res.ok) throw await failure(res, "Couldn't read the standalone posts");
  return Standalones.parse(await res.json()).posts;
}

/** Makes a standalone post from a thought, with Claude drafting it. Resolves with its id. */
export async function startStandalone(thought: Thoughts['thoughts'][number]): Promise<string> {
  const res = await postJson(routes.standalones, { thought } satisfies StartStandalone);
  if (!res.ok) throw await failure(res, "Couldn't start a post from the thought");
  return CreatedStandalone.parse(await res.json()).id;
}

/** Sets the page a standalone post links to, or clears it (null) so the post is text only. */
export async function setStandaloneLink(id: string, url: StandaloneLink['url']) {
  const res = await postJson(routes.standaloneLink(id), { url } satisfies StandaloneLink);
  if (!res.ok) throw await failure(res, "Couldn't change the link");
}
