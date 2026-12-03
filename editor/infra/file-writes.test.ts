import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { replaceFile, WriteQueue } from './file-writes.ts';
import { testTempDir } from './test-temp.ts';

describe('file writes', () => {
  it('replaceFile leaves only the file it wrote', async () => {
    const root = await testTempDir('file-writes-');
    const path = join(root, 'data.txt');

    await replaceFile(path, 'first');
    await replaceFile(path, 'second');

    expect(await readFile(path, 'utf8')).toBe('second');
    expect(await readdir(root)).toEqual(['data.txt']);
  });

  it('runs work for one key in the order asked', async () => {
    const queue = new WriteQueue();
    const order: number[] = [];

    // Earlier tasks wait longer, so they only finish first if each waits for the one before.
    const delays = { 1: 15, 2: 10, 3: 5 };

    await Promise.all(([1, 2, 3] as const).map((value) => queue.run('article', async () => {
      await new Promise((resolve) => setTimeout(resolve, delays[value]));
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
