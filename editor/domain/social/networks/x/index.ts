// X. Counting is from X's "Counting characters" page
// (https://docs.x.com/fundamentals/counting-characters, checked 2026-11-27) and the twitter-text
// v3 config it points to (https://github.com/twitter/twitter-text/blob/master/config/v3.json):
// 280 weighted characters, most Latin text weighs 1, emoji and everything else 2, any URL 23,
// after NFC normalization. The 1,000 character alt text limit is from the media metadata API.
// "No more than 2 hashtags per post" is X's own advice (help page "How to use hashtags").
// The minimum of 1 is a judgment call, so posts can be found by topic.
// X documents no image shape for posts, so 16:9 and 4:5 are judgment calls: both show uncropped
// in the phone feed.
import type { Network, Parts } from '../../network.ts';

/** Code point ranges that weigh 1 (twitter-text v3); everything else weighs 2. */
const light: [number, number][] = [
  [0x0000, 0x10ff],
  [0x2000, 0x200d],
  [0x2010, 0x201f],
  [0x2032, 0x2037],
];
const URL_LENGTH = 23;
const url = /https?:\/\/\S+/gu;
const emoji = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });

function weight(segment: string): number {
  if (emoji.test(segment)) return 2;
  let w = 0;
  for (const ch of segment) {
    const cp = ch.codePointAt(0)!;
    w += light.some(([from, to]) => cp >= from && cp <= to) ? 1 : 2;
  }
  return w;
}

/**
 * X's weighted length. Links count only when written with their scheme (eg https://), which every
 * link the editor adds is; X also counts a bare domain as a link, which this misses.
 */
export function weightedLength(text: string): number {
  const normal = text.normalize('NFC');
  const links = normal.match(url) ?? [];
  let n = links.length * URL_LENGTH;
  for (const { segment } of graphemes.segment(normal.replace(url, ''))) n += weight(segment);
  return n;
}

export const x: Network = {
  id: 'x',
  label: 'X',
  composeUrl: 'https://x.com/compose/post',

  count: weightedLength,
  limit: 280,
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

  // X wraps every link in t.co and counts it as 23 characters, so a short link saves nothing.
  defaultLink: 'tagged',
  utmSource: 'x',
  bufferService: 'twitter',

  guide: [
    'Plain text, no Markdown. 280 characters in all, where the link counts as 23 whatever its length',
    'and an emoji counts as 2. The whole post shows in the feed, so there is no fold, but the first',
    'line is still what makes people stop. One or two short sentences usually beats a paragraph.',
    'The editor adds the link and one or two hashtags after the text, so leave them out.',
  ].join(' '),
};
