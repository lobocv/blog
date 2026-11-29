// The behaviour every VoiceLog must have. Runs against the in-memory fake and the file.
import { describe, expect, it } from 'vitest';
import type { VoiceLog } from '../../app/ports.ts';
import type { Feedback, Proposal, Remark } from '../../domain/voice/feedback.ts';

const link = { surface: 'share' as const, post: 'a', thread: 'page', message: 2, session: '00000000-0000-4000-8000-000000000001' };

export const proposal = (key: string, extra: Partial<Proposal> = {}): Proposal => ({
  type: 'proposal',
  key,
  at: '2026-11-28T12:00:00.000Z',
  link,
  asked: 'Shorter hook, "please"',
  network: 'some-network',
  proposed: 'Claude wrote this\nover two lines, naïvely 👋',
  outcome: 'open',
  ...extra,
});

const remark: Remark = { type: 'remark', key: 'remark/1', at: '2026-11-28T12:00:00.000Z', link: { ...link, surface: 'post', thread: 't1' }, quote: "Don't call me an engineer.", about: 'Says "software developer".' };

export function voiceLogContract(name: string, make: () => Promise<VoiceLog>) {
  describe(`VoiceLog contract: ${name}`, () => {
    it('starts empty, then lists what was added, oldest first', async () => {
      const log = await make();
      expect(await log.list()).toEqual([]);
      await log.add([proposal('one'), remark]);
      await log.add([proposal('one', { outcome: 'edited', final: 'Mine.' })]);
      expect(await log.list()).toEqual([proposal('one'), remark, proposal('one', { outcome: 'edited', final: 'Mine.' })]);
    });

    it('keeps every one of many adds made at once, each in order', async () => {
      const log = await make();
      await Promise.all(Array.from({ length: 20 }, (_, i) => log.add([proposal(`k${i}`), proposal(`k${i}`, { outcome: 'accepted' })])));
      const listed = await log.list();
      expect(listed).toHaveLength(40);
      for (let i = 0; i < 40; i += 2) expect([listed[i].key, (listed[i + 1] as Proposal).outcome]).toEqual([listed[i + 1].key, 'accepted']);
    });

    it("doesn't share objects with the caller", async () => {
      const log = await make();
      const entries: Feedback[] = [proposal('one')];
      await log.add(entries);
      (entries[0] as Proposal).proposed = 'changed';
      ((await log.list())[0] as Proposal).proposed = 'changed again';
      expect(((await log.list())[0] as Proposal).proposed).toBe(proposal('one').proposed);
    });
  });
}
