// Reviewing one network's draft: which words a suggestion targets, and the id of a network's
// general review thread.
import type { Range } from '../anchor.ts';

/** The id of a network's general (unanchored) review thread. */
export const reviewPageId = (network: string): string => `page:${network}`;

/** Where `quote` sits in `text` when it occurs exactly once. Undefined when it is blank, missing or repeated. */
export function uniqueTarget(text: string, quote: string): Range | undefined {
  if (!quote.trim()) return undefined;
  const from = text.indexOf(quote);
  if (from < 0 || text.indexOf(quote, from + 1) >= 0) return undefined;
  return { from, to: from + quote.length };
}
