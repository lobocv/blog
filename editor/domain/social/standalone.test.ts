import { describe, expect, it } from 'vitest';
import { standaloneId, standaloneSubject, standaloneTitle } from './standalone.ts';

describe('standaloneId', () => {
  it.each([
    ['the first six words, lower case', 'Reviews are a symptom of an upstream problem', '2026-11-28-reviews-are-a-symptom-of-an'],
    ['without the series tag or punctuation', "[trellis] Graphs beat grep: here's why!", '2026-11-28-graphs-beat-grep-here-s-why'],
    ['a fallback for no words', '!!!', '2026-11-28-thought'],
  ])('%s', (_, text, id) => {
    expect(standaloneId('2026-11-28', text)).toBe(id);
  });

  it('numbers an id that is taken', () => {
    expect(standaloneId('2026-11-28', 'Same', ['2026-11-28-same'])).toBe('2026-11-28-same-2');
    expect(standaloneId('2026-11-28', 'Same', ['2026-11-28-same', '2026-11-28-same-2'])).toBe('2026-11-28-same-3');
  });
});

describe('standaloneTitle', () => {
  it('keeps a short thought, and cuts a long one at a word', () => {
    expect(standaloneTitle('Short one')).toBe('Short one');
    expect(standaloneTitle('one two three four five', 12)).toBe('one two…');
  });
});

describe('standaloneSubject', () => {
  it('is text only, written from the thought, with its series as a category', () => {
    const subject = standaloneSubject({
      id: '2026-11-28-graphs',
      created: '2026-11-28T00:00:00.000Z',
      source: { kind: 'thought', thought: { date: '2026-11-27', text: 'Graphs beat grep', series: 'trellis' } },
    });
    expect(subject).toEqual({
      key: '2026-11-28-graphs',
      title: 'Graphs beat grep',
      summary: '',
      categories: ['trellis'],
      figures: [],
      source: { kind: 'thought', text: 'Graphs beat grep' },
    });
    expect(subject.postUrl).toBeUndefined();
  });

  it("takes the linked page's URL and card, when it links to one", () => {
    const subject = standaloneSubject({
      id: '2026-12-01-trellis',
      created: '2026-12-01T00:00:00.000Z',
      source: { kind: 'thought', thought: { text: 'Trellis has a site' } },
      link: { url: 'https://trellis.technology/', title: 'Trellis', summary: 'A harness.', image: 'https://trellis.technology/og.png' },
    });
    expect(subject).toMatchObject({ postUrl: 'https://trellis.technology/', title: 'Trellis', summary: 'A harness.', image: 'https://trellis.technology/og.png' });
  });
});
