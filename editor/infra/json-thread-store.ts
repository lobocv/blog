// Threads and the post's Claude session as writing/threads/<slug>.json: pretty printed, so they
// are easy to read by hand. The folder is gitignored.
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { ThreadStore } from '../app/ports.ts';
import type { Thread } from '../domain/thread.ts';
import { replaceFile, WriteQueue } from './file-writes.ts';

/** The file's shape. `session` is the post's Claude session id. */
type File = { threads: Thread[]; session?: string };

export class JsonThreadStore implements ThreadStore {
  readonly #root: string;
  readonly #folder: string;
  readonly #writes = new WriteQueue();

  /** `folder` is relative to the repo: writing/threads for the posts, writing/threads/share for the share page. */
  constructor(root: string, folder = 'writing/threads') {
    this.#root = root;
    this.#folder = folder;
  }

  #path(slug: string) {
    return join(this.#root, this.#folder, `${slug}.json`);
  }

  async #read(slug: string): Promise<File> {
    const text = await readFile(this.#path(slug), 'utf8').catch((err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') return undefined;
      throw err;
    });
    return text === undefined ? { threads: [] } : { threads: [], ...(JSON.parse(text) as Partial<File>) };
  }

  async load(slug: string): Promise<Thread[]> {
    return (await this.#read(slug)).threads;
  }

  async save(slug: string, threads: Thread[]) {
    // Read and write as one queued step, so a session saved at the same moment isn't lost.
    await this.#writes.run(slug, async () => this.#write(slug, { ...(await this.#read(slug)), threads }));
  }

  async session(slug: string) {
    return (await this.#read(slug)).session;
  }

  async saveSession(slug: string, session: string) {
    await this.#writes.run(slug, async () => this.#write(slug, { ...(await this.#read(slug)), session }));
  }

  async #write(slug: string, file: File) {
    const { threads, session } = file;
    const path = this.#path(slug);
    await mkdir(dirname(path), { recursive: true });
    await replaceFile(path, `${JSON.stringify({ threads, session }, null, 2)}\n`);
  }
}
