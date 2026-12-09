// Starts the writing editor: `just write` or `node editor/main.ts [--post <slug|path>]`.
// Wires adapters into use cases and starts the servers. No logic of its own.
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { serve } from '@hono/node-server';
import preact from '@preact/preset-vite';
import { createServer } from 'vite';
import { createConversation } from './app/conversation.ts';
import { deleteDraft } from './app/delete-draft.ts';
import { createDraft } from './app/create-draft.ts';
import { addIdea, listIdeas, removeIdea } from './app/ideas.ts';
import { addThought, listThoughts, moveThoughtToIdeas, removeThought } from './app/social/thoughts.ts';
import { listPosts } from './app/list-posts.ts';
import { openPost } from './app/open-post.ts';
import { savePost } from './app/save-post.ts';
import { scopeIdea } from './app/scope-idea.ts';
import { reportReview } from './app/review.ts';
import { settleSuggestion, suggestEdit } from './app/suggestions.ts';
import { writeFirstDraft } from './app/first-draft.ts';
import { addComment, listThreads, replyToThread, resolveThread } from './app/threads.ts';
import { watchPost } from './app/watch-post.ts';
import { markPosted, unmarkPosted } from './app/social/mark-posted.ts';
import { checkScheduled, reschedulePost, schedulePost, unschedulePost } from './app/social/schedule-post.ts';
import { listScheduled, type SubjectKind, upcoming } from './app/social/schedule-list.ts';
import { openShare, preflight } from './app/social/open-share.ts';
import { copiedSocialPost, restoreSocialPost, saveSocialPost } from './app/social/save-social-post.ts';
import { FsShareStore } from './infra/social/fs-share-store.ts';
import { HttpLiveChecker } from './infra/social/live-checker.ts';
import { BufferScheduler } from './infra/social/buffer-scheduler.ts';
import { PlaywrightRenderer } from './infra/social/figure-renderer.ts';
import { renderShareImage, shareImage } from './app/social/render-share-image.ts';
import { createShareConversation } from './app/social/share-conversation.ts';
import { decideShareSuggestion, replyToShareThread, resolveShareThread, suggestSocialEdit } from './app/social/share-review.ts';
import { writeSocialPost } from './app/social/write-social-post.ts';
import { chooseLink } from './app/social/choose-link.ts';
import { FsShortLinks } from './infra/social/fs-short-links.ts';
import { FsVoiceLog } from './infra/fs-voice-log.ts';
import { createVoicePrompt, noteVoiceRemark } from './app/voice.ts';
import { SHARE_SYSTEM_PROMPT, STANDALONE_SYSTEM_PROMPT } from './domain/social/share-prompt.ts';
import type { SocialSurface } from './domain/voice/feedback.ts';
import { blogSubjects, standaloneSubjects } from './app/social/share-post.ts';
import { listStandalones, setStandaloneLink, startStandalone } from './app/social/standalone.ts';
import type { ShareSubjects } from './app/ports.ts';
import { FsSocialStore } from './infra/social/fs-social-store.ts';
import { AstroPreview } from './infra/astro-preview.ts';
import { FsIdeasFile, FsThoughtsFile } from './infra/fs-ideas-file.ts';
import { ClaudeAgent } from './infra/claude-agent.ts';
import { ARTICLE_WRITING_FOLDER, FsPostLibrary } from './infra/fs-post-library.ts';
import { JsonThreadStore } from './infra/json-thread-store.ts';
import { moveFromEarlierLayout } from './infra/earlier-layout.ts';
import { createMcpHandler, createShareMcpHandler, SHARE_TOOL_NAMES } from './infra/mcp-tools.ts';
import { createApi, type ShareUseCases } from './server/http.ts';

const { values: args } = parseArgs({
  options: {
    post: { type: 'string' },
    port: { type: 'string', default: '4400' },
    open: { type: 'boolean', default: false },
    // --no-preview skips starting astro dev (eg for tests on a repo without Astro).
    preview: { type: 'boolean', default: true },
    // The claude executable. Tests pass a fake that replays a recorded stream.
    claude: { type: 'string', default: 'claude' },
    // The repo to edit. Tests point it at a temporary copy.
    root: { type: 'string', default: resolve(import.meta.dirname, '..') },
    // Where pre-flight checks the live page. Tests point it at a local server. Links stay on the real site.
    'check-origin': { type: 'string' },
    // Where scheduling sends Buffer requests. Tests point this at a local server.
    'buffer-endpoint': { type: 'string' },
  },
  allowNegative: true,
});

const bufferKey = process.env.BUFFER_API_KEY;
delete process.env.BUFFER_API_KEY;
const scheduler = bufferKey ? new BufferScheduler({ apiKey: bufferKey, endpoint: args['buffer-endpoint'] }) : undefined;
const liveChecker = new HttpLiveChecker();

const port = Number(args.port);
const apiPort = port + 1;
const root = resolve(args.root);

const preview = args.preview ? new AstroPreview(root, port + 2) : undefined;
const renderer = new PlaywrightRenderer();
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    preview?.stop();
    void renderer.close().finally(() => process.exit(0));
  });
}

const layout = await moveFromEarlierLayout(root);
if (layout.moved.length) console.log(`Moved ${layout.moved.length} files into ${ARTICLE_WRITING_FOLDER}/.`);
for (const old of layout.kept) console.warn(`Left ${old} where it is: its new file already exists. Merge or delete it by hand.`);
const library = new FsPostLibrary(root);
const threads = new JsonThreadStore(root, (slug) => `${ARTICLE_WRITING_FOLDER}/${slug}/local/threads.json`);
const ideasFile = new FsIdeasFile(root);
const thoughtsFile = new FsThoughtsFile(root);
const voiceLog = new FsVoiceLog(root);
const clock = { now: () => new Date(), id: randomUUID };
const social = new FsSocialStore(root);
const shortLinks = new FsShortLinks(root);
const deps = { library, threads, clock, voice: voiceLog };
const blogShares = new FsShareStore(root);
// Calvin's corrections and posted examples, in the prompts where Claude writes or edits public text.
const voicePrompt = createVoicePrompt({ voice: voiceLog, library, share: blogShares });
const agent = new ClaudeAgent(root, args.claude);
const conversation = createConversation({
  ...deps,
  voicePrompt,
  agent,
  toolsUrl: (slug) => `http://127.0.0.1:${apiPort}/mcp/${slug}`,
});
// The share page, wired once for published blog posts and once for standalone posts (made from
// thoughts). Each has its own subjects, files, threads, Claude sessions and tool endpoint; the code
// is the same. Claude there has only write_social_post (and note_voice_feedback), and
// docs/voice.md as the one file it may edit (when Calvin agrees to a voice rule).
function sharePage(o: { kind: SubjectKind; subjects: ShareSubjects; store: FsShareStore; threadsFile: (key: string) => string; surface: SocialSurface; tools: string; system: string }) {
  const page = { subjects: o.subjects, share: o.store, clock, voice: voiceLog, surface: o.surface };
  const pageThreads = new JsonThreadStore(root, o.threadsFile);
  const conversation = createShareConversation({
    ...page,
    voicePrompt,
    threads: pageThreads,
    agent,
    toolsUrl: (key) => `http://127.0.0.1:${apiPort}/${o.tools}/${key}`,
    turn: { system: o.system, allow: [...SHARE_TOOL_NAMES, 'Edit(docs/voice.md)'] },
  });
  const turnDeps = { turnStart: conversation.turnStart, turnOf: conversation.turnOf };
  const mcp = createShareMcpHandler({
    suggestEdit: suggestSocialEdit({ ...page, ...turnDeps, threads: pageThreads }),
    threadsChanged: conversation.changed,
    writeSocialPost: writeSocialPost({ ...page, ...turnDeps, threads: pageThreads }),
    changed: conversation.publishState,
    noteVoice: noteVoiceRemark({ ...page, threads: pageThreads, turnOf: conversation.turnOf, surface: o.surface }),
  });
  const useCases: ShareUseCases = {
    openShare: openShare(page),
    preflight: preflight({ ...page, checker: liveChecker, links: shortLinks, origin: args['check-origin'] }),
    chooseLink: chooseLink({ ...page, links: shortLinks, randomBytes: (n) => crypto.getRandomValues(new Uint8Array(n)) }),
    saveSocialPost: saveSocialPost(page),
    copiedSocialPost: copiedSocialPost(page),
    restoreSocialPost: restoreSocialPost(page),
    markPosted: markPosted(page),
    unmarkPosted: unmarkPosted(page),
    schedulePost: schedulePost({ ...page, scheduler, checker: liveChecker, origin: args['check-origin'] }),
    unschedulePost: unschedulePost({ ...page, scheduler }),
    reschedulePost: reschedulePost({ ...page, scheduler, checker: liveChecker, origin: args['check-origin'] }),
    checkScheduled: checkScheduled({ ...page, scheduler }),
    renderShareImage: renderShareImage({
      ...page,
      renderer,
      origin: () => preview?.origin() ?? Promise.reject(new Error("The preview is off (--no-preview), so images can't be rendered.")),
    }),
    shareImage: shareImage(page),
    replyToShareThread: replyToShareThread({ ...page, threads: pageThreads, ask: conversation.ask }),
    resolveShareThread: resolveShareThread({ ...page, threads: pageThreads }),
    decideShareSuggestion: decideShareSuggestion({ ...page, threads: pageThreads }),
    conversation,
  };
  const scheduled = listScheduled({ ...page, kind: o.kind, check: useCases.checkScheduled });
  return { useCases, mcp, threads: pageThreads, scheduled };
}
const blogShare = sharePage({ kind: 'share', subjects: blogSubjects(library), store: blogShares, threadsFile: (slug) => `${ARTICLE_WRITING_FOLDER}/${slug}/local/share-threads.json`, surface: 'share', tools: 'mcp-share', system: SHARE_SYSTEM_PROMPT });
const standaloneShares = new FsShareStore(root, 'writing/social');
const standaloneShare = sharePage({
  kind: 'standalone',
  subjects: standaloneSubjects(social),
  store: standaloneShares,
  threadsFile: (id) => `writing/threads/social/${id}.json`,
  surface: 'social',
  tools: 'mcp-standalone',
  system: STANDALONE_SYSTEM_PROMPT,
});
const mcp = createMcpHandler({
  suggestEdit: suggestEdit({ ...deps, turnOf: conversation.turnOf }),
  reportReview: reportReview(deps),
  writeFirstDraft: writeFirstDraft(library),
  changed: conversation.changed,
  wrote: conversation.wrote,
  noteVoice: noteVoiceRemark({ ...deps, turnOf: conversation.turnOf, surface: 'post' }),
});
const api = createApi({
  listPosts: listPosts(library),
  createDraft: createDraft(library, deps.clock),
  listIdeas: listIdeas(ideasFile),
  addIdea: addIdea(ideasFile, deps.clock),
  removeIdea: removeIdea(ideasFile),
  scopeIdea: scopeIdea({ ...deps, ideas: ideasFile }),
  listThoughts: listThoughts(thoughtsFile),
  addThought: addThought(thoughtsFile, deps.clock),
  removeThought: removeThought(thoughtsFile),
  moveThoughtToIdeas: moveThoughtToIdeas({ thoughts: thoughtsFile, ideas: ideasFile, clock: deps.clock }),
  openPost: openPost(library),
  savePost: savePost(library, threads),
  listThreads: listThreads(deps),
  addComment: addComment(deps),
  replyToThread: replyToThread(deps),
  resolveThread: resolveThread(deps),
  settleSuggestion: settleSuggestion(deps),
  watchPost: watchPost(library),
  deleteDraft: deleteDraft(library),
  conversation,
  previewOrigin: () => preview?.origin() ?? Promise.reject(new Error('The preview is off (--no-preview).')),
  watchFigures: (onChange) => preview?.watchFigures(onChange) ?? (() => {}),
  share: blogShare.useCases,
  standalone: standaloneShare.useCases,
  upcoming: upcoming([blogShare.scheduled, standaloneShare.scheduled]),
  listStandalones: listStandalones({ social, share: standaloneShares }),
  startStandalone: startStandalone({ thoughts: thoughtsFile, social, threads: standaloneShare.threads, clock }),
  setStandaloneLink: setStandaloneLink({ social, share: standaloneShares, checker: new HttpLiveChecker() }),
});

// Claude reaches the MCP tools on the API port directly, not through the UI's proxy.
api.all('/mcp/:slug', (c) => mcp(c.req.param('slug'), c.req.raw));
api.all('/mcp-share/:slug', (c) => blogShare.mcp(c.req.param('slug'), c.req.raw));
api.all('/mcp-standalone/:id', (c) => standaloneShare.mcp(c.req.param('id'), c.req.raw));
serve({ fetch: api.fetch, port: apiPort, hostname: '127.0.0.1' });

const ui = await createServer({
  configFile: false,
  root: join(import.meta.dirname, 'ui'),
  plugins: [preact()],
  logLevel: 'warn',
  server: { host: '127.0.0.1', port, strictPort: true, proxy: { '/api/': `http://127.0.0.1:${apiPort}` } },
});
await ui.listen();

const url = `http://127.0.0.1:${port}/${args.post ? `?post=${encodeURIComponent(args.post)}` : ''}`;
console.log(url);

if (args.open) {
  // Its own window when Chrome is installed, otherwise the default browser.
  execFile('open', ['-na', 'Google Chrome', '--args', `--app=${url}`], (err) => {
    if (err) execFile('open', [url]);
  });
}
