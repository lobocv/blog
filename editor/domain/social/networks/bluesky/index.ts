// Bluesky. The limit and how links count are from Bluesky's own app (bluesky-social/social-app,
// checked 2026-11-27): MAX_GRAPHEME_LENGTH = 300 in src/lib/constants.ts, and the composer checks
// it against the text after shortenLinks (src/view/com/composer/state/composer.ts), which shows
// each link as its host plus at most 13 characters of path and "..." (toShortUrl in
// src/lib/strings/url-helpers.ts). Alt text is MAX_ALT_TEXT in the same constants file. Bluesky
// documents no hashtag advice or image shape, so those are judgment calls: 1 to 2 hashtags keeps
// posts findable without crowding the text, and its feed shows
// 16:9 and 4:5 images uncropped.
import type { Network, Parts } from '../../network.ts';

const url = /https?:\/\/\S+/gu;
const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });

/** A link as Bluesky's app shows it, eg www.lobocv.com/posts/commun... */
export function shownUrl(link: string): string {
  try {
    const u = new URL(link);
    const path = (u.pathname === '/' ? '' : u.pathname) + u.search + u.hash;
    return path.length > 15 ? `${u.host}${path.slice(0, 13)}...` : u.host + path;
  } catch {
    return link;
  }
}

/** Graphemes, with each link counted as Bluesky's app shows it. */
export const shownLength = (text: string): number => [...graphemes.segment(text.replace(url, shownUrl))].length;

export const bluesky: Network = {
  id: 'bluesky',
  label: 'Bluesky',
  composeUrl: 'https://bsky.app/intent/compose',

  count: shownLength,
  limit: 300,
  // Posts up to the limit show in full.
  fold: { kind: 'none' },

  // Calvin's text, then the link unless he placed it himself, then the hashtags.
  assemble({ text, link, hashtags }: Parts) {
    const body = text.trim();
    const blocks = [body];
    if (link && !body.includes(link)) blocks.push(link);
    if (hashtags.length) blocks.push(hashtags.map((t) => `#${t}`).join(' '));
    return { text: blocks.filter(Boolean).join('\n\n'), shift: -(text.length - text.trimStart().length) };
  },

  hashtags: { min: 1, max: 2, placement: 'end' },

  // The link card shows the post's preview image and opens the post, so it's the default.
  media: ['link-card', 'image', 'text-only'],
  defaultMedia: 'link-card',
  imageShapes: [
    { id: 'landscape', label: 'Landscape', width: 1200, height: 675 },
    { id: 'portrait', label: 'Portrait', width: 1080, height: 1350 },
  ],
  defaultShape: ({ width, height }) => (height > width * 1.15 ? 'portrait' : 'landscape'),
  altText: true,

  // The link shows in the post, cut after 13 characters of path; a short link shows whole.
  defaultLink: 'short',
  utmSource: 'bluesky',
  bufferService: 'bluesky',

  guide: [
    'Plain text, no Markdown. 300 characters in all; the link shows (and counts) as its domain and',
    'the start of its path. The whole post shows in the feed, so there is no fold, but the first line',
    'is still what makes people stop. The editor adds the link and one or two hashtags after the',
    'text, so leave them out.',
  ].join(' '),
};
