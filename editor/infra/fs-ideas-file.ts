import { mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { IdeasFile, ThoughtsFile } from '../app/ports.ts';
import { replaceFile, WriteQueue } from './file-writes.ts';

/** `writing/ideas.md` under the repo `root` (or `file`, another list in the same format). */
export class FsIdeasFile implements IdeasFile {
  readonly #path: string;
  readonly #writes = new WriteQueue();

  constructor(root: string, file = 'writing/ideas.md') {
    this.#path = join(root, file);
  }

  read() {
    return readFile(this.#path, 'utf8').catch((err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') return '';
      throw err;
    });
  }

  update(change: (current: string) => string) {
    return this.#writes.run(this.#path, async () => {
      const current = await this.read();
      const next = change(current);
      if (next === current) return next;
      await mkdir(dirname(this.#path), { recursive: true });
      await replaceFile(this.#path, next);
      return next;
    });
  }
}

/** `writing/thoughts.md` under the repo `root`. */
export class FsThoughtsFile extends FsIdeasFile implements ThoughtsFile {
  constructor(root: string) {
    super(root, 'writing/thoughts.md');
  }
}
