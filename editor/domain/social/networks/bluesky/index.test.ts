import { describe, expect, it } from 'vitest';
import { checkPost } from '../../checks.ts';
import { bluesky, shownLength, shownUrl } from './index.ts';

describe('bluesky', () => {
  it('shows a link as its host and the start of its path, like the Bluesky app', () => {
    expect(shownUrl('https://www.lobocv.com/posts/communicating_effectively_with_agents/?utm_source=bluesky&utm_medium=social')).toBe(
      'www.lobocv.com/posts/commun...',
    );
    expect(shownUrl('https://www.lobocv.com/s/42px3q/')).toBe('www.lobocv.com/s/42px3q/');
    expect(shownUrl('https://www.lobocv.com/')).toBe('www.lobocv.com');
  });

  it('counts graphemes, with links as shown', () => {
    expect(shownLength('Hi 👋🏽')).toBe(4);
    expect(shownLength('Read: https://www.lobocv.com/s/42px3q/')).toBe(6 + 24);
  });

  it('defaults to a short link, which shows whole', () => {
    expect(bluesky.defaultLink).toBe('short');
  });

  it('asks for one or two hashtags', () => {
    const want = [{ check: 'hashtags', message: '0 hashtags; 1 to 2 works best', ranges: [] }];
    expect(checkPost(bluesky, { text: 'Hook.', link: '', hashtags: [] }).filter((failure) => failure.check === 'hashtags')).toEqual(want);
    expect(checkPost(bluesky, { text: 'Hook.', link: '', hashtags: ['AI'] }).filter((failure) => failure.check === 'hashtags')).toEqual([]);
  });

  it('offers only media it supports, with its default among them', () => {
    expect(bluesky.media).toContain(bluesky.defaultMedia);
  });
});
