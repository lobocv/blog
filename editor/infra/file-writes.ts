// How the editor's adapters write files: through a temporary file renamed into place, one write
// at a time per file, so nothing reads half a file and no write is lost.
import { randomUUID } from 'node:crypto';
import { rename, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

/**
 * Writes `data` to a hidden temporary file beside `path`, named for this write alone, then renames it over `path`.
 * `beforeRename` runs once the temporary file is written, so it doesn't run when that write fails.
 */
export async function replaceFile(path: string, data: string | Uint8Array, beforeRename?: () => void): Promise<void> {
  const tmp = join(dirname(path), `.${basename(path)}.${randomUUID()}.tmp`);
  await writeFile(tmp, data);
  beforeRename?.();
  await rename(tmp, path);
}

/** Runs work one at a time per key (eg an article's slug), in the order asked. A failure doesn't stop the queue. */
export class WriteQueue {
  #last = new Map<string, Promise<unknown>>();

  run<T>(key: string, work: () => Promise<T>): Promise<T> {
    const next = (this.#last.get(key) ?? Promise.resolve()).then(work, work);
    this.#last.set(key, next);
    return next;
  }
}
