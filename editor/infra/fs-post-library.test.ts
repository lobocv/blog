import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryPostLibrary } from '../app/testing/fakes.ts';
import { postLibraryContract } from './contracts/post-library.ts';
import { FsPostLibrary } from './fs-post-library.ts';
import { testTempDir } from './test-temp.ts';

/** A temporary repo with the given files. */
async function repo(files: Record<string, string>) {
  const root = await testTempDir('editor-repo-');
  await mkdir(join(root, 'src/content/articles'), { recursive: true });
  for (const [path, text] of Object.entries(files)) {
    await mkdir(join(root, path, '..'), { recursive: true });
    await writeFile(join(root, path), text);
  }
  return root;
}

const postFiles = (posts: Record<string, string>) =>
  Object.fromEntries(Object.entries(posts).map(([slug, text]) => [`src/content/articles/${slug}/index.md`, text]));

postLibraryContract(
  'memory',
  async (posts) => new MemoryPostLibrary(posts),
  async (lib, slug, text) => lib.editOutside(slug, text),
);
const roots = new WeakMap<FsPostLibrary, string>();
postLibraryContract(
  'files',
  async (posts) => {
    const root = await repo(postFiles(posts));
    const lib = new FsPostLibrary(root);
    roots.set(lib, root);
    return lib;
  },
  // As editors do: write a new file and rename it over the post.
  async (lib, slug, text) => {
    const path = join(roots.get(lib)!, lib.pathOf(slug));
    await writeFile(`${path}.swp`, text);
    await rename(`${path}.swp`, path);
  },
);

describe('FsPostLibrary', () => {
  afterEach(() => vi.useRealTimers());

  it('prefers index.mdx and skips folders without a post', async () => {
    const root = await repo({ 'src/content/articles/a/index.mdx': 'mdx', 'src/content/articles/empty/notes.txt': 'x' });
    const lib = new FsPostLibrary(root);
    expect((await lib.list()).map((p) => p.slug)).toEqual(['a']);
    expect(lib.pathOf('a')).toBe('src/content/articles/a/index.mdx');
  });

  it('starts a new post as index.mdx', async () => {
    const root = await repo({});
    const lib = new FsPostLibrary(root);
    await lib.write('a', 'new');
    expect(await readdir(join(root, 'src/content/articles/a'))).toEqual(['index.mdx']);
    expect(lib.pathOf('a')).toBe('src/content/articles/a/index.mdx');
  });

  it('writes in place and leaves no temporary file', async () => {
    const root = await repo(postFiles({ a: 'old' }));
    const lib = new FsPostLibrary(root);
    await Promise.all([lib.write('a', 'one'), lib.write('a', 'two')]);
    expect(await readFile(join(root, 'src/content/articles/a/index.md'), 'utf8')).toBe('two');
    expect(await readdir(join(root, 'src/content/articles/a'))).toEqual(['index.md']);
  });

  it("moves a removed post's files to .trash, keeping their repo paths", async () => {
    const root = await repo({
      'src/content/articles/a/index.md': 'post',
      'src/content/articles/a/figure.svg': '<svg/>',
      'writing/articles/a/brief.md': 'brief',
      'writing/articles/a/local/threads.json': 'threads',
      'public/posts/a/img.png': 'png',
      'writing/articles/b/brief.md': 'other brief',
    });
    await new FsPostLibrary(root).remove('a');

    const [entry] = await readdir(join(root, '.trash'));
    expect(entry).toMatch(/^a-\d{4}-/);
    const trash = join(root, '.trash', entry);
    expect(await readFile(join(trash, 'src/content/articles/a/figure.svg'), 'utf8')).toBe('<svg/>');
    expect(await readFile(join(trash, 'writing/articles/a/brief.md'), 'utf8')).toBe('brief');
    expect(await readFile(join(trash, 'writing/articles/a/local/threads.json'), 'utf8')).toBe('threads');
    expect(await readFile(join(trash, 'public/posts/a/img.png'), 'utf8')).toBe('png');
    for (const gone of ['src/content/articles/a', 'writing/articles/a', 'public/posts/a']) expect(existsSync(join(root, gone))).toBe(false);
    expect(existsSync(join(root, 'writing/articles/b/brief.md'))).toBe(true);
  });

  it('puts every file back when a move fails part way', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-01T10:00:00.000Z'));
    const entry = 'a-2026-12-01T10-00-00-000Z';
    // A file where the trash needs a folder, so moving the writing folder fails after the article has moved.
    const root = await repo({
      'src/content/articles/a/index.md': 'post',
      'writing/articles/a/brief.md': 'brief',
      [`.trash/${entry}/writing`]: 'in the way',
    });

    await expect(new FsPostLibrary(root).remove('a')).rejects.toThrow('Couldn\'t delete "a", so it\'s as it was.');

    expect(existsSync(join(root, 'src/content/articles/a/index.md'))).toBe(true);
    expect(existsSync(join(root, 'writing/articles/a/brief.md'))).toBe(true);
    expect(existsSync(join(root, '.trash', entry, 'src/content/articles/a'))).toBe(false);
  });
});
