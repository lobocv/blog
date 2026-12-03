import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { testTempDir } from './test-temp.ts';
import { moveFromEarlierLayout } from './earlier-layout.ts';

async function put(root: string, path: string, text: string) {
  const file = join(root, path);
  await mkdir(join(file, '..'), { recursive: true });
  await writeFile(file, text);
}

it('moves threads, share threads and briefs into each article folder', async () => {
  const root = await testTempDir('earlier-layout-');
  await put(root, 'writing/threads/a.json', 'article threads');
  await put(root, 'writing/threads/share/a.json', 'share threads');
  await put(root, 'writing/briefs/a.md', 'brief');

  const result = await moveFromEarlierLayout(root);

  expect(result).toEqual({
    moved: ['writing/threads/a.json', 'writing/threads/share/a.json', 'writing/briefs/a.md'],
    kept: [],
  });
  expect(await readFile(join(root, 'writing/articles/a/local/threads.json'), 'utf8')).toBe('article threads');
  expect(await readFile(join(root, 'writing/articles/a/local/share-threads.json'), 'utf8')).toBe('share threads');
  expect(await readFile(join(root, 'writing/articles/a/brief.md'), 'utf8')).toBe('brief');
});

it('leaves an old file where its new file already exists', async () => {
  const root = await testTempDir('earlier-layout-');
  await put(root, 'writing/threads/a.json', 'old threads');
  await put(root, 'writing/articles/a/local/threads.json', 'new threads');

  const result = await moveFromEarlierLayout(root);

  expect(result).toEqual({ moved: [], kept: ['writing/threads/a.json'] });
  expect(await readFile(join(root, 'writing/threads/a.json'), 'utf8')).toBe('old threads');
  expect(await readFile(join(root, 'writing/articles/a/local/threads.json'), 'utf8')).toBe('new threads');
});

it('moves nothing when there are no earlier files', async () => {
  const root = await testTempDir('earlier-layout-');
  await put(root, 'writing/briefs/.gitkeep', '');

  const result = await moveFromEarlierLayout(root);

  expect(result).toEqual({ moved: [], kept: [] });
  expect(existsSync(join(root, 'writing/briefs/.gitkeep'))).toBe(true);
  expect(existsSync(join(root, 'writing/articles'))).toBe(false);
});
