import { describe, expect, it } from 'vitest';
import type { Link, Proposal, Remark } from './feedback.ts';
import { type Example, LIMITS, voiceSection } from './context.ts';

const share: Link = { surface: 'share', post: 'live', thread: 'page', message: 0 };
const post: Link = { surface: 'post', post: 'a', thread: 't1', message: 0 };
const proposal = (extra: Partial<Proposal>): Proposal => ({ type: 'proposal', key: 'k', at: 't', link: share, asked: 'Draft the LinkedIn post.', network: 'linkedin', proposed: 'Bridge the gap.', outcome: 'accepted', ...extra });
const remark: Remark = { type: 'remark', key: 'r', at: 't', link: post, quote: "Don't call me an engineer", about: 'software developer, not engineer' };

describe('voiceSection', () => {
  it('is empty with nothing to say', () => {
    expect(voiceSection({ feedback: [], examples: [] })).toBe('');
  });

  it("lists Calvin's remarks in his words", () => {
    expect(voiceSection({ feedback: [remark] })).toBe(
      'What Calvin has said about his voice, newest first. Follow it like docs/voice.md:\n\n- "Don\'t call me an engineer" (software developer, not engineer)',
    );
  });

  it('shows how social post proposals turned out', () => {
    const text = voiceSection({ feedback: [proposal({ outcome: 'edited', final: 'Make it easier.', asked: 'Shorter hook.' }), proposal({})] });
    expect(text).toContain('- Calvin asked: "Shorter hook.". Your LinkedIn post for live:\n"""\nBridge the gap.\n"""\nHe changed it to:\n"""\nMake it easier.\n"""');
    expect(text).toContain('- Calvin asked: "Draft the LinkedIn post.". Your LinkedIn post for live:\n"""\nBridge the gap.\n"""\nHe took it as you wrote it.');
  });

  it('shows how suggestions turned out', () => {
    const s = (extra: Partial<Proposal>) => proposal({ link: post, network: undefined, asked: 'Plainer?', before: 'incredible amounts of', proposed: 'a lot of', ...extra });
    const text = voiceSection({ feedback: [s({ outcome: 'edited', final: 'lots of' }), s({ outcome: 'rejected' }), s({ outcome: 'accepted' })] });
    expect(text).toContain('- On a, Calvin asked: "Plainer?". You suggested changing "incredible amounts of" to "a lot of"; he changed your edit to "lots of".');
    expect(text).toContain('; he rejected it.');
    expect(text).toContain('; he accepted it.');
  });

  it('leaves out proposals that are still open or were replaced', () => {
    expect(voiceSection({ feedback: [proposal({ outcome: 'open' }), proposal({ outcome: 'replaced' })] })).toBe('');
  });

  it('says when the feedback is new since the last turn', () => {
    const text = voiceSection({ feedback: [remark, proposal({})], since: true });
    expect(text).toMatch(/^What Calvin has said about his voice since your last turn:/);
    expect(text).toContain('How your proposals turned out since your last turn:');
  });

  it(`carries at most ${LIMITS.remarks} remarks, ${LIMITS.proposals} proposals and ${LIMITS.examples} examples per network`, () => {
    const remarks = Array.from({ length: 30 }, (_, i) => ({ ...remark, key: `r${i}`, quote: `remark ${i}.` }));
    const proposals = Array.from({ length: 20 }, (_, i) => proposal({ key: `p${i}`, proposed: `proposal ${i}.` }));
    const examples: Example[] = [...Array.from({ length: 5 }, (_, i) => ({ network: 'linkedin', text: `linkedin ${i}`, at: '' })), { network: 'x', text: 'x 0', at: '' }];
    const text = voiceSection({ feedback: [...remarks, ...proposals], examples });
    expect(text).toContain(`remark ${LIMITS.remarks - 1}.`);
    expect(text).not.toContain(`remark ${LIMITS.remarks}.`);
    expect(text).toContain(`proposal ${LIMITS.proposals - 1}.`);
    expect(text).not.toContain(`proposal ${LIMITS.proposals}.`);
    expect(text).toContain('What Calvin posted on LinkedIn, newest first');
    expect(text).toContain('linkedin 2');
    expect(text).not.toContain('linkedin 3');
    expect(text).toContain('What Calvin posted on X, newest first');
  });
});
