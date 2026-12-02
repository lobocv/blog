import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { MemorySocialStore } from '../../app/testing/fakes.ts';
import { socialStoreContract } from '../contracts/social-store.ts';
import { FsSocialStore } from './fs-social-store.ts';

socialStoreContract('memory', async () => new MemorySocialStore());
socialStoreContract('files', async () => new FsSocialStore(await mkdtemp(join(tmpdir(), 'social-'))));

it('writes writing/social/<id>/post.json, and skips folders it cannot read', async () => {
  const root = await mkdtemp(join(tmpdir(), 'social-'));
  const store = new FsSocialStore(root);
  await store.saveStandalone({ id: '2026-11-28-a', source: { kind: 'thought', thought: { text: 'A' } }, created: 'x' });
  expect(JSON.parse(await readFile(join(root, 'writing/social/2026-11-28-a/post.json'), 'utf8')).id).toBe('2026-11-28-a');
  await mkdir(join(root, 'writing/social/2026-11-28-broken'), { recursive: true });
  await writeFile(join(root, 'writing/social/2026-11-28-broken/post.json'), '{"id": 1}');
  expect((await store.standalones()).map((s) => s.id)).toEqual(['2026-11-28-a']);
});
