// The behaviour every LiveChecker must have. `good` is a URL with a complete preview card,
// `bad` one that doesn't load.
import { describe, expect, it } from 'vitest';
import type { LiveChecker } from '../../app/ports.ts';

/** `redirect` is a live short link page and where it goes; `image` serves an image; `bad` doesn't load. */
export function liveCheckerContract(
  name: string,
  make: () => Promise<{ checker: LiveChecker; good: string; bad: string; image: string; redirect: { url: string; to: string } }>,
) {
  describe(`LiveChecker contract: ${name}`, () => {
    it('passes every check for a page with a complete preview card', async () => {
      const { checker, good } = await make();
      const results = await checker.check(good);
      expect(results.length).toBeGreaterThan(0);
      expect(results.filter((r) => !r.ok)).toEqual([]);
    });

    it("fails, without rejecting, when the page doesn't load", async () => {
      const { checker, bad } = await make();
      const results = await checker.check(bad);
      expect(results.some((r) => !r.ok)).toBe(true);
      for (const r of results) expect(typeof r.message).toBe('string');
    });

    it("reads a page's link card, and gives an empty one for a page that doesn't load", async () => {
      const { checker, good, bad } = await make();
      expect((await checker.card(good)).title).toBeTruthy();
      expect(await checker.card(bad)).toEqual({});
    });

    it('passes a short link that goes where it should, and fails one that goes elsewhere or is missing', async () => {
      const { checker, bad, redirect } = await make();
      expect((await checker.redirects(redirect.url, redirect.to)).ok).toBe(true);
      expect((await checker.redirects(redirect.url, '/posts/other/')).ok).toBe(false);
      expect((await checker.redirects(bad, redirect.to)).ok).toBe(false);
    });

    it('passes an image that loads, and fails a page that is not an image', async () => {
      const { checker, good, image } = await make();
      expect((await checker.imageLoads(image)).ok).toBe(true);
      expect((await checker.imageLoads(good)).ok).toBe(false);
    });
  });
}
