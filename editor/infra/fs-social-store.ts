// Standalone posts as writing/social/<id>/post.json, next to their share state (share.json and the
// ready-to-paste texts, which FsShareStore writes in the same folder). The folder is gitignored:
// unposted drafts can be about private work (eg Trellis), and this repo is public.
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { SocialStore } from '../app/ports.ts';
import { isSlug } from '../domain/post.ts';
import type { Standalone } from '../domain/social/standalone.ts';

const Thought = z.object({ date: z.string().optional(), text: z.string(), series: z.string().optional() });
const Post = z.looseObject({ id: z.string(), source: z.looseObject({ kind: z.literal('thought'), thought: Thought }), created: z.string() });

export class FsSocialStore implements SocialStore {
  readonly #dir: string;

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

  async addStandalone(s: Standalone) {
    if (!isSlug(s.id)) throw new Error(`"${s.id}" can't be a folder name.`);
    const dir = join(this.#dir, s.id);
    await mkdir(dir, { recursive: true });
    const path = join(dir, 'post.json');
    const tmp = `${path}.${randomUUID()}.tmp`;
    await writeFile(tmp, `${JSON.stringify(s, null, 2)}\n`);
    await rename(tmp, path);
  }
}
