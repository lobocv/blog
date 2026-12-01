// The behaviour every SocialStore must have. Runs against the in-memory fake and the files.
import { describe, expect, it } from 'vitest';
import type { SocialStore } from '../../app/ports.ts';
import type { Standalone } from '../../domain/social/standalone.ts';

const post = (id: string, text = 'naïve 👋'): Standalone => ({ id, source: { kind: 'thought', thought: { date: '2026-11-28', text, series: 'trellis' } }, created: '2026-11-28T10:00:00.000Z' });

export function socialStoreContract(name: string, make: () => Promise<SocialStore>) {
  describe(`SocialStore contract: ${name}`, () => {
    it('has no standalone posts at first', async () => {
      const store = await make();
      expect(await store.standalones()).toEqual([]);
      expect(await store.standalone('2026-11-28-a')).toBeUndefined();
    });

    it('reads back what was added, newest first', async () => {
      const store = await make();
      await store.saveStandalone(post('2026-11-27-older'));
      await store.saveStandalone(post('2026-11-28-newer'));
      expect(await store.standalone('2026-11-28-newer')).toEqual(post('2026-11-28-newer'));
      expect((await store.standalones()).map((s) => s.id)).toEqual(['2026-11-28-newer', '2026-11-27-older']);
    });

    it('replaces a post saved again, keeping its link', async () => {
      const store = await make();
      await store.saveStandalone(post('2026-11-28-a'));
      const linked = { ...post('2026-11-28-a'), link: { url: 'https://trellis.technology/', title: 'Trellis' } };
      await store.saveStandalone(linked);
      expect(await store.standalones()).toEqual([linked]);
    });
  });
}
