// In-memory versions of every port in ../ports.ts, for use-case tests. The
// contract suites in infra/contracts/ run against these too, so they behave
// like the real adapters.
import type { PostFile } from '../../domain/post.ts';
import type { Thread } from '../../domain/thread.ts';
import type { ShareState } from '../../domain/social/social-post.ts';
import { NotFound, PostChanged, Refused } from '../errors.ts';
import type { Size } from '../../domain/social/network.ts';
import type { Theme } from '../../domain/social/social-post.ts';
import type { ShortLink } from '../../domain/social/links.ts';
import type { Agent, AgentEvent, AgentTurn, Clock, IdeasFile, SocialStore, ImageRenderer, LiveCheck, LiveChecker, Outgoing, PostLibrary, QueueStatus, RenderTarget, Scheduler, ShareStore, ShareUpdate, ShortLinks, ThreadStore, VoiceLog } from '../ports.ts';
import type { Feedback } from '../../domain/voice/feedback.ts';
import type { LinkCard, Standalone } from '../../domain/social/standalone.ts';

export class MemoryPostLibrary implements PostLibrary {
  posts = new Map<string, PostFile>();
  removed: string[] = [];
  writes: [string, string][] = [];

  constructor(posts: Record<string, string> = {}) {
    for (const [slug, text] of Object.entries(posts)) this.posts.set(slug, { slug, text, modified: new Date(0) });
  }

  async list() {
    return [...this.posts.values()].sort((a, b) => a.slug.localeCompare(b.slug));
  }

  async read(slug: string) {
    return this.posts.get(slug);
  }

  pathOf(slug: string) {
    return `src/content/articles/${slug}/index.mdx`;
  }

  async write(slug: string, text: string, base?: string) {
    const current = this.posts.get(slug);
    if (base !== undefined && !current) throw new NotFound(`No post named "${slug}".`);
    if (base !== undefined && current?.text !== base) throw new PostChanged(current?.text ?? '');
    this.posts.set(slug, { slug, text, modified: new Date() });
    this.writes.push([slug, text]);
  }

  async remove(slug: string) {
    this.posts.delete(slug);
    this.removed.push(slug);
  }

  #watchers = new Map<string, Set<(text: string) => void>>();

  watch(slug: string, onOutsideEdit: (text: string) => void) {
    const set = this.#watchers.get(slug) ?? new Set();
    this.#watchers.set(slug, set.add(onOutsideEdit));
    return () => void set.delete(onOutsideEdit);
  }

  /** Changes a post the way another program would, telling watchers. */
  editOutside(slug: string, text: string) {
    this.posts.set(slug, { slug, text, modified: new Date() });
    for (const w of this.#watchers.get(slug) ?? []) w(text);
  }
}

export class MemoryThreadStore implements ThreadStore {
  threads = new Map<string, Thread[]>();
  sessions = new Map<string, string>();

  async session(slug: string) {
    return this.sessions.get(slug);
  }

  async saveSession(slug: string, session: string) {
    this.sessions.set(slug, session);
  }

  async load(slug: string) {
    return structuredClone(this.threads.get(slug) ?? []);
  }

  #queue = new Map<string, Promise<unknown>>();

  /** Changes to one subject run one at a time, each seeing the last one's result, like the real store's queue. */
  update<R extends Thread[] | undefined>(slug: string, change: (current: Thread[]) => R | Promise<R>): Promise<R> {
    const run = (this.#queue.get(slug) ?? Promise.resolve()).then(async () => {
      const next = await change(structuredClone(this.threads.get(slug) ?? []));
      if (next) this.threads.set(slug, structuredClone(next));
      return next;
    });
    this.#queue.set(slug, run.catch(() => undefined));
    return run;
  }
}

/** Starts at 2026-11-25 12:00 UTC and gives ids t1, t2, ... */
export class FakeClock implements Clock {
  time = new Date('2026-11-25T12:00:00Z');
  #ids = 0;

  now() {
    return this.time;
  }

  id() {
    return `t${++this.#ids}`;
  }
}

/**
 * Replies with the next scripted reply, streamed a word at a time. A reply of `wait` holds the
 * turn open until `release()` is called (or the turn is stopped), to test queueing and stopping.
 */
export class FakeAgent implements Agent {
  turns: AgentTurn[] = [];
  #replies: string[];
  #release: (() => void) | undefined;

  constructor(replies: string[]) {
    this.#replies = replies;
  }

  release() {
    this.#release?.();
  }

  async ask(turn: AgentTurn, onEvent: (e: AgentEvent) => void, signal: AbortSignal) {
    this.turns.push(turn);
    const reply = this.#replies.shift() ?? 'ok';
    const session = `s${this.turns.length}`;
    if (reply === 'wait') {
      onEvent({ type: 'text', text: 'partial' });
      const stopped = await new Promise<boolean>((done) => {
        this.#release = () => done(false);
        signal.addEventListener('abort', () => done(true));
      });
      return { text: stopped ? 'partial' : 'released', session, stopped };
    }
    let text = '';
    for (const word of reply.split(' ')) onEvent({ type: 'text', text: (text += (text ? ' ' : '') + word) });
    return { text: reply, session, stopped: false };
  }
}

export class MemoryIdeasFile implements IdeasFile {
  text: string;

  constructor(text = '') {
    this.text = text;
  }

  async read() {
    return this.text;
  }

  async update(change: (current: string) => string) {
    this.text = change(this.text);
    return this.text;
  }
}

export class MemorySocialStore implements SocialStore {
  posts = new Map<string, Standalone>();

  async standalones() {
    return [...this.posts.values()].sort((a, b) => b.id.localeCompare(a.id)).map((s) => structuredClone(s));
  }

  async standalone(id: string) {
    const s = this.posts.get(id);
    return s && structuredClone(s);
  }

  async saveStandalone(s: Standalone) {
    this.posts.set(s.id, structuredClone(s));
  }
}

export class MemoryShareStore implements ShareStore {
  states = new Map<string, ShareState>();
  /** The ready-to-paste files, by slug then network id. */
  texts = new Map<string, Record<string, string>>();
  /** Slugs whose saved state can't be read. */
  broken = new Set<string>();
  images = new Map<string, Uint8Array>();

  async writeImage(slug: string, network: string, png: Uint8Array) {
    this.images.set(`${slug}/${network}`, new Uint8Array(png));
  }

  async readImage(slug: string, network: string) {
    const png = this.images.get(`${slug}/${network}`);
    return png && new Uint8Array(png);
  }

  async load(slug: string) {
    if (this.broken.has(slug)) throw new Refused(`writing/share/${slug}/share.json can't be read.`);
    const s = this.states.get(slug);
    return s && structuredClone(s);
  }

  #queue = new Map<string, Promise<unknown>>();

  update(slug: string, change: (current: ShareState | undefined) => ShareUpdate) {
    const run = async () => {
      const { state, texts } = change(await this.load(slug));
      this.states.set(slug, structuredClone(state));
      this.texts.set(slug, { ...texts });
      return structuredClone(state);
    };
    const next = (this.#queue.get(slug) ?? Promise.resolve()).then(run, run);
    this.#queue.set(slug, next);
    return next;
  }
}

/**
 * Answers with the results set for each URL. Any other URL fails, as an unreachable page would.
 * Records the URLs it was asked about.
 */
export class FakeLiveChecker implements LiveChecker {
  urls: string[] = [];
  results: Record<string, LiveCheck[]>;
  images: Record<string, boolean> = {};

  constructor(results: Record<string, LiveCheck[]> = {}) {
    this.results = results;
  }

  async check(url: string) {
    this.urls.push(url);
    return structuredClone(this.results[url] ?? [{ ok: false, message: 'page loads: unreachable' }]);
  }

  /** Each page's link card, by URL. Any other page's card is empty, as an unreachable page's would be. */
  cards: Record<string, LinkCard> = {};

  async card(url: string) {
    return { ...this.cards[url] };
  }

  /** Short link pages that are live, by URL, and the path each sends to. */
  live: Record<string, string> = {};

  async redirects(url: string, to: string) {
    const path = new URL(url).pathname;
    const goes = this.live[url];
    if (goes === undefined) return { ok: false, message: `${path} isn't live yet (404). It works once the site is deployed` };
    return goes === to ? { ok: true, message: `${path} goes to ${to}` } : { ok: false, message: `${path} goes to ${goes}, not ${to}` };
  }

  async imageLoads(url: string) {
    this.urls.push(url);
    const path = new URL(url).pathname;
    const ok = this.images[url] ?? false;
    return { ok, message: `${path} loads (${ok ? '200, image/png' : '404, no type'})` };
  }
}

export class MemoryShortLinks implements ShortLinks {
  links: Record<string, ShortLink>;

  constructor(links: Record<string, ShortLink> = {}) {
    this.links = structuredClone(links);
  }

  async all() {
    return structuredClone(this.links);
  }

  async add(code: string, link: ShortLink) {
    if (code in this.links) throw new Refused(`The short link code "${code}" is taken.`);
    this.links[code] = { ...link };
  }
}

/** Holds queued posts in memory for use-case tests. */
export class FakeScheduler implements Scheduler {
  waiting = new Map<string, Outgoing>();
  refuse?: string;
  /** What `status` answers per id. Ids in `waiting` but not here are waiting; any other id is gone. */
  statuses: Record<string, QueueStatus> = {};
  #ids = 0;

  async schedule(post: Outgoing) {
    if (this.refuse) throw new Refused(this.refuse);
    const id = `buffer-${++this.#ids}`;
    this.waiting.set(id, structuredClone(post));
    return id;
  }

  async cancel(id: string) {
    this.waiting.delete(id);
  }

  async status(ids: string[]) {
    return Object.fromEntries(ids.map((id): [string, QueueStatus] => [id, this.statuses[id] ?? (this.waiting.has(id) ? { kind: 'waiting' } : { kind: 'gone' })]));
  }
}

/** The start of a PNG: the signature and the header chunk, which holds the size. Enough to read back its size. */
export function pngHeader({ width, height }: Size): Uint8Array {
  const out = new Uint8Array(24);
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(out.buffer).setUint32(16, width);
  new DataView(out.buffer).setUint32(20, height);
  return out;
}

/** "Renders" every figure as `figure` sized, recording what it was asked. Rejects with `fail` when set. */
export class FakeRenderer implements ImageRenderer {
  calls: { target: RenderTarget; theme: Theme }[] = [];
  figure: Size;
  fail: Error | undefined;

  constructor(figure: Size = { width: 680, height: 340 }) {
    this.figure = figure;
  }

  async render(target: RenderTarget, options: { theme: Theme; size: (figure: Size) => Size }) {
    this.calls.push({ target, theme: options.theme });
    if (this.fail) throw this.fail;
    return { png: pngHeader(options.size(this.figure)), figure: this.figure };
  }
}

export class MemoryVoiceLog implements VoiceLog {
  entries: Feedback[];

  constructor(entries: Feedback[] = []) {
    this.entries = structuredClone(entries);
  }

  async add(entries: Feedback[]) {
    this.entries.push(...structuredClone(entries));
  }

  async list() {
    return structuredClone(this.entries);
  }
}
