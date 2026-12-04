import '@fontsource-variable/inter';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './theme.css';
import { render } from 'preact';
import { useState } from 'preact/hooks';
import {
  addIdea,
  addThought,
  checkSchedule,
  createDraft,
  deleteDraft,
  loadIdeas,
  loadPost,
  loadPosts,
  loadStandalones,
  shareApi,
  startStandalone,
  loadThoughts,
  moveThoughtToIdeas,
  removeIdea,
  removeThought,
  scopeIdea,
} from './api.ts';
import type { Page } from './components/PageTabs.tsx';
import { IdeasView } from './views/IdeasView.tsx';
import { SocialView } from './views/SocialView.tsx';
import { PostsView } from './views/PostsView.tsx';
import { EditorView } from './views/EditorView.tsx';
import { ShareView } from './views/ShareView.tsx';
import { ScheduleView } from './views/ScheduleView.tsx';

// `/` lists the posts (drafts first), `/?post=<slug>` edits a post (`&page` opens its page thread),
// `/?share=<slug>` shares a published post, `/?ideas` lists the ideas, `/?schedule` lists the scheduled social posts, `/?social` the thoughts to turn
// into social posts and the posts made from them, and `/?standalone=<id>` shares one of those. Each is a full page load, so the browser's back button and reload work as expected.
const params = new URLSearchParams(location.search);
const slug = params.get('post');
const sharing = params.get('share');
const standalone = params.get('standalone');
const go = (to?: string) => (location.href = to ? `/?post=${encodeURIComponent(to)}` : '/');
const goShare = (to: string) => (location.href = `/?share=${encodeURIComponent(to)}`);
const goPage = (page: Page) => (location.href = page === 'posts' ? '/' : `/?${page}`);
const app = document.getElementById('app')!;

function Posts({ initial }: { initial: Awaited<ReturnType<typeof loadPosts>> }) {
  const [posts, setPosts] = useState(initial);
  return (
    <PostsView
      posts={posts}
      onOpen={go}
      onShare={goShare}
      onCreate={async (title) => void go(await createDraft(title))}
      onIdeas={() => goPage('ideas')}
      onSocial={() => goPage('social')}
      onSchedule={() => goPage('schedule')}
      onDelete={async (s) => {
        await deleteDraft(s);
        setPosts(await loadPosts());
      }}
    />
  );
}

function Ideas({ initial }: { initial: Awaited<ReturnType<typeof loadIdeas>> }) {
  const [ideas, setIdeas] = useState(initial);
  return (
    <IdeasView
      ideas={ideas}
      onAdd={async (text) => setIdeas(await addIdea(text))}
      onRemove={async (idea) => setIdeas(await removeIdea(idea))}
      onScope={async (idea, title) => void (location.href = `/?post=${encodeURIComponent(await scopeIdea(idea, title))}&page`)}
      onPosts={() => go()}
      onSocial={() => goPage('social')}
      onSchedule={() => goPage('schedule')}
    />
  );
}

const goStandalone = (id: string) => (location.href = `/?standalone=${encodeURIComponent(id)}`);

function Social({ initial, posts }: { initial: Awaited<ReturnType<typeof loadThoughts>>; posts: Awaited<ReturnType<typeof loadStandalones>> }) {
  const [thoughts, setThoughts] = useState(initial);
  return (
    <SocialView
      thoughts={thoughts}
      posts={posts}
      onStart={async (t) => void goStandalone(await startStandalone(t))}
      onOpen={goStandalone}
      onAdd={async (text) => setThoughts(await addThought(text))}
      onRemove={async (t) => setThoughts(await removeThought(t))}
      onToIdeas={async (t) => setThoughts(await moveThoughtToIdeas(t))}
      go={goPage}
    />
  );
}

function Schedule({ initial }: { initial: Awaited<ReturnType<typeof checkSchedule>> }) {
  const [schedule, setSchedule] = useState(initial);
  // Moving or unscheduling reloads the whole list with the Buffer check, even when the change failed.
  const reload = async (change: () => Promise<unknown>) => {
    try {
      await change();
    } finally {
      setSchedule(await checkSchedule());
    }
  };
  return (
    <ScheduleView
      schedule={schedule}
      now={new Date()}
      onOpen={(kind, key) => (location.href = `/?${kind}=${encodeURIComponent(key)}`)}
      onMove={(p, at) => reload(() => shareApi(p.kind).reschedule(p.key, p.network, { at }))}
      onUnschedule={(p) => reload(() => shareApi(p.kind).unschedule(p.key, p.network))}
      go={goPage}
    />
  );
}

try {
  if (params.has('schedule')) {
    document.title = 'Schedule';
    render(<Schedule initial={await checkSchedule()} />, app);
  } else if (params.has('social')) {
    document.title = 'Thoughts';
    const [thoughts, posts] = await Promise.all([loadThoughts(), loadStandalones()]);
    render(<Social initial={thoughts} posts={posts} />, app);
  } else if (params.has('ideas')) {
    document.title = 'Ideas';
    render(<Ideas initial={await loadIdeas()} />, app);
  } else if (slug) {
    const post = await loadPost(slug);
    document.title = post.slug;
    render(<EditorView post={post} openPage={params.has('page')} onPosts={() => go()} onShare={() => goShare(post.slug)} />, app);
  } else if (sharing) {
    const share = await shareApi('share').load(sharing);
    document.title = `Share: ${share.post.title}`;
    render(<ShareView share={share} kind="share" onBack={() => go()} backLabel="Posts" />, app);
  } else if (standalone) {
    const share = await shareApi('standalone').load(standalone);
    document.title = `Share: ${share.post.title}`;
    render(<ShareView share={share} kind="standalone" onBack={() => goPage('social')} backLabel="Thoughts" />, app);
  } else {
    document.title = 'Posts';
    render(<Posts initial={await loadPosts()} />, app);
  }
} catch (err) {
  render(<p class="fatal">{(err as Error).message}</p>, app);
}
