import { describe, expect, it } from 'vitest';
import { checkPost } from '../../checks.ts';
import { weightedLength, x } from './index.ts';

const link = 'https://www.lobocv.com/posts/communicating_effectively_with_agents/?utm_source=x&utm_medium=social';

describe('x', () => {
  it('counts any link as 23', () => {
    expect(weightedLength(link)).toBe(23);
    expect(weightedLength(`Read it: ${link}`)).toBe(9 + 23);
  });

  it('counts an emoji as 2, however it is built', () => {
    expect(weightedLength('👋')).toBe(2);
    expect(weightedLength('👋🏽')).toBe(2);
    expect(weightedLength('👩‍💻')).toBe(2);
    expect(weightedLength('🇨🇦')).toBe(2);
  });

  it('counts Latin text and common punctuation as 1, and other scripts (and the ellipsis) as 2', () => {
    expect(weightedLength('Hello, “world” – ok…')).toBe(21);
    expect(weightedLength('日本')).toBe(4);
  });

  it('counts after NFC normalization', () => {
    expect(weightedLength('cafe\u0301')).toBe(4);
  });

  it('puts the text, then the link, then the hashtags', () => {
    expect(x.assemble({ text: ' Hook.\n', link, hashtags: ['AI'] })).toEqual({ text: `Hook.\n\n${link}\n\n#AI`, shift: -1 });
  });

  it('asks for one or two hashtags', () => {
    const want = [{ check: 'hashtags', message: '0 hashtags; 1 to 2 works best', ranges: [] }];
    expect(checkPost(x, { text: 'Hook.', link: '', hashtags: [] }).filter((failure) => failure.check === 'hashtags')).toEqual(want);
    expect(checkPost(x, { text: 'Hook.', link: '', hashtags: ['AI'] }).filter((failure) => failure.check === 'hashtags')).toEqual([]);
  });

  it('offers only media it supports, and shapes for each image media', () => {
    expect(x.media).toContain(x.defaultMedia);
    expect(x.imageShapes.map((s) => s.id)).toContain(x.defaultShape({ width: 680, height: 400 }));
    expect(x.defaultShape({ width: 680, height: 900 })).toBe('portrait');
  });
});
