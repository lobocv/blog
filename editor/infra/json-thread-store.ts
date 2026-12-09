// Threads and a subject's Claude session as one JSON file per subject, at the path the caller
// gives (eg writing/articles/<slug>/local/threads.json): pretty printed, so they are easy to read by hand.
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { ThreadStore } from '../app/ports.ts';
import type { Thread } from '../domain/thread.ts';
import { replaceFile, WriteQueue } from './file-writes.ts';

/** The file's shape. `session` is the post's Claude session id. */
type File = { threads: Thread[]; session?: string };

export class JsonThreadStore implements ThreadStore {
  readonly #root: string;
  readonly #writes = new WriteQueue();
  readonly #file: (key: string) => string;

  /** `file` gives each subject's file, relative to the repo. */
  constructor(root: string, file: (key: string) => string) {
    this.#root = root;
    this.#file = file;
  }

  #path(slug: string) {
    return join(this.#root, this.#file(slug));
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

  // Read, change and write as one queued step, so nothing saved at the same moment is lost.
  update<R extends Thread[] | undefined>(slug: string, change: (current: Thread[]) => R | Promise<R>): Promise<R> {
    return this.#writes.run(slug, async () => {
      const file = await this.#read(slug);
      const threads = await change(file.threads);
      if (threads) await this.#write(slug, { ...file, threads });
      return threads;
    });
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
