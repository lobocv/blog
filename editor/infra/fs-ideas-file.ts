import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { IdeasFile, ThoughtsFile } from '../app/ports.ts';

/** `writing/ideas.md` under the repo `root` (or `file`, another list in the same format). */
export class FsIdeasFile implements IdeasFile {
  readonly #path: string;

  constructor(root: string, file = 'writing/ideas.md') {
    this.#path = join(root, file);
  }

  read() {
    return readFile(this.#path, 'utf8').catch((err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') return '';
      throw err;
    });
  }

  // Through a temporary file, so /idea in a terminal never reads a half-written file.
  async write(text: string) {
    await mkdir(dirname(this.#path), { recursive: true });
    const tmp = `${this.#path}.${process.pid}.tmp`;
    await writeFile(tmp, text, 'utf8');
    await rename(tmp, this.#path);
  }
}

/** `writing/thoughts.md` under the repo `root`. */
export class FsThoughtsFile extends FsIdeasFile implements ThoughtsFile {
  constructor(root: string) {
    super(root, 'writing/thoughts.md');
  }
}
