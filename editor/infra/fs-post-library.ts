import { existsSync, readFileSync, watch } from 'node:fs';
import { cp, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative } from 'node:path';
import type { PostLibrary } from '../app/ports.ts';

/** Where articles live, relative to the repo root. */
export const ARTICLES_FOLDER = 'src/content/articles';
/** Each article's writing that never ships (its brief, share state and threads in local/), relative to the repo root. */
export const ARTICLE_WRITING_FOLDER = 'writing/articles';

/**
 * Articles as `src/content/articles/<slug>/index.md` (or `.mdx`) under the repo
 * `root`. Removed articles go to `<root>/.trash/` (gitignored) with their brief,
 * images and threads, laid out as in the repo so they can be moved back.
 */
export class FsPostLibrary implements PostLibrary {
  private root: string;
  private articles: string;
  /** Each open watch's last known text of its article, by slug. Library writes update it too, so a watch reports only outside changes. */
  private watches = new Map<string, Set<{ known: string | undefined }>>();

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
    return relative(this.root, this.file(slug) ?? join(this.articles, slug, 'index.md'));
  }

  // Write a temporary file and rename it over the post, so the dev server and
  // other editors never see a half-written file.
  async write(slug: string, text: string) {
    const path = this.file(slug) ?? join(this.articles, slug, 'index.md');
    const tmp = join(dirname(path), `.${basename(path)}.${process.pid}.tmp`);
    // A new post gets its own folder.
    await mkdir(dirname(path), { recursive: true });
    await writeFile(tmp, text, 'utf8');
    for (const w of this.watches.get(slug) ?? []) w.known = text;
    await rename(tmp, path);
  }

  // Watches the post's folder rather than the file: editors (and this library) replace the file
  // by renaming over it, which ends a watch on the file itself.
  watch(slug: string, onOutsideEdit: (text: string) => void) {
    const file = this.file(slug);
    // Read now, so an edit made straight after this call still counts as a change.
    const w = { known: file ? readFileSync(file, 'utf8') : undefined };
    const open = this.watches.get(slug) ?? new Set();
    this.watches.set(slug, open.add(w));
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async () => {
      const post = await this.read(slug).catch(() => undefined);
      if (!post || post.text === w.known) return;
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

  async remove(slug: string) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const trash = join(this.root, '.trash', `${slug}-${stamp}`);
    const owned = [`${ARTICLES_FOLDER}/${slug}`, `${ARTICLE_WRITING_FOLDER}/${slug}`, `public/posts/${slug}`];
    for (const rel of owned) {
      const from = join(this.root, rel);
      if (!existsSync(from)) continue;
      const to = join(trash, rel);
      await mkdir(dirname(to), { recursive: true });
      await cp(from, to, { recursive: true });
      await rm(from, { recursive: true });
    }
  }
}
