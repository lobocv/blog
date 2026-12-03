// Standalone posts as writing/social/<id>/post.json, next to their share state (share.json and the
// ready-to-paste texts, which FsShareStore writes in the same folder). Committed, like the blog
// posts' share folders.
import { mkdir, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { SocialStore } from '../../app/ports.ts';
import { isSlug } from '../../domain/post.ts';
import type { Standalone } from '../../domain/social/standalone.ts';
import { replaceFile, WriteQueue } from '../file-writes.ts';

const Thought = z.object({ date: z.string().optional(), text: z.string(), series: z.string().optional() });
const Post = z.looseObject({ id: z.string(), source: z.looseObject({ kind: z.literal('thought'), thought: Thought }), created: z.string() });

export class FsSocialStore implements SocialStore {
  readonly #dir: string;
  readonly #writes = new WriteQueue();

  constructor(root: string) {
    this.#dir = join(root, 'writing/social');
  }

  async standalones(): Promise<Standalone[]> {
    const names = await readdir(this.#dir).catch((err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') return [];
      throw err;
    });
    const all = await Promise.all(names.filter(isSlug).map((id) => this.standalone(id)));
    return all.filter((s): s is Standalone => Boolean(s)).sort((a, b) => b.id.localeCompare(a.id));
  }

  async standalone(id: string): Promise<Standalone | undefined> {
    if (!isSlug(id)) return undefined;
    const text = await readFile(join(this.#dir, id, 'post.json'), 'utf8').catch((err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return undefined;
      throw err;
    });
    if (text === undefined) return undefined;
    // A folder whose post.json can't be read isn't listed, rather than breaking the whole list.
    const parsed = Post.safeParse(JSON.parse(text));
    return parsed.success && parsed.data.id === id ? (parsed.data as Standalone) : undefined;
  }

  async saveStandalone(s: Standalone) {
    if (!isSlug(s.id)) throw new Error(`"${s.id}" can't be a folder name.`);
    const dir = join(this.#dir, s.id);
    const path = join(dir, 'post.json');
    await this.#writes.run(s.id, async () => {
      await mkdir(dir, { recursive: true });
      await replaceFile(path, `${JSON.stringify(s, null, 2)}\n`);
    });
  }
}
