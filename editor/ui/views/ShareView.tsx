import { computed, signal } from '@preact/signals';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import { checkPost, type MeasuredFold } from '../../domain/social/checks.ts';
import { figureKey } from '../../domain/social/figures.ts';
import { cleanHashtag } from '../../domain/social/hashtags.ts';
import { onSite } from '../../domain/social/links.ts';
import type { MediaKind } from '../../domain/social/network.ts';
import { networks } from '../../domain/social/networks/registry.ts';
import { imageKey, mediaFor, resolvePost } from '../../domain/social/resolve.ts';
import { draftRequest } from '../../domain/social/share-prompt.ts';
import { PAGE, type Thread } from '../../domain/thread.ts';
import type { ImageChoice, SocialPost } from '../../domain/social/social-post.ts';
import type { Preflight, SaveSocialPost, Share, ShareKind } from '../../protocol.ts';
import { ShareEvent } from '../../protocol.ts';
import { setStandaloneLink, shareApi } from '../api.ts';
import { Composer } from '../components/Composer.tsx';
import { LiveReply, MessageList, MessageView } from '../components/MessageView.tsx';
import { createAutosave } from '../autosave.ts';
import { KeySheet } from '../components/KeySheet.tsx';
import { formatAgo, formatNumber, formatScheduled } from '../format.ts';
import { describeKey } from '../keymap.ts';
import { previews } from '../share/previews/index.ts';
import { ShareText, type ShareTextHandle } from '../share/ShareText.tsx';
import type { Mark } from './thread-marks.ts';

type State = Share['state'];
/** What Calvin has typed or chosen on a tab, saved by autosave. Unset fields keep the network's defaults. */
type Working = SaveSocialPost;

const MEDIA: Record<MediaKind, string> = { image: 'Image', 'link-card': 'Link card', 'text-only': 'Text only' };

/** The working copy over the saved post, leaving out fields Calvin hasn't set. */
function merged(saved: State['networks'][string] | undefined, working: Working): SocialPost {
  const base = (saved ?? { text: '', status: 'draft', versions: [] }) as SocialPost;
  const set = Object.fromEntries(Object.entries(working).filter(([, v]) => v !== undefined));
  return { ...base, ...set };
}

const isTyping = (el: Element | null) =>
  el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el instanceof HTMLElement && el.isContentEditable);

const tomorrow = () => {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

type Props = {
  share: Share;
  /** Which share page: a published blog post's, or a standalone post's (one of Calvin's thoughts). */
  kind: ShareKind;
  /** Where Esc and the status line's first tab go, and that tab's label. */
  onBack: () => void;
  backLabel: string;
};

/**
 * The share page: a tab per network, each with the text, its checks and a phone preview,
 * hashtags, the link, the media choice, and copying and recording the posted URL. A standalone
 * post has a field for the page it links to; without one it has no pre-flight, link or media
 * choices, and its posts are text only.
 */
export function ShareView({ share, kind, onBack, backLabel }: Props) {
  const slug = share.post.key;
  const api = useMemo(() => shareApi(kind), [kind]);
  const { routes } = api;
  const s = useMemo(() => {
    const state = signal<State>(share.state);
    const working = signal<Record<string, Working>>(
      Object.fromEntries(
        networks.map((n) => {
          const p = share.state.networks[n.id];
          return [n.id, { text: p?.text ?? '', hashtags: p?.hashtags, media: p?.media as Working['media'] }];
        }),
      ),
    );
    // Per network: the saved draft that landed while Calvin's typing was waiting to save.
    const clash = signal<Record<string, string>>({});
    const autosaves: Record<string, ReturnType<typeof createAutosave>> = Object.fromEntries(
      networks.map((n) => [
        n.id,
        createAutosave(
          async (json, base) => {
            const mine = JSON.parse(json) as Working;
            const res = await api.save(slug, n.id, { ...mine, baseText: (JSON.parse(base) as Working).text });
            if ('state' in res) {
              state.value = res.state;
              return;
            }
            // The saved draft moved on (eg an accepted edit): nothing saved, Calvin chooses.
            return { fileText: JSON.stringify({ ...mine, text: res.savedText }) };
          },
          {
            initial: JSON.stringify(working.value[n.id]),
            onFileChanged: (fileText) => {
              autosaves[n.id].hold(fileText);
              clash.value = { ...clash.peek(), [n.id]: fileText };
            },
            delayMs: 500,
            retryMs: 3000,
          },
        ),
      ]),
    );
    const tab = signal(0);
    const folds = signal<Record<string, MeasuredFold>>({});
    const network = computed(() => networks[tab.value]);
    const ctx = { postUrl: share.post.postUrl, categories: share.post.categories, title: share.post.title, summary: share.post.summary, figures: share.post.figures };
    const mediaOptions = computed(() => mediaFor(network.value, ctx));
    const resolved = computed(() => resolvePost(network.value, merged(state.value.networks[network.value.id], working.value[network.value.id]), ctx));
    const failures = computed(() => checkPost(network.value, resolved.value.parts, folds.value[network.value.id], resolved.value.image));
    return {
      state,
      mediaOptions,
      working,
      autosaves,
      clash,
      tab,
      folds,
      network,
      resolved,
      failures,
      // Where the fold falls in Calvin's text, when the preview measured this text.
      foldAt: computed(() => {
        const f = folds.value[network.value.id];
        const { assembled, parts } = resolved.value;
        if (!f || f.text !== assembled.text) return undefined;
        const at = f.offset - assembled.shift;
        return at >= 0 && at < parts.text.trimEnd().length ? at : undefined;
      }),
      preflight: signal<Preflight['checks'] | 'checking' | string>('checking'),
      // The image choice being rendered, and the last one that failed (not retried until Calvin asks).
      rendering: signal<string | undefined>(undefined),
      renderError: signal<{ key: string; message: string } | undefined>(undefined),
      versionsOpen: signal(false),
      sheetOpen: signal(false),
      lastKey: signal<string | undefined>(undefined),
      postedUrl: signal(''),
      scheduleDay: signal(tomorrow()),
      scheduleTime: signal('09:00'),
      // The share thread with Claude, and its reply in progress.
      thread: signal<Thread[]>([]),
      claudeWorking: signal<{ threadId: string; text: string; tool?: string } | undefined>(undefined),
      claudeError: signal<string | undefined>(undefined),
      toast: signal<string | undefined>(undefined),
      error: signal<string | undefined>(undefined),
      linkError: signal<string | undefined>(undefined),
    };
  }, [share]);
  const text = useRef<ShareTextHandle>(undefined);
  const network = s.network.value;
  const autosave = s.autosaves[network.id];
  const saved = s.state.value.networks[network.id];
  const isScheduled = saved?.status === 'scheduled';
  const anyScheduled = Object.values(s.state.value.networks).some((post) => post.status === 'scheduled');
  const work = s.working.value[network.id];
  const { parts, media, assembled, image, link } = s.resolved.value;
  const wantKey = image && imageKey(image);
  // The rendered image is current when it was made from the choices on screen.
  const rendered = saved?.rendered;
  const fresh = Boolean(rendered && rendered.key === wantKey);
  const imageSrc = rendered && `${routes.socialImage(slug, network.id)}?v=${encodeURIComponent(rendered.at)}`;

  // Renders whenever the image choice on screen differs from what was last rendered.
  useEffect(() => {
    const id = network.id;
    if (saved?.status === 'scheduled' || !wantKey || fresh || s.rendering.value === wantKey || s.renderError.value?.key === wantKey) return;
    s.rendering.value = wantKey;
    (async () => {
      await s.autosaves[id].flush();
      s.state.value = await api.renderImage(slug, id);
      if (s.renderError.value?.key === wantKey) s.renderError.value = undefined;
    })()
      .catch((err: Error) => (s.renderError.value = { key: wantKey, message: err.message }))
      .finally(() => s.rendering.value === wantKey && (s.rendering.value = undefined));
  }, [wantKey, fresh, network.id, saved?.status, s.renderError.value]);

  // Only a post with a link has a live page to check. Short links only go to pages on the site.
  const live = Boolean(share.post.postUrl);
  const shortable = Boolean(share.post.postUrl && onSite(share.post.postUrl));
  const runPreflight = () =>
    api.preflight(slug).then(
      (checks) => (s.preflight.value = checks),
      (err: Error) => (s.preflight.value = err.message),
    );
  useEffect(() => void (live && runPreflight()), [s]);

  // Buffer posts while the editor is closed, so ask what became of this subject's scheduled posts.
  useEffect(() => {
    api.checkScheduled(slug).then(
      ({ state, failed }) => {
        adopt(state);
        if (failed.length) s.error.value = failed.map((f) => `Buffer couldn't post the ${f.network} post: ${f.reason}. It's back to ready.`).join(' ');
      },
      (err: Error) => (s.error.value = err.message),
    );
  }, [s]);

  /** Tagged or short link. A short link's page is checked again straight away, since it's live only once deployed. */
  const pickLink = async (kind: 'tagged' | 'short') => {
    s.error.value = undefined;
    try {
      adopt(await api.chooseLink(slug, s.network.value.id, { kind }));
      if (kind === 'short') void runPreflight();
    } catch (err) {
      fail(err);
    }
  };

  // A network whose default is a short link gets its code the first time its tab opens.
  useEffect(() => {
    if (shortable && network.defaultLink === 'short' && !saved?.link) void pickLink('short');
  }, [network.id]);

  const flash = (message: string) => {
    s.toast.value = message;
    setTimeout(() => s.toast.value === message && (s.toast.value = undefined), 1800);
  };
  const fail = (err: unknown) => (s.error.value = (err as Error).message);

  /** Sends Calvin's message to Claude, after saving what's on screen so Claude sees it. */
  const send = async (text: string): Promise<boolean> => {
    if (s.state.value.networks[s.network.value.id]?.status === 'scheduled') {
      s.claudeError.value = `Unschedule the ${s.network.value.label} post before asking Claude to edit it.`;
      return false;
    }
    s.claudeError.value = undefined;
    try {
      await Promise.all(Object.values(s.autosaves).map((a) => a.flush()));
      s.thread.value = await api.send(slug, { text });
      return true;
    } catch (err) {
      s.claudeError.value = (err as Error).message;
      return false;
    }
  };

  /**
   * Claude wrote a version. Each tab whose text Calvin hasn't changed since its last save takes the
   * new text; a tab he's typing in keeps his text, and Claude's waits in Versions.
   */
  // Calvin chose between his typing and the newer saved draft on a network.
  const resolveClash = (id: string, take: 'saved' | 'mine') => {
    const theirs = s.clash.peek()[id];
    if (theirs === undefined) return;
    const autosave = s.autosaves[id];
    if (take === 'saved') {
      const w = JSON.parse(theirs) as Working;
      s.working.value = { ...s.working.peek(), [id]: w };
      if (id === s.network.peek().id) text.current?.setText(w.text ?? '');
    } else {
      autosave.change(JSON.stringify(s.working.peek()[id]));
    }
    autosave.resume();
    s.clash.value = Object.fromEntries(Object.entries(s.clash.peek()).filter(([k]) => k !== id));
  };

  const adopt = (next: State) => {
    const before = s.state.peek();
    s.state.value = next;
    for (const n of networks) {
      const saved = next.networks[n.id];
      const autosave = s.autosaves[n.id];
      const mine = s.working.peek()[n.id];
      const conflict = s.clash.peek()[n.id];
      if (saved && conflict !== undefined) {
        const offered: Working = {
          ...(JSON.parse(conflict) as Working),
          text: saved.text,
          hashtags: saved.hashtags,
          media: saved.media as Working['media'],
        };
        const fileText = JSON.stringify(offered);
        autosave.hold(fileText);
        s.clash.value = { ...s.clash.peek(), [n.id]: fileText };
      }
      if (!saved || (saved.text === mine.text && JSON.stringify(saved.hashtags) === JSON.stringify(mine.hashtags))) continue;
      const wrote = saved.versions.length > (before.networks[n.id]?.versions.length ?? 0);
      if (autosave.unsaved() || JSON.stringify(mine) !== autosave.saved()) {
        if (wrote) flash(`Claude's ${n.label} version is in Versions`);
        continue;
      }
      const w: Working = { text: saved.text, hashtags: saved.hashtags, media: saved.media as Working['media'] };
      autosave.markSaved(JSON.stringify(w));
      s.working.value = { ...s.working.peek(), [n.id]: w };
      if (n.id === s.network.peek().id) text.current?.setText(saved.text);
    }
  };

  // The share thread, then Claude's work and versions as the server streams them.
  useEffect(() => {
    api.thread(slug).then((t) => (s.thread.value = t), (err: Error) => (s.claudeError.value = err.message));
    const stream = new EventSource(routes.shareEvents(slug));
    stream.onmessage = (e) => {
      const parsed = ShareEvent.safeParse(JSON.parse(e.data));
      if (!parsed.success) return;
      const ev = parsed.data;
      if (ev.type === 'threads') s.thread.value = ev.threads;
      else if (ev.type === 'working') s.claudeWorking.value = ev;
      else if (ev.type === 'idle') s.claudeWorking.value = undefined;
      else if (ev.type === 'failed') {
        s.claudeWorking.value = undefined;
        s.claudeError.value = ev.message;
      } else adopt(ev.state);
    };
    return () => stream.close();
  }, [s]);

  /** Changes the image choice, keeping the rest of it. */
  const setImage = (patch: Partial<ImageChoice>, now = true) => {
    const current = s.working.value[s.network.value.id].media;
    change({ media: { ...(current?.kind === 'image' ? current : {}), ...patch, kind: 'image' } }, now);
  };

  const saveImage = () => {
    if (s.state.value.networks[s.network.value.id]?.status === 'scheduled') return;
    if (!s.state.value.networks[s.network.value.id]?.rendered) return;
    const a = document.createElement('a');
    a.href = `${routes.socialImage(slug, s.network.value.id)}?download=1`;
    a.download = '';
    a.click();
  };

  /** Records a change on the current tab and schedules its save. `now` saves straight away (eg a chip removed). */
  const change = (patch: Working, now = false) => {
    const id = s.network.value.id;
    if (s.state.value.networks[id]?.status === 'scheduled') return;
    const next = { ...s.working.value[id], ...patch };
    s.working.value = { ...s.working.value, [id]: next };
    s.autosaves[id].change(JSON.stringify(next));
    if (now) void s.autosaves[id].flush();
  };

  const actions = useRef({
    /** D: a draft from the post when the box is empty, otherwise a critique and rewrite of Calvin's. */
    draft() {
      if (s.state.value.networks[s.network.value.id]?.status === 'scheduled') return;
      const n = s.network.value;
      void send(draftRequest(n, s.working.value[n.id].text ?? ''));
    },
    async copy() {
      const id = s.network.value.id;
      if (s.state.value.networks[id]?.status === 'scheduled') return;
      s.error.value = undefined;
      try {
        await s.autosaves[id].flush();
        const { parts, assembled } = s.resolved.value;
        await navigator.clipboard.writeText(assembled.text);
        s.state.value = await api.copied(slug, id, { text: parts.text, hashtags: parts.hashtags });
        flash('Copied');
      } catch (err) {
        fail(err);
      }
    },
    compose() {
      window.open(s.network.value.composeUrl, '_blank', 'noopener');
    },
    async restore(index: number) {
      const id = s.network.value.id;
      if (s.state.value.networks[id]?.status === 'scheduled') return;
      s.error.value = undefined;
      try {
        await s.autosaves[id].flush();
        const { parts } = s.resolved.value;
        const next = await api.restore(slug, id, { index, current: { text: parts.text, hashtags: parts.hashtags } });
        const p = next.networks[id];
        const w: Working = { ...s.working.value[id], text: p.text, hashtags: p.hashtags };
        // The server has this already, so the editor's change below doesn't save it again.
        s.autosaves[id].markSaved(JSON.stringify(w));
        s.working.value = { ...s.working.value, [id]: w };
        s.state.value = next;
        s.versionsOpen.value = false;
        text.current?.setText(p.text);
      } catch (err) {
        fail(err);
      }
    },
    async schedule() {
      const id = s.network.value.id;
      if (s.state.value.networks[id]?.status === 'scheduled') return;
      s.error.value = undefined;
      try {
        await s.autosaves[id].flush();
        const at = new Date(`${s.scheduleDay.value}T${s.scheduleTime.value}`).toISOString();
        s.state.value = await api.schedule(slug, id, { at });
      } catch (err) {
        fail(err);
      }
    },
    async unschedule() {
      const id = s.network.value.id;
      s.error.value = undefined;
      try {
        s.state.value = await api.unschedule(slug, id);
      } catch (err) {
        fail(err);
      }
    },
  });

  const flushAll = () => Promise.all(Object.values(s.autosaves).map((a) => a.flush()));
  /** Sets or clears the page a standalone post links to, then reloads, since the link changes what the whole page offers. */
  const linkTo = async (url: string | null) => {
    if (anyScheduled) return;
    s.linkError.value = undefined;
    try {
      await flushAll();
      await setStandaloneLink(slug, url);
      location.reload();
    } catch (err) {
      s.linkError.value = (err as Error).message;
    }
  };
  const leave = () => void flushAll().then(onBack, onBack);

  useLayoutEffect(() => {
    const flush = () => void flushAll();
    const onKey = (e: KeyboardEvent) => {
      if (!['Meta', 'Alt', 'Control', 'Shift'].includes(e.key)) s.lastKey.value = describeKey(e);
      if (e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'KeyC' && s.claudeWorking.value) {
        e.preventDefault();
        void api.stop(slug);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      const typing = isTyping(document.activeElement);
      // A bare letter on the page, or the letter with ⌥ anywhere (in a text box, letters are text).
      const key = e.altKey || !typing;
      const act = (fn: () => void) => {
        e.preventDefault();
        fn();
      };
      if (e.code === 'Escape') {
        if (s.sheetOpen.value) act(() => (s.sheetOpen.value = false));
        else if (s.versionsOpen.value) act(() => (s.versionsOpen.value = false));
        else if (typing) act(() => (document.activeElement as HTMLElement).blur());
        else act(leave);
        return;
      }
      if (!key) return;
      const digit = /^Digit([1-9])$/.exec(e.code);
      if (digit && Number(digit[1]) <= networks.length) act(() => (s.tab.value = Number(digit[1]) - 1));
      else if (e.code === 'KeyC') act(() => void actions.current.copy());
      else if (e.code === 'KeyD' && !s.claudeWorking.value) act(() => actions.current.draft());
      else if (e.code === 'KeyP') act(() => actions.current.compose());
      else if (e.code === 'KeyI') act(saveImage);
      else if (e.code === 'KeyV' && s.state.value.networks[s.network.value.id]?.versions.length) act(() => (s.versionsOpen.value = !s.versionsOpen.value));
      else if (e.code === 'KeyH') act(() => (s.sheetOpen.value = !s.sheetOpen.value));
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('blur', flush);
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('blur', flush);
      window.removeEventListener('pagehide', flush);
    };
  }, [s]);

  const marks: Mark[] = [
    ...s.failures.value.flatMap((f) => f.ranges.map((r) => ({ ...r, className: 'cm-bad' }))),
    ...(s.foldAt.value === undefined
      ? []
      : [
          { from: s.foldAt.value, to: s.foldAt.value + 1, className: 'cm-fold' },
          { from: s.foldAt.value, to: parts.text.length, className: 'cm-past' },
        ]),
  ];

  const Preview = previews[network.id];
  const versions = saved?.versions ?? [];
  const pf = s.preflight.value;
  // Short links' checks show by their link, not up top.
  const failedChecks = Array.isArray(pf) ? pf.filter((c) => !c.ok && !c.code) : [];
  const count = network.count(assembled.text);
  // Pre-flight's word on this tab's short link, when its page isn't live (eg not deployed yet).
  const shortNotLive = link?.kind === 'short' && link.code && Array.isArray(pf) ? pf.find((c) => !c.ok && c.code === link.code) : undefined;
  // Claims Claude couldn't find in the post, while its version is the text on screen.
  const lastClaude = versions.findLast((v) => v.author === 'claude');
  const flags = lastClaude?.flags?.length && lastClaude.text.trim() === parts.text.trim() ? lastClaude.flags : [];
  const shareThread = s.thread.value.find((t) => t.id === PAGE);
  const { source } = share.post;
  const working = s.claudeWorking.value;

  return (
    <>
      <main class="page share-page">
        <div class="share">
          <header class="share-head">
            <div>
              {source.kind === 'thought' ? (
                <>
                  <span class="share-label">Thought</span>
                  <h1 class="share-thought">{source.text}</h1>
                </>
              ) : (
                <h1>{share.post.title}</h1>
              )}
              {share.post.summary && <p>{share.post.summary}</p>}
              {source.kind === 'thought' ? (
                <form
                  class="share-posted share-links-to"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const url = new FormData(e.currentTarget).get('url')?.toString().trim();
                    void linkTo(url || null);
                  }}
                >
                  <input class="share-field" name="url" aria-label="Links to" placeholder="A page this post links to, if any" defaultValue={share.post.postUrl ?? ''} disabled={anyScheduled} title={anyScheduled ? 'Unschedule the scheduled posts to change the link' : undefined} />
                  <button type="submit" class="btn" disabled={anyScheduled} title={anyScheduled ? 'Unschedule the scheduled posts to change the link' : undefined}>
                    {share.post.postUrl ? 'Change link' : 'Add link'}
                  </button>
                  {share.post.postUrl && (
                    <button type="button" class="btn" onClick={() => void linkTo(null)} disabled={anyScheduled} title={anyScheduled ? 'Unschedule the scheduled posts to change the link' : undefined}>
                      Remove
                    </button>
                  )}
                </form>
              ) : (
                share.post.postUrl && <div class="share-url">{share.post.postUrl}</div>
              )}
              {s.linkError.value && <p class="share-error">{s.linkError.value}</p>}
            </div>
            {share.post.image && <img class="share-og" src={share.post.image} alt="The post's preview card" onError={(e) => (e.currentTarget.hidden = true)} />}
          </header>

          {live && (
            <section class="pf" aria-label="Pre-flight">
              {pf === 'checking' && <span class="pf-quiet">Checking the live page…</span>}
              {typeof pf === 'string' && pf !== 'checking' && <span class="pf-bad">{pf}</span>}
              {Array.isArray(pf) && failedChecks.length === 0 && <span class="pf-quiet">Live page and preview card look right</span>}
              {failedChecks.map((c) => (
                <span class="pf-bad" key={c.message}>
                  {c.message}
                </span>
              ))}
            </section>
          )}

          <nav class="share-tabs" aria-label="Networks">
            {networks.map((n, i) => (
              <button type="button" key={n.id} class={`share-tab${i === s.tab.value ? ' on' : ''}`} aria-pressed={i === s.tab.value} onClick={() => (s.tab.value = i)}>
                {n.label}
                {s.state.value.networks[n.id]?.status === 'posted' && <span class="dot dot-claude" title="Posted" />}
                {s.state.value.networks[n.id]?.status === 'scheduled' && <span class="dot dot-scheduled" title="Scheduled" />}
                <kbd class="k">{i + 1}</kbd>
              </button>
            ))}
          </nav>

          <div class="share-work">
            <div class="share-edit">
              <section class="share-block">
                <div class="share-block-head">
                  <span class="share-label">Text</span>
                  <span class="share-block-tools">
                  <button type="button" class="share-versions-btn" disabled={Boolean(working) || isScheduled} onClick={() => actions.current.draft()} title="Claude drafts, or critiques your draft (D)">
                    {(work.text ?? '').trim() ? 'Critique' : 'Draft'} with Claude <kbd class="k">D</kbd>
                  </button>
                  {versions.length > 0 && (
                    <div class="share-versions">
                      <button type="button" class="share-versions-btn" disabled={isScheduled} onClick={() => (s.versionsOpen.value = !s.versionsOpen.value)} title="Versions (V)">
                        {versions.length} {versions.length === 1 ? 'version' : 'versions'}
                      </button>
                      {s.versionsOpen.value && (
                        <ul class="share-versions-list" role="menu" aria-label="Versions">
                          {versions
                            .map((v, i) => ({ v, i }))
                            .reverse()
                            .map(({ v, i }) => (
                              <li key={i} class="share-version">
                                <span class="share-version-text">{v.text.split('\n')[0] || '(empty)'}</span>
                                <span class="share-version-at">{formatAgo(new Date(v.at))}</span>
                                <button type="button" class="btn" role="menuitem" disabled={isScheduled} onClick={() => void actions.current.restore(i)}>
                                  Restore
                                </button>
                              </li>
                            ))}
                        </ul>
                      )}
                    </div>
                  )}
                  </span>
                </div>
                <ShareText key={`${network.id}:${saved?.status}`} text={work.text ?? ''} label={`${network.label} post text`} marks={marks} handle={text} readOnly={isScheduled} onChange={(t) => change({ text: t })} />
                {s.clash.value[network.id] !== undefined && (
                  <div class="share-conflict" role="alert">
                    <span>The saved {network.label} draft changed while you were typing.</span>
                    <strong>Saved draft</strong>
                    <div class="saved-draft" role="region" aria-label="Saved draft" tabIndex={0}>
                      {(JSON.parse(s.clash.value[network.id]) as Working).text ?? ''}
                    </div>
                    <div class="share-conflict-actions">
                      <button type="button" class="btn" onClick={() => resolveClash(network.id, 'mine')}>
                        Keep my text
                      </button>
                      <button type="button" class="btn" onClick={() => resolveClash(network.id, 'saved')}>
                        Use saved text
                      </button>
                    </div>
                  </div>
                )}
                <div class="share-meta">
                  <span class={count > network.limit ? 'over' : ''}>
                    {formatNumber(count)} / {formatNumber(network.limit)}
                  </span>
                  {s.foldAt.value !== undefined && (
                    <span>
                      <span class="fold-key" />
                      “…more”
                    </span>
                  )}
                </div>
                {flags.length > 0 && (
                  <ul class="share-flags" aria-label="Claims to check">
                    {flags.map((f) => (
                      <li key={f}>
                        Not in the {source.kind === 'thought' ? 'thought' : 'post'}, check it: {f}
                      </li>
                    ))}
                  </ul>
                )}
                {s.failures.value.length > 0 && (
                  <ul class="share-checks" aria-label="Failing checks">
                    {s.failures.value.map((f) => (
                      <li key={f.check}>{f.message}</li>
                    ))}
                  </ul>
                )}
              </section>

              <section class="share-block">
                <div class="share-block-head">
                  <span class="share-label">Hashtags</span>
                </div>
                <div class="chips">
                  {parts.hashtags.map((t) => (
                    <span class="chip" key={t}>
                      #{t}
                      <button type="button" aria-label={`Remove #${t}`} disabled={isScheduled} onClick={() => change({ hashtags: parts.hashtags.filter((x) => x !== t) }, true)}>
                        ×
                      </button>
                    </span>
                  ))}
                  <input
                    aria-label="Add a hashtag"
                    placeholder="Add, then ↵"
                    disabled={isScheduled}
                    onKeyDown={(e) => {
                      // Cleaned the way the server stores it, so what's copied matches what's saved.
                      const tag = cleanHashtag(e.currentTarget.value);
                      if (e.key === 'Enter' && !e.isComposing) {
                        if (tag && !parts.hashtags.some((t) => t.toLowerCase() === tag.toLowerCase())) change({ hashtags: [...parts.hashtags, tag] }, true);
                        e.currentTarget.value = '';
                      }
                    }}
                  />
                </div>
              </section>

              {link && (
              <section class="share-block">
                <div class="share-block-head">
                  <span class="share-label">Link</span>
                  {shortable && (
                    <div class="share-seg" role="group" aria-label="Link">
                      {(['tagged', 'short'] as const).map((k) => (
                        <button type="button" key={k} class={link.kind === k ? 'on' : ''} aria-pressed={link.kind === k} disabled={isScheduled} onClick={() => void pickLink(k)}>
                          {k === 'tagged' ? 'Tagged' : 'Short'}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div class="share-link">
                  <code>{parts.link}</code>
                  <button type="button" class="btn" disabled={isScheduled} onClick={() => navigator.clipboard.writeText(parts.link).then(() => flash('Link copied'), fail)}>
                    Copy link
                  </button>
                </div>
                {shortNotLive && <p class="share-link-note">{shortNotLive.message}</p>}
              </section>
              )}

              {s.mediaOptions.value.length > 1 && (
                <section class="share-block">
                  <div class="share-block-head">
                    <span class="share-label">Media</span>
                    <div class="share-seg" role="group" aria-label="Media">
                      {s.mediaOptions.value.map((m) => (
                        <button
                          type="button"
                          key={m}
                          class={m === media ? 'on' : ''}
                          aria-pressed={m === media}
                          disabled={isScheduled}
                          // Image keeps its earlier choices (figure, theme, alt text) when Calvin comes back to it.
                          onClick={() => (m === 'image' ? setImage({}) : change({ media: { kind: m } }, true))}
                        >
                          {MEDIA[m]}
                        </button>
                      ))}
                    </div>
                  </div>
                  {image && (
                    <div class="share-picker">
                      <ul class="share-figures" aria-label="Figures">
                        {share.post.figures.map((f) => {
                          const on = f.key === figureKey(image.figure);
                          return (
                            <li key={f.key}>
                              <button type="button" class={on ? 'on' : ''} aria-pressed={on} disabled={isScheduled} onClick={() => setImage({ figure: f.figure })}>
                                {f.label}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                      <div class="share-stage">
                        <div class="share-stage-tools">
                          {network.imageShapes.length > 1 && (
                            <div class="share-seg" role="group" aria-label="Shape">
                              {network.imageShapes.map((shape) => {
                                const on = (image.shape ?? (fresh ? rendered?.shape : undefined)) === shape.id;
                                return (
                                  <button type="button" key={shape.id} class={on ? 'on' : ''} aria-pressed={on} disabled={isScheduled} onClick={() => setImage({ shape: shape.id })}>
                                    {shape.label}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                          <div class="share-seg" role="group" aria-label="Theme">
                            {(['day', 'night'] as const).map((t) => (
                              <button type="button" key={t} class={image.theme === t ? 'on' : ''} aria-pressed={image.theme === t} disabled={isScheduled} onClick={() => setImage({ theme: t })}>
                                {t === 'day' ? 'Day' : 'Night'}
                              </button>
                            ))}
                          </div>
                          {fresh && rendered && (
                            <span class="share-size">
                              {rendered.width} × {rendered.height}
                            </span>
                          )}
                        </div>
                        <div class="share-frame">
                          {imageSrc && <img src={imageSrc} alt={image.alt} class={fresh ? '' : 'stale'} />}
                          {s.rendering.value === wantKey && <span class="share-frame-note">Rendering…</span>}
                          {s.renderError.value?.key === wantKey && (
                            <span class="share-frame-note share-frame-error">
                              {s.renderError.value?.message}{' '}
                              <button type="button" class="btn" onClick={() => (s.renderError.value = undefined)}>
                                Try again
                              </button>
                            </span>
                          )}
                        </div>
                        {network.altText && (
                          <label class="share-alt">
                            <span class="share-label">Alt text</span>
                            <textarea
                              class="share-field"
                              rows={2}
                              aria-label="Alt text"
                              placeholder="What the image shows"
                              value={image.alt}
                              disabled={isScheduled}
                              onInput={(e) => setImage({ alt: e.currentTarget.value }, false)}
                            />
                          </label>
                        )}
                      </div>
                    </div>
                  )}
                </section>
              )}

              <section class="share-actions">
                <button type="button" class="btn btn-go" disabled={isScheduled} onClick={() => void actions.current.copy()}>
                  Copy text <kbd class="k">C</kbd>
                </button>
                {image && (
                  <button type="button" class="btn" disabled={!rendered || isScheduled} onClick={saveImage}>
                    Save image <kbd class="k">I</kbd>
                  </button>
                )}
                <button type="button" class="btn" onClick={() => actions.current.compose()}>
                  Open {network.label} <kbd class="k">P</kbd>
                </button>
                {isScheduled && saved?.scheduled && (
                  <div class="share-scheduled">
                    <span>{formatScheduled(saved.scheduled.at)}</span>
                    <button type="button" class="share-unschedule" onClick={() => void actions.current.unschedule()}>Unschedule</button>
                  </div>
                )}
                {!isScheduled && !saved?.posted && (
                  <div class="share-schedule">
                    <span class="share-schedule-label">Schedule</span>
                    <input class="share-field" type="date" aria-label="Schedule day" value={s.scheduleDay.value} onInput={(e) => (s.scheduleDay.value = e.currentTarget.value)} />
                    <input class="share-field" type="time" aria-label="Schedule time" value={s.scheduleTime.value} onInput={(e) => (s.scheduleTime.value = e.currentTarget.value)} />
                    <button type="button" class="btn btn-go" onClick={() => void actions.current.schedule()}>Schedule</button>
                    <span class="share-schedule-hint">Goes out even if the editor is closed</span>
                  </div>
                )}
                {saved?.posted ? (
                  <div class="share-posted-done">
                    <span>Posted {formatAgo(new Date(saved.posted.at))}</span>
                    <a href={saved.posted.url} target="_blank" rel="noopener">
                      {saved.posted.url}
                    </a>
                    <button type="button" class="share-undo" onClick={() => api.unmarkPosted(slug, network.id).then((st) => (s.state.value = st), fail)}>
                      Undo
                    </button>
                  </div>
                ) : !isScheduled ? (
                  <form
                    class="share-posted"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const url = s.postedUrl.value.trim();
                      if (!url) return;
                      s.error.value = undefined;
                      api.markPosted(slug, network.id, { url }).then((st) => {
                        s.state.value = st;
                        s.postedUrl.value = '';
                      }, fail);
                    }}
                  >
                    <input
                      class="share-field"
                      aria-label="Posted URL"
                      placeholder={`The ${network.label} post's URL, once posted`}
                      value={s.postedUrl.value}
                      onInput={(e) => (s.postedUrl.value = e.currentTarget.value)}
                    />
                    <button type="submit" class="btn">
                      Mark posted
                    </button>
                  </form>
                ) : null}
                {s.error.value && <p class="share-error">{s.error.value}</p>}
              </section>
            </div>

            <aside class="phone" aria-label="Feed preview">
              {Preview && (
                <Preview
                  network={network}
                  text={assembled.text}
                  media={media}
                  image={image && imageSrc && rendered ? { src: imageSrc, alt: image.alt, width: rendered.width, height: rendered.height } : undefined}
                  post={share.post}
                  onFold={(f) => {
                    const prev = s.folds.peek()[network.id];
                    if (prev?.text !== f.text || prev.offset !== f.offset) s.folds.value = { ...s.folds.peek(), [network.id]: f };
                  }}
                />
              )}
            </aside>
          </div>
        </div>
      </main>
      <aside class="page-thread share-thread" aria-label="Claude">
        <div class="page-thread-head">
          <div class="page-thread-row">
            <span class="page-thread-title">Claude</span>
            {working && <span class="page-thread-review">writing… ⌃C stops</span>}
          </div>
        </div>
        <MessageList class="page-thread-body">
          {!shareThread && !working && <p class="share-thread-empty">D drafts the post. Or paste your own and press D for a critique.</p>}
          {shareThread?.messages.map((m, i) => (
            <MessageView key={i} author={m.author} text={m.text} />
          ))}
          {working && <LiveReply {...working} />}
        </MessageList>
        {s.claudeError.value && <p class="margin-error">{s.claudeError.value}</p>}
        <div class="page-thread-compose">
          <Composer label="Message to Claude" autoFocus={false} onSend={send} onCancel={() => (document.activeElement as HTMLElement | null)?.blur()} />
        </div>
      </aside>
      <footer class="status">
        <div class="status-views">
          <button type="button" class="status-view" onClick={leave} title={`Back to ${backLabel.toLowerCase()} (esc)`}>
            {backLabel}
          </button>
          <span class="status-view on">Share</span>
        </div>
        <div class="status-stats">
          {autosave.state.value === 'failed' && <span class="status-error">Not saved, retrying</span>}
          {saved?.status === 'scheduled' && saved.scheduled && <span>{formatScheduled(saved.scheduled.at)}</span>}
          {saved?.status === 'ready' && <span>Copied, not posted yet</span>}
          <button type="button" class="status-keys" onClick={() => (s.sheetOpen.value = true)} title="Keyboard shortcuts (H)">
            Keys
          </button>
        </div>
      </footer>
      {s.toast.value && !s.clash.value[network.id] && <div class="notice">{s.toast.value}</div>}
      {s.sheetOpen.value && <KeySheet lastKey={s.lastKey.value} onClose={() => (s.sheetOpen.value = false)} />}
    </>
  );
}
