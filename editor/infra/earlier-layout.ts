// Moves files from the folders used before writing/articles/<slug>/ into it when the editor starts.
// Threads and Claude sessions are gitignored, so they exist only on the machine that wrote them and
// git can't move them. A file whose new place is taken is left alone, never overwritten.
import { existsSync } from 'node:fs';
import { mkdir, readdir, rename } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { isSlug } from '../domain/post.ts';
import { ARTICLE_WRITING_FOLDER } from './fs-post-library.ts';

const MOVES: { from: string; ext: string; to: (slug: string) => string }[] = [
  { from: 'writing/threads', ext: '.json', to: (slug) => `${ARTICLE_WRITING_FOLDER}/${slug}/local/threads.json` },
  { from: 'writing/threads/share', ext: '.json', to: (slug) => `${ARTICLE_WRITING_FOLDER}/${slug}/local/share-threads.json` },
  { from: 'writing/briefs', ext: '.md', to: (slug) => `${ARTICLE_WRITING_FOLDER}/${slug}/brief.md` },
];

/** Repo paths moved and old paths kept because their new files already exist. */
export async function moveFromEarlierLayout(root: string): Promise<{ moved: string[]; kept: string[] }> {
  const moved: string[] = [];
  const kept: string[] = [];

  for (const move of MOVES) {
    const entries = await readdir(join(root, move.from), { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });

    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith(move.ext)) continue;
      const slug = entry.name.slice(0, -move.ext.length);
      if (!isSlug(slug)) continue;

      const oldPath = `${move.from}/${entry.name}`;
      const destination = join(root, move.to(slug));
      if (existsSync(destination)) {
        kept.push(oldPath);
        continue;
      }

      await mkdir(dirname(destination), { recursive: true });
      await rename(join(root, oldPath), destination);
      moved.push(oldPath);
    }
  }

  return { moved, kept };
}
