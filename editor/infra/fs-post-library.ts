import { existsSync, readFileSync, watch } from 'node:fs';
import { mkdir, readdir, readFile, rename, stat } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { NotFound, PostChanged } from '../app/errors.ts';
import type { PostLibrary } from '../app/ports.ts';
import { replaceFile, WriteQueue } from './file-writes.ts';

/** Where articles live, relative to the repo root. */
export const ARTICLES_FOLDER = 'src/content/articles';
/** A new post is MDX from the start, so figures (Astro components) can go in without renaming it. */
const NEW_POST_FILE = 'index.mdx';
/** Each article's writing that never ships (its brief, share state and threads in local/), relative to the repo root. */
export const ARTICLE_WRITING_FOLDER = 'writing/articles';

/**
 * Articles as `src/content/articles/<slug>/index.mdx` (or `.md`) under the repo
 * `root`. Removed articles go to `<root>/.trash/` (gitignored) with their brief,
 * images and threads, laid out as in the repo so they can be moved back.
 */
export class FsPostLibrary implements PostLibrary {
  private root: string;
  private articles: string;
  /** Each open watch's last known text of its post, by slug. This library's writes update it too, so a watch reports only others' changes. */
  private watches = new Map<string, Set<{ known: string | undefined; writing: boolean }>>();
  /** One write at a time per article. */
  private writes = new WriteQueue();

  constructor(root: string) {
    this.root = root;
    this.articles = join(root, ARTICLES_FOLDER);
  }

  private file(slug: string): string | undefined {
    return ['index.mdx', 'index.md'].map((f) => join(this.articles, slug, f)).find((p) => existsSync(p));
  }

  async list() {
    const posts = [];
    for (const slug of (await readdir(this.articles)).sort()) {
      const post = await this.read(slug);
      if (post) posts.push(post);
    }
    return posts;
  }

  async read(slug: string) {
    const path = this.file(slug);
    if (!path) return undefined;
    const [text, info] = await Promise.all([readFile(path, 'utf8'), stat(path)]);
    return { slug, text, modified: info.mtime };
  }

  pathOf(slug: string) {
    return relative(this.root, this.file(slug) ?? join(this.articles, slug, NEW_POST_FILE));
  }

  write(slug: string, text: string, base?: string) {
    return this.writes.run(slug, async () => {
      const path = this.file(slug) ?? join(this.articles, slug, NEW_POST_FILE);
      // Read again inside the queue, so a save never replaces an edit it hasn't seen.
      if (base !== undefined) {
        const current = existsSync(path) ? await readFile(path, 'utf8') : undefined;
        if (current === undefined) throw new NotFound(`No post named "${slug}".`);
        if (current !== base) throw new PostChanged(current);
      }
      // A new post gets its own folder.
      await mkdir(dirname(path), { recursive: true });
      // Each watch skips its checks while this write is in flight, so one that runs between the
      // temporary file and the rename can't report the old text as an outside edit. The rename
      // causes a watch event, so each watch must know this text by the time its check runs.
      const open = [...(this.watches.get(slug) ?? [])];
      for (const w of open) w.writing = true;
      try {
        await replaceFile(path, text);
        for (const w of open) w.known = text;
      } finally {
        for (const w of open) w.writing = false;
      }
    });
  }

  // Watches the post's folder rather than the file: editors (and this library) replace the file
  // by renaming over it, which ends a watch on the file itself.
  watch(slug: string, onOutsideEdit: (text: string) => void) {
    const file = this.file(slug);
    // Read now, so an edit made straight after this call still counts as a change.
    const w = { known: file ? readFileSync(file, 'utf8') : undefined, writing: false };
    const open = this.watches.get(slug) ?? new Set();
    this.watches.set(slug, open.add(w));
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async () => {
      if (w.writing) return;
      const post = await this.read(slug).catch(() => undefined);
      if (!post || w.writing || post.text === w.known) return;
      w.known = post.text;
      onOutsideEdit(post.text);
    };
    // One check per burst of events (a save is often several).
    const watcher = watch(join(this.articles, slug), () => {
      clearTimeout(timer);
      timer = setTimeout(() => void check(), 50);
    });
    watcher.on('error', () => {});
    return () => {
      clearTimeout(timer);
      watcher.close();
      open.delete(w);
    };
  }

  // Moves each of the post's paths into one .trash folder. If a move fails, the ones already moved
  // go back, so the draft is either deleted whole or left as it was.
  async remove(slug: string) {
    return this.writes.run(slug, async () => {
      const entry = `${slug}-${new Date().toISOString().replace(/[:.]/g, '-')}`;
      const trash = join(this.root, '.trash', entry);
      const owned = [`${ARTICLES_FOLDER}/${slug}`, `${ARTICLE_WRITING_FOLDER}/${slug}`, `public/posts/${slug}`];
      const moved: string[] = [];
      try {
        for (const rel of owned.filter((r) => existsSync(join(this.root, r)))) {
          await mkdir(dirname(join(trash, rel)), { recursive: true });
          await rename(join(this.root, rel), join(trash, rel));
          moved.push(rel);
        }
      } catch (err) {
        await this.putBack(slug, entry, moved, err);
      }
    });
  }

  /** Moves `moved` back out of `.trash/<entry>`, newest first, then rejects with why the delete failed. */
  private async putBack(slug: string, entry: string, moved: string[], cause: unknown): Promise<never> {
    try {
      for (const rel of moved.reverse()) await rename(join(this.root, '.trash', entry, rel), join(this.root, rel));
    } catch {
      throw new Error(`Couldn't delete "${slug}", and some of its files are left in .trash/${entry}.`, { cause });
    }
    throw new Error(`Couldn't delete "${slug}", so it's as it was.`, { cause });
  }
}
