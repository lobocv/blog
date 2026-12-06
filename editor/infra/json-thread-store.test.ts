import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { MemoryThreadStore } from '../app/testing/fakes.ts';
import { threadStoreContract } from './contracts/thread-store.ts';
import { JsonThreadStore } from './json-thread-store.ts';
import { testTempDir } from './test-temp.ts';

threadStoreContract('memory', async () => new MemoryThreadStore());
threadStoreContract('json files', async () => new JsonThreadStore(await testTempDir('threads-'), (key) => `threads/${key}.json`));

it('writes the file the caller names', async () => {
  const root = await testTempDir('threads-');
  await new JsonThreadStore(root, (key) => `writing/articles/${key}/local/threads.json`).update('a', () => []);
  expect(await readFile(join(root, 'writing/articles/a/local/threads.json'), 'utf8')).toBe('{\n  "threads": []\n}\n');
});

it('keeps the share threads in their own file', async () => {
  const root = await testTempDir('threads-');
  await new JsonThreadStore(root, (key) => `writing/articles/${key}/local/share-threads.json`).update('a', () => []);
  expect(await readFile(join(root, 'writing/articles/a/local/share-threads.json'), 'utf8')).toBe('{\n  "threads": []\n}\n');
  expect(await new JsonThreadStore(root, (key) => `writing/articles/${key}/local/threads.json`).load('a')).toEqual([]);
});
