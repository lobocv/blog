import { describe, expect, it } from 'vitest';
import { createDraft } from './create-draft.ts';
import { deleteDraft } from './delete-draft.ts';
import { NotFound, PostChanged, Refused } from './errors.ts';
import { listPosts } from './list-posts.ts';
import { openPost } from './open-post.ts';
import { savePost } from './save-post.ts';
import { FakeClock, MemoryPostLibrary, MemoryThreadStore } from './testing/fakes.ts';

const draft = '---\ntitle: A draft\ndraft: true\n---\none two';
const live = '---\ntitle: Live\ndraft: false\n---\nthree';

const library = () => new MemoryPostLibrary({ a: draft, live });

describe('listPosts', () => {
  it('lists drafts, then published posts', async () => {
    expect((await listPosts(library())()).map((d) => [d.slug, d.draft])).toEqual([
      ['a', true],
      ['live', false],
    ]);
  });
});

describe('openPost', () => {
  it('returns the text and its path', async () => {
    expect(await openPost(library())('a')).toEqual({ slug: 'a', name: 'src/content/articles/a/index.mdx', text: draft });
  });

  it.each(['missing', '../a'])('refuses %j', async (slug) => {
    await expect(openPost(library())(slug)).rejects.toBeInstanceOf(NotFound);
  });
});

describe('savePost', () => {
  it('writes the text', async () => {
    const lib = library();
    const text = '---\ntitle: A draft\ndraft: true\n---\nnew';
    await savePost(lib, new MemoryThreadStore())('a', text, draft);
    expect((await lib.read('a'))?.text).toBe(text);
  });

  it('refuses to newly publish an incomplete article or clear a live summary', async () => {
    const lib = library();
    const original = await lib.read('a');
    const save = savePost(lib, new MemoryThreadStore());
    const incomplete = [
      '---\ntitle: T\ndraft: false\n---\nBody',
      '---\ntitle: T\ndraft: false\ndate: 2026-99-99\nsummary: "S"\n---\nBody',
      '---\ndraft: false\ndate: 2021-08-01\nsummary: "S"\n---\nBody',
    ];
    for (const text of incomplete) {
      const refused = save('a', text, original!.text);
      await expect(refused).rejects.toBeInstanceOf(Refused);
      await expect(refused).rejects.toThrow('A published article needs a title, a date and a summary, so "a" wasn\'t saved.');
      expect((await lib.read('a'))?.text).toBe(original?.text);
    }
    expect(lib.writes).toEqual([]);

    const liveText = '---\ntitle: T\ndraft: false\ndate: 2021-08-01\nsummary: "S"\n---\nBody';
    await lib.write('a', liveText);
    await expect(save('a', liveText.replace('summary: "S"\n', ''), liveText)).rejects.toBeInstanceOf(Refused);
    expect((await lib.read('a'))?.text).toBe(liveText);
    const repaired = `${liveText}More body`;
    await save('a', repaired, liveText);
    expect((await lib.read('a'))?.text).toBe(repaired);
  });

  it('saves an article that was already published without a summary', async () => {
    const lib = new MemoryPostLibrary({ a: '---\ntitle: T\ndraft: false\n---\nBody' });
    const updated = '---\ntitle: T\ndraft: false\n---\nMore body';
    await savePost(lib, new MemoryThreadStore())('a', updated, '---\ntitle: T\ndraft: false\n---\nBody');
    expect((await lib.read('a'))?.text).toBe(updated);
  });

  it("refuses a save over text it wasn't based on", async () => {
    const lib = library();
    const refused = savePost(lib, new MemoryThreadStore())('a', '---\ntitle: Mine\ndraft: true\n---\nmine', 'stale');
    await expect(refused).rejects.toBeInstanceOf(PostChanged);
    await expect(refused).rejects.toMatchObject({ text: draft });
    expect(lib.writes).toEqual([]);
  });

  it("doesn't recreate a deleted post", async () => {
    const lib = library();
    await expect(savePost(lib, new MemoryThreadStore())('gone', 'text', 'x')).rejects.toBeInstanceOf(NotFound);
    expect(lib.writes).toEqual([]);
  });
});

describe('deleteDraft', () => {
  it('removes a draft', async () => {
    const lib = library();
    await deleteDraft(lib)('a');
    expect(lib.removed).toEqual(['a']);
  });

  it('refuses a published post', async () => {
    const lib = library();
    await expect(deleteDraft(lib)('live')).rejects.toBeInstanceOf(Refused);
    expect(lib.removed).toEqual([]);
  });

  it.each(['missing', '..'])('refuses %j', async (slug) => {
    await expect(deleteDraft(library())(slug)).rejects.toBeInstanceOf(NotFound);
  });
});

describe('createDraft', () => {
  it('writes a dated draft named after the title, and returns its slug', async () => {
    const lib = library();
    const slug = await createDraft(lib, new FakeClock())('The Plugin Pattern');
    expect(slug).toBe('plugin_pattern');
    expect((await lib.read('plugin_pattern'))?.text).toMatch(/^---\ntitle: "The Plugin Pattern"\ndraft: true\ndate: \d{4}-\d{2}-\d{2}\n---\n/);
  });

  it.each([['', 'a letter'], ['!!', 'a letter'], ['A', 'already a post']])('refuses %j', async (t, why) => {
    await expect(createDraft(library(), new FakeClock())(t)).rejects.toThrow(why);
  });
});
