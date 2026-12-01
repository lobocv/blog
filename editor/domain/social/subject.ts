// What the share page shares: a published blog post, or a standalone post made from one of
// Calvin's thoughts. The share page's code works on a subject and never asks which kind it is;
// the differences are data (a standalone post has no figures, and a URL only when it links to a
// page) and what Claude is told to write from.
import type { FigureOption } from './figures.ts';
import type { ShareContext } from './resolve.ts';

/** What Claude writes from: the post and its brief on disk, or the thought itself. */
export type ShareSource = { kind: 'post'; postPath: string; briefPath: string } | { kind: 'thought'; text: string };

export type ShareSubject = ShareContext & {
  /** The blog post's slug, or the standalone post's id. */
  key: string;
  /** The link card's image: a blog post's preview card, or the linked page's og:image. */
  image?: string;
  /** What an image can show. None for a standalone post. */
  figures: FigureOption[];
  source: ShareSource;
};
