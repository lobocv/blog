import { describe, expect, it } from 'vitest';
import { NotFound, Refused } from './errors.ts';
import { writeFirstDraft } from './first-draft.ts';
import { MemoryPostLibrary } from './testing/fakes.ts';

describe('writeFirstDraft', () => {
  it("writes Claude's first text below the front matter and returns the post", async () => {
    const library = new MemoryPostLibrary({ a: '---\ndraft: true\n---\n' });
    const text = await writeFirstDraft(library)('a', '### Why\n\n<!-- fragments -->');
    expect(text).toBe('---\ndraft: true\n---\n\n### Why\n\n<!-- fragments -->\n');
    expect(library.writes).toEqual([['a', text]]);
  });

  it('replaces an outline with the first draft written from it', async () => {
    const library = new MemoryPostLibrary({ a: '---\ndraft: true\n---\n\n### Why\n\n<!-- fragments -->\n\n@@ figure here?\n' });
    const text = await writeFirstDraft(library)('a', '### Why\n\nThe draft.');
    expect(text).toBe('---\ndraft: true\n---\n\n### Why\n\nThe draft.\n');
  });

  it('refuses once the post has prose, so later changes go through suggestions', async () => {
    const library = new MemoryPostLibrary({ a: '---\ndraft: true\n---\nCalvin wrote this.\n' });
    await expect(writeFirstDraft(library)('a', '### Why')).rejects.toThrow(Refused);
    expect(library.writes).toEqual([]);
  });

  it('refuses an empty draft and a missing post', async () => {
    const library = new MemoryPostLibrary({ a: '---\ndraft: true\n---\n' });
    await expect(writeFirstDraft(library)('a', '  \n')).rejects.toThrow(Refused);
    await expect(writeFirstDraft(library)('nope', '### Why')).rejects.toThrow(NotFound);
  });
});
