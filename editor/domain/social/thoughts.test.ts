import { describe, expect, it } from 'vitest';
import { addThought, removeThought, thoughts } from './thoughts.ts';

const md = '# Thoughts\n\nIntro.\n\n## Thoughts\n\n- 2026-11-27: [trellis] Graphs beat grep\n';

describe('thoughts', () => {
  it('reads the bullets under "## Thoughts", series tag and all', () => {
    expect(thoughts(md)).toEqual([{ date: '2026-11-27', text: 'Graphs beat grep', series: 'trellis' }]);
  });

  it('adds at the top and removes, keeping the rest of the file', () => {
    const added = addThought(md, 'Reviews are a symptom', '2026-11-28');
    expect(added).toBe('# Thoughts\n\nIntro.\n\n## Thoughts\n\n- 2026-11-28: Reviews are a symptom\n- 2026-11-27: [trellis] Graphs beat grep\n');
    expect(removeThought(added, thoughts(added)[1])).toBe('# Thoughts\n\nIntro.\n\n## Thoughts\n\n- 2026-11-28: Reviews are a symptom\n');
  });

  it("doesn't read an ideas list as thoughts", () => {
    expect(thoughts('## Ideas\n\n- 2026-11-27: An idea\n')).toEqual([]);
  });

  it('starts the list in an empty file', () => {
    expect(addThought('', 'First', '2026-11-28')).toBe('## Thoughts\n\n- 2026-11-28: First\n');
  });
});
