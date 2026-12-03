import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { replaceFile, WriteQueue } from './file-writes.ts';

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe('file writes', () => {
  it('replaceFile leaves only the file it wrote', async () => {
    const root = await mkdtemp(join(tmpdir(), 'file-writes-'));
    roots.push(root);
    const path = join(root, 'data.txt');

    await replaceFile(path, 'first');
    await replaceFile(path, 'second');

    expect(await readFile(path, 'utf8')).toBe('second');
    expect(await readdir(root)).toEqual(['data.txt']);
  });

  it('runs work for one key in the order asked', async () => {
    const queue = new WriteQueue();
    const order: number[] = [];

    await Promise.all([1, 2, 3].map((value) => queue.run('article', async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      order.push(value);
    })));

    expect(order).toEqual([1, 2, 3]);
  });

  it("carries on after a failure", async () => {
    const queue = new WriteQueue();
    const failure = new Error('disk unavailable');
    let laterRan = false;

    const first = queue.run('article', async () => { throw failure; });
    const second = queue.run('article', async () => { laterRan = true; });

    await expect(first).rejects.toBe(failure);
    await expect(second).resolves.toBeUndefined();
    expect(laterRan).toBe(true);
  });
});
