// A standalone post: a social post that doesn't share a blog post, made from one of Calvin's
// thoughts (and later from what a commit scan suggests). Its share state lives next to it, in the
// same shape as a blog post's.
import type { Thought } from './thoughts.ts';
import type { ShareSubject } from './subject.ts';

/** What a link card shows for a page, from its OG tags. Any of them can be missing. */
export type LinkCard = { title?: string; summary?: string; image?: string };

/** The page a standalone post links to, with its card as it was when Calvin set the link. */
export type LinkedPage = LinkCard & { url: string };

export type Standalone = {
  /** The date it was made and a short slug from the thought, eg 2026-11-28-reviews-are-a-symptom, so folders sort by date. */
  id: string;
  source: { kind: 'thought'; thought: Thought };
  created: string;
  /** Unset for a text-only post. */
  link?: LinkedPage;
};

/** An id from the day and the thought's first few words. `taken` ids get a number on the end. */
export function standaloneId(day: string, text: string, taken: string[] = []): string {
  const words = text
    .toLowerCase()
    .replace(/^\[[\w-]+\]\s*/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .slice(0, 6)
    .join('-');
  const base = `${day}-${words || 'thought'}`;
  if (!taken.includes(base)) return base;
  for (let n = 2; ; n++) if (!taken.includes(`${base}-${n}`)) return `${base}-${n}`;
}

/** A short title for lists and the share page's header: the thought's first line, cut at a word. */
export function standaloneTitle(text: string, max = 80): string {
  const line = text.split('\n')[0].trim();
  if (line.length <= max) return line;
  const cut = line.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max / 2)).trimEnd()}…`;
}

/**
 * The share page's subject for a standalone post, written from the thought. Text only, unless it
 * links to a page: then its title, summary and image are that page's card, as the networks show it.
 */
export function standaloneSubject(s: Standalone): ShareSubject {
  const { thought } = s.source;
  const { link } = s;
  return {
    key: s.id,
    title: link?.title ?? standaloneTitle(thought.text),
    summary: link?.summary ?? '',
    ...(link && { postUrl: link.url }),
    ...(link?.image && { image: link.image }),
    // The series tag (eg [trellis]) is the nearest thing a thought has to a category, for default hashtags.
    categories: thought.series ? [thought.series] : [],
    figures: [],
    source: { kind: 'thought', text: thought.text },
  };
}
