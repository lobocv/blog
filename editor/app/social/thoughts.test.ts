import { describe, expect, it } from 'vitest';
import { Refused } from '../errors.ts';
import { addThought, listThoughts, moveThoughtToIdeas, removeThought } from './thoughts.ts';
import { FakeClock, MemoryIdeasFile } from '../testing/fakes.ts';

const md = '# Thoughts\n\n## Thoughts\n\n- 2026-11-21: [trellis] Graphs beat grep\n';

describe('thoughts', () => {
  it('lists, adds dated thoughts at the top, and removes them', async () => {
    const file = new MemoryIdeasFile(md);
    expect(await listThoughts(file)()).toEqual([{ date: '2026-11-21', text: 'Graphs beat grep', series: 'trellis' }]);
    const added = await addThought(file, new FakeClock())('Reviews are a symptom');
    expect(added[0]).toEqual({ date: '2026-11-25', text: 'Reviews are a symptom' });
    expect(await removeThought(file)(added[1])).toEqual([added[0]]);
  });

  it('refuses an empty thought', async () => {
    await expect(addThought(new MemoryIdeasFile(), new FakeClock())('  ')).rejects.toThrow(Refused);
  });

  it('moves a thought to the ideas, keeping its date and series', async () => {
    const thoughts = new MemoryIdeasFile(md);
    const ideas = new MemoryIdeasFile('# Ideas\n\n## Ideas\n\n- 2026-11-19: Older idea\n');
    const left = await moveThoughtToIdeas({ thoughts, ideas, clock: new FakeClock() })({ date: '2026-11-21', text: 'Graphs beat grep', series: 'trellis' });
    expect(left).toEqual([]);
    expect(ideas.text).toBe('# Ideas\n\n## Ideas\n\n- 2026-11-21: [trellis] Graphs beat grep\n- 2026-11-19: Older idea\n');
  });

  it("refuses to move a thought that's gone, and leaves the ideas alone", async () => {
    const ideas = new MemoryIdeasFile('');
    const move = moveThoughtToIdeas({ thoughts: new MemoryIdeasFile(md), ideas, clock: new FakeClock() });
    await expect(move({ text: 'Not there' })).rejects.toThrow(Refused);
    expect(ideas.text).toBe('');
  });
});
