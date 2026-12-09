// The behaviour every ThreadStore must have. Runs against the in-memory fake and the JSON files.
import { describe, expect, it } from 'vitest';
import type { ThreadStore } from '../../app/ports.ts';
import type { Thread } from '../../domain/thread.ts';

const thread: Thread = {
  id: 't1',
  anchor: { quote: 'naïve "quote"', line: 3 },
  resolved: false,
  messages: [{ author: 'calvin', text: 'why? 👋', at: '2026-11-25T12:00:00.000Z' }],
};

export function threadStoreContract(name: string, make: () => Promise<ThreadStore>) {
  describe(`ThreadStore contract: ${name}`, () => {
    it('loads an empty list for a post without threads', async () => {
      expect(await (await make()).load('a')).toEqual([]);
    });

    it('loads what was saved, per post', async () => {
      const store = await make();
      await store.update('a', () => [thread]);
      expect(await store.load('a')).toEqual([thread]);
      expect(await store.load('b')).toEqual([]);
    });

    it('replaces what was saved before', async () => {
      const store = await make();
      await store.update('a', () => [thread]);
      await store.update('a', () => []);
      expect(await store.load('a')).toEqual([]);
    });

    it('keeps the session and the threads apart', async () => {
      const store = await make();
      expect(await store.session('a')).toBeUndefined();
      await store.saveSession('a', 's1');
      await store.update('a', () => [thread]);
      expect(await store.session('a')).toBe('s1');
      await store.saveSession('a', 's2');
      expect(await store.load('a')).toEqual([thread]);
      expect(await store.session('a')).toBe('s2');
    });

    it('keeps both threads and a session saved at once', async () => {
      const store = await make();
      await Promise.all([store.update('a', () => [thread]), store.saveSession('a', 's1')]);
      expect(await store.load('a')).toEqual([thread]);
      expect(await store.session('a')).toBe('s1');
    });

    it('keeps both of two changes made at once', async () => {
      const store = await make();
      const other = { ...thread, id: 't2' };
      await Promise.all([store.update('a', (t) => [...t, thread]), store.update('a', (t) => [...t, other])]);
      expect((await store.load('a')).map((t) => t.id)).toEqual(['t1', 't2']);
    });

    it('queues changes behind an asynchronous update', async () => {
      const store = await make();
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      const first = store.update('a', async (t) => {
        await held;
        return [...t, thread];
      });
      const second = store.update('a', (t) => [...t, { ...thread, id: 't2' }]);
      await new Promise((r) => setTimeout(r, 5));
      expect(await store.load('a')).toEqual([]);
      release();
      await Promise.all([first, second]);
      expect((await store.load('a')).map((t) => t.id)).toEqual(['t1', 't2']);
    });

    it('saves nothing when the change returns undefined or throws', async () => {
      const store = await make();
      await store.update('a', () => [thread]);
      expect(await store.update('a', () => undefined)).toBeUndefined();
      await expect(
        store.update('a', () => {
          throw new Error('no');
        }),
      ).rejects.toThrow('no');
      expect(await store.load('a')).toEqual([thread]);
    });

    it("doesn't share objects with the caller", async () => {
      const store = await make();
      const saved = [structuredClone(thread)];
      await store.update('a', () => saved);
      saved[0].resolved = true;
      expect((await store.load('a'))[0].resolved).toBe(false);
    });
  });
}
