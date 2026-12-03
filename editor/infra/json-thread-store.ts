// Threads and a subject's Claude session as one JSON file per subject, at the path the caller
// gives (eg writing/articles/<slug>/local/threads.json): pretty printed, so they are easy to read by hand.
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { ThreadStore } from '../app/ports.ts';
import type { Thread } from '../domain/thread.ts';

/** The file's shape. `session` is the post's Claude session id. */
type File = { threads: Thread[]; session?: string };

export class JsonThreadStore implements ThreadStore {
  readonly #root: string;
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

  async save(slug: string, threads: Thread[]) {
    await this.#write(slug, { ...(await this.#read(slug)), threads });
  }

  async session(slug: string) {
    return (await this.#read(slug)).session;
  }

  async saveSession(slug: string, session: string) {
    await this.#write(slug, { ...(await this.#read(slug)), session });
  }

  // Temporary file then rename, so a crash mid-write never leaves half a file. A unique name per
  // write, so two writes at once never share one.
  async #write(slug: string, file: File) {
    const { threads, session } = file;
    const path = this.#path(slug);
    await mkdir(dirname(path), { recursive: true });
    const tmp = `${path}.${randomUUID()}.tmp`;
    await writeFile(tmp, `${JSON.stringify({ threads, session }, null, 2)}\n`, 'utf8');
    await rename(tmp, path);
  }
}
