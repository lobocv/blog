import { fill } from './share-post.ts';
import { networks } from '../../domain/social/networks/registry.ts';
import { resolvePost } from '../../domain/social/resolve.ts';
import type { LiveCheck, LiveChecker, ShareStore, ShareSubjects, ShortLinks } from '../ports.ts';
import type { ShareState } from '../../domain/social/social-post.ts';
import type { ShareSubject } from '../../domain/social/subject.ts';
import { onSite, shareImageUrl, shortPath, shortUrl } from '../../domain/social/links.ts';

export type OpenedShare = { post: ShareSubject; state: ShareState };

/** A subject's share state, with a post for every enabled network. Opening writes nothing. */
export const openShare = (deps: { subjects: ShareSubjects; share: ShareStore }) => async (key: string): Promise<OpenedShare> => {
  const post = await deps.subjects.get(key);
  return { post, state: fill(await deps.share.load(key)) };
};

/**
 * Pre-flight: the live page, its OG tags and preview image, each short link's page, and each
 * rendered share image at its link on the site. Separate from opening, so the page doesn't wait on
 * the network. `origin` is where to check pages on the site (the deployed site, or a test server);
 * a page on another site is checked where it is. A subject without a link (a text-only standalone
 * post) has nothing live to check.
 */
export const preflight =
  (deps: { subjects: ShareSubjects; checker: LiveChecker; share: ShareStore; links: ShortLinks; origin?: string }) =>
  async (key: string): Promise<LiveCheck[]> => {
    const subject = await deps.subjects.get(key);
    if (!subject.postUrl) return [];
    const state = fill(await deps.share.load(key));
    const codes = [...new Set(Object.values(state.networks).flatMap((p) => (p.link?.kind === 'short' && p.link.code ? [p.link.code] : [])))];
    const links = codes.length ? await deps.links.all() : {};
    const page = deps.origin && onSite(subject.postUrl) ? new URL(new URL(subject.postUrl).pathname, deps.origin).toString() : subject.postUrl;
    const images = networks
      .filter((network) => state.networks[network.id].rendered && resolvePost(network, state.networks[network.id], subject).image)
      .map((network) => shareImageUrl(key, network.id, deps.origin));
    const [live, ...short] = await Promise.all([
      deps.checker.check(page),
      ...codes.map((code) =>
        links[code]
          ? deps.checker.redirects(shortUrl(code, deps.origin), links[code].to).then((r) => ({ ...r, code }))
          : Promise.resolve({ ok: false, message: `${shortPath(code)} isn't in src/data/short-links.json`, code }),
      ),
      ...images.map((url) => deps.checker.imageLoads(url)),
    ]);
    return [...live, ...short];
  };
