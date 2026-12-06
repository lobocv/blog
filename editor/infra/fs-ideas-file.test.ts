import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { MemoryIdeasFile } from '../app/testing/fakes.ts';
import { ideasFileContract } from './contracts/ideas-file.ts';
import { FsIdeasFile, FsThoughtsFile } from './fs-ideas-file.ts';
import { testTempDir } from './test-temp.ts';

ideasFileContract('memory', async () => new MemoryIdeasFile());
ideasFileContract('file', async () => new FsIdeasFile(await testTempDir('ideas-')));
ideasFileContract('thoughts file', async () => new FsThoughtsFile(await testTempDir('thoughts-')));

it('writes writing/ideas.md', async () => {
  const root = await testTempDir('ideas-');
  await new FsIdeasFile(root).update(() => 'x');
  expect(await readFile(join(root, 'writing/ideas.md'), 'utf8')).toBe('x');
});

it('writes writing/thoughts.md', async () => {
  const root = await testTempDir('thoughts-');
  await new FsThoughtsFile(root).update(() => 'x');
  expect(await readFile(join(root, 'writing/thoughts.md'), 'utf8')).toBe('x');
});

it('creates no file when nothing changes', async () => {
  const root = await testTempDir('ideas-');
  expect(await new FsIdeasFile(root).update((t) => t)).toBe('');
  await expect(readFile(join(root, 'writing/ideas.md'), 'utf8')).rejects.toThrow();
});
