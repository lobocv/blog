import { describe, expect, it } from 'vitest';
import { type Feedback, latest, type Link, onCopy, onSettle, type Proposal, quoted, remark, socialProposal, suggestionProposal } from './feedback.ts';

const link: Link = { surface: 'share', post: 'live', thread: 'page', message: 0, session: 's1' };
const write = (entries: Feedback[], network: string, proposed: string, at: string) =>
  socialProposal(entries, { link, asked: 'Draft it.', network, before: '', proposed, versionAt: at, at });

describe('socialProposal', () => {
  it('logs an open proposal for the version', () => {
    expect(socialProposal([], { link, asked: 'Shorter hook.', network: 'linkedin', before: 'Long hook.', proposed: ' Short hook. ', versionAt: 't1', at: 't1' })).toEqual([
      { type: 'proposal', key: 'share/live/linkedin/t1', at: 't1', link, asked: 'Shorter hook.', network: 'linkedin', before: 'Long hook.', proposed: 'Short hook.', outcome: 'open' },
    ]);
  });

  it("replaces the network's open proposals for the post, and nothing else", () => {
    const log = [...write([], 'linkedin', 'One.', 't1'), ...write([], 'x', 'X one.', 't1')];
    const settled = { ...(write([], 'linkedin', 'Old.', 't0')[0] as Proposal), outcome: 'edited' as const, final: 'Mine.' };
    const next = write([settled, ...log], 'linkedin', 'Two.', 't2');
    expect(next.map((p) => [p.key, (p as Proposal).outcome])).toEqual([
      ['share/live/linkedin/t1', 'replaced'],
      ['share/live/linkedin/t2', 'open'],
    ]);
  });
});

describe('onCopy', () => {
  const log = write([], 'linkedin', 'Bridge the gap.', 't1');
  const copy = (entries: Feedback[], copied: string, network = 'linkedin') => onCopy(entries, { post: 'live', network, copied, at: 't9' });

  it('accepts a proposal copied as written, ignoring spacing at the ends', () => {
    expect(copy(log, ' Bridge the gap.\n')).toMatchObject({ key: 'share/live/linkedin/t1', at: 't9', outcome: 'accepted' });
  });

  it("keeps Calvin's text when he changed it", () => {
    expect(copy(log, 'Make agents easier to work with.')).toMatchObject({ outcome: 'edited', final: 'Make agents easier to work with.' });
  });

  it('updates the outcome when he copies again, and is nothing when it has not changed', () => {
    const edited = copy(log, 'Mine.')!;
    expect(copy([...log, edited], 'Mine.')).toBeUndefined();
    expect(copy([...log, edited], 'Mine, again.')).toMatchObject({ outcome: 'edited', final: 'Mine, again.' });
    const back = copy([...log, edited], 'Bridge the gap.')!;
    expect(back.outcome).toBe('accepted');
    expect('final' in back).toBe(false);
  });

  it('is nothing without a proposal for the network, or for an empty copy', () => {
    expect(copy(log, 'Text.', 'x')).toBeUndefined();
    expect(copy(log, '  ')).toBeUndefined();
  });

  it('settles the latest proposal, not one it replaced', () => {
    const both = [...log, ...write(log, 'linkedin', 'Second.', 't2')];
    expect(copy(both, 'Second.')).toMatchObject({ key: 'share/live/linkedin/t2', outcome: 'accepted' });
  });
});

describe('suggestions', () => {
  const post: Link = { ...link, surface: 'post', post: 'a', thread: 't1' };
  const log = [suggestionProposal({ link: post, asked: 'Plainer?', id: 's1', find: 'incredible amounts of', replace: 'a lot of', at: 't1' })];
  const settle = (status: 'accepted' | 'rejected', replace?: string, id = 's1') => onSettle(log, { post: 'a', id, status, replace, at: 't9' });

  it('logs the words a suggestion replaces and what it proposes', () => {
    expect(log[0]).toEqual({ type: 'proposal', key: 'post/a/s1', at: 't1', link: post, asked: 'Plainer?', before: 'incredible amounts of', proposed: 'a lot of', outcome: 'open' });
  });

  it.each([
    { name: 'a plain accept', status: 'accepted' as const, replace: undefined, want: { outcome: 'accepted' } },
    { name: 'an accept with the same text', status: 'accepted' as const, replace: 'a lot of', want: { outcome: 'accepted' } },
    { name: 'a tweak', status: 'accepted' as const, replace: 'lots of', want: { outcome: 'edited', final: 'lots of' } },
    { name: 'a rejection', status: 'rejected' as const, replace: undefined, want: { outcome: 'rejected' } },
  ])('settles $name', ({ status, replace, want }) => {
    expect(settle(status, replace)).toMatchObject({ key: 'post/a/s1', at: 't9', ...want });
  });

  it('settles a suggestion on its own surface, and leaves the article proposal open', () => {
    const share: Link = { ...link, thread: 't2' };
    const both = [...log, suggestionProposal({ link: share, asked: 'Punchier?', id: 's1', find: 'hook', replace: 'sharp hook', at: 't1', network: 'linkedin' })];
    const settled = onSettle(both, { surface: 'share', post: 'live', id: 's1', status: 'rejected', at: 't9' });
    expect(settled).toMatchObject({ key: 'share/live/suggestion/s1', outcome: 'rejected', network: 'linkedin' });
    expect(onSettle(both, { post: 'a', id: 's1', status: 'accepted', at: 't9' })).toMatchObject({ key: 'post/a/s1', outcome: 'accepted' });
    expect(latest(both).filter((e) => e.type === 'proposal' && e.outcome === 'open')).toHaveLength(2);
  });

  it('adds nothing when the latest line already records the outcome', () => {
    const settled = settle('rejected')!;
    expect(onSettle([...log, settled], { post: 'a', id: 's1', status: 'rejected', at: 't10' })).toBeUndefined();
  });

  it('is nothing for a suggestion that was never logged (eg a mechanical fix)', () => {
    expect(settle('rejected', undefined, 's2')).toBeUndefined();
  });
});

describe('quoted', () => {
  const messages = [
    { author: 'calvin', text: "Don't call me an\nengineer, ever." },
    { author: 'claude', text: 'Noted: never engineer.' },
    { author: 'calvin', text: 'Shorter.' },
  ];

  it("finds Calvin's message with the quote, ignoring case and spacing", () => {
    expect(quoted(messages, "don't call me an engineer")).toBe(0);
    expect(quoted(messages, 'shorter')).toBe(2);
  });

  it("is -1 for Claude's words, words nobody said, or an empty quote", () => {
    expect(quoted(messages, 'never engineer')).toBe(-1);
    expect(quoted(messages, 'make it punchy')).toBe(-1);
    expect(quoted(messages, ' ')).toBe(-1);
  });
});

describe('latest', () => {
  it("keeps each key's last line, ordered by when it was last written", () => {
    const r = (id: string, about: string) => remark({ id, link, quote: 'q', about, at: 't' });
    expect(latest([r('a', '1'), r('b', '1'), r('a', '2')]).map((e) => [e.key, (e as { about: string }).about])).toEqual([
      ['remark/b', '1'],
      ['remark/a', '2'],
    ]);
  });
});
