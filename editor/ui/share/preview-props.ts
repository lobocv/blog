// What every network's phone preview gets. Each preview lives in previews/<network id>.tsx and is
// styled like that network's feed.
import type { MeasuredFold } from '../../domain/social/checks.ts';
import type { MediaKind, Network } from '../../domain/social/network.ts';

export type PreviewProps = {
  network: Network;
  /** The assembled text, as it will be pasted. */
  text: string;
  media: MediaKind;
  /** The rendered image, when the media is an image and it has been rendered. */
  image?: { src: string; alt: string; width: number; height: number };
  /** What's shared. A standalone post has no URL or preview card, so its posts are text only. */
  post: { title: string; summary: string; image?: string; postUrl?: string };
  /**
   * Called with where the fold falls in `text` whenever it's measured (text changes, fonts load,
   * the width changes). Previews of networks without a fold never call it.
   */
  onFold: (fold: MeasuredFold) => void;
};

/** The site a link card names (eg lobocv.com). Empty without a URL. */
export const domainOf = (url?: string) => (url ? new URL(url).hostname.replace(/^www\./, '') : '');
