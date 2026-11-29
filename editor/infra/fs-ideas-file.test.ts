import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { MemoryIdeasFile } from '../app/testing/fakes.ts';
import { ideasFileContract } from './contracts/ideas-file.ts';
import { FsIdeasFile, FsThoughtsFile } from './fs-ideas-file.ts';

ideasFileContract('memory', async () => new MemoryIdeasFile());
ideasFileContract('file', async () => new FsIdeasFile(await mkdtemp(join(tmpdir(), 'ideas-'))));
ideasFileContract('thoughts file', async () => new FsThoughtsFile(await mkdtemp(join(tmpdir(), 'thoughts-'))));

it('writes writing/ideas.md', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ideas-'));
  await new FsIdeasFile(root).write('x');
  expect(await readFile(join(root, 'writing/ideas.md'), 'utf8')).toBe('x');
});

it('writes writing/thoughts.md', async () => {
  const root = await mkdtemp(join(tmpdir(), 'thoughts-'));
  await new FsThoughtsFile(root).write('x');
  expect(await readFile(join(root, 'writing/thoughts.md'), 'utf8')).toBe('x');
});
