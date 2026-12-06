import { blogSubjects } from './social/share-post.ts';
import { describe, expect, it, vi } from 'vitest';
import { comment } from '../domain/thread.ts';
import type { Proposal, Remark } from '../domain/voice/feedback.ts';
import { createConversation } from './conversation.ts';
import { Refused } from './errors.ts';
import { copiedSocialPost } from './social/save-social-post.ts';
import { createShareConversation } from './social/share-conversation.ts';
import { settleSuggestion, suggestEdit } from './suggestions.ts';
import { FakeAgent, FakeClock, MemoryPostLibrary, MemoryShareStore, MemoryThreadStore, MemoryVoiceLog } from './testing/fakes.ts';
import { createVoicePrompt, noteVoiceRemark } from './voice.ts';
import { writeSocialPost } from './social/write-social-post.ts';

const live = '---\ntitle: "Live post"\nsummary: "What it says."\ndraft: false\ncategories: ["AI"]\n---\nIt was incredible amounts of work.\n';
const draft = '---\ndraft: true\n---\nIt was incredible amounts of work.\n';

function setup(replies: string[] = ['wait']) {
  const library = new MemoryPostLibrary({ live, draft });
  const deps = {
    library,
    subjects: blogSubjects(library),
    share: new MemoryShareStore(),
    threads: new MemoryThreadStore(),
    clock: new FakeClock(),
    voice: new MemoryVoiceLog(),
  };
  const voicePrompt = createVoicePrompt(deps);
  const agent = new FakeAgent(replies);
  const shareThreads = new MemoryThreadStore();
  const shareConversation = createShareConversation({ ...deps, threads: shareThreads, agent, voicePrompt });
  const write = writeSocialPost({ ...deps, turnStart: shareConversation.turnStart, turnOf: shareConversation.turnOf });
  const noteShare = noteVoiceRemark({ ...deps, threads: shareThreads, turnOf: shareConversation.turnOf, surface: 'share' });
  const proposals = () => deps.voice.entries.filter((e): e is Proposal => e.type === 'proposal');
  return { ...deps, deps, voicePrompt, agent, shareThreads, shareConversation, write, noteShare, proposals };
}

/** Sends Calvin's message on the share page and waits until Claude's turn is running. `replied` settles when it ends. */
async function shareTurn(s: ReturnType<typeof setup>, text: string): Promise<{ replied: Promise<void> }> {
  const asked = s.agent.turns.length;
  const { replied } = await s.shareConversation.send('live', text);
  await vi.waitFor(() => expect(s.agent.turns.length).toBe(asked + 1));
  return { replied };
}

describe('proposals on the share page', () => {
  it('logs the version Claude writes in a turn, linked to the thread, message and session', async () => {
    const s = setup();
    const { replied } = await shareTurn(s, 'Draft the LinkedIn post.');
    await s.write('live', { network: 'linkedin', text: 'Bridge the gap.', hashtags: [] });
    s.agent.release();
    await replied;
    expect(s.proposals()).toEqual([
      {
        type: 'proposal',
        key: 'share/live/linkedin/2026-11-25T12:00:00.000Z',
        at: '2026-11-25T12:00:00.000Z',
        link: { surface: 'share', post: 'live', thread: 'page', message: 0, session: s.agent.turns[0].newSession },
        asked: 'Draft the LinkedIn post.',
        network: 'linkedin',
        proposed: 'Bridge the gap.',
        outcome: 'open',
      },
    ]);
  });

  it('settles it when Calvin copies: as written, then edited', async () => {
    const s = setup();
    const { replied } = await shareTurn(s, 'Draft the LinkedIn post.');
    await s.write('live', { network: 'linkedin', text: 'Bridge the gap.', hashtags: [] });
    s.agent.release();
    await replied;
    await copiedSocialPost(s.deps)('live', 'linkedin', { text: 'Bridge the gap.' });
    expect(s.proposals().at(-1)).toMatchObject({ outcome: 'accepted' });
    await copiedSocialPost(s.deps)('live', 'linkedin', { text: 'Make it easier.' });
    expect(s.proposals().at(-1)).toMatchObject({ outcome: 'edited', final: 'Make it easier.' });
  });

  it('marks a version replaced when Claude writes another before Calvin copies, with the text it changed', async () => {
    const s = setup(['wait', 'wait']);
    const first = await shareTurn(s, 'Draft.');
    await s.write('live', { network: 'linkedin', text: 'First.', hashtags: [] });
    s.agent.release();
    await first.replied;
    const { replied } = await shareTurn(s, 'Shorter hook.');
    await s.write('live', { network: 'linkedin', text: 'Second.', hashtags: [] });
    s.agent.release();
    await replied;
    const second = s.proposals().at(-1)!;
    expect(s.proposals().map((p) => p.outcome)).toEqual(['open', 'replaced', 'open']);
    expect(second).toMatchObject({ asked: 'Shorter hook.', before: 'First.', proposed: 'Second.', link: { message: 2 } });
  });

  it("logs nothing for a version written outside a turn, since there'd be nothing to link it to", async () => {
    const s = setup();
    await s.write('live', { network: 'linkedin', text: 'Bridge the gap.', hashtags: [] });
    expect(s.voice.entries).toEqual([]);
  });
});

describe('proposals on blog posts', () => {
  async function suggesting(replies = ['wait']) {
    const s = setup(replies);
    const conversation = createConversation({ ...s.deps, agent: s.agent });
    await s.threads.update('draft', () => comment([], { id: 't1', anchor: { quote: 'incredible', line: 4 }, text: 'Plainer?', at: '' }));
    const replied = conversation.ask('draft', 't1');
    await vi.waitFor(() => expect(s.agent.turns).toHaveLength(1));
    const suggest = suggestEdit({ ...s.deps, turnOf: conversation.turnOf });
    return { ...s, conversation, replied, suggest };
  }

  it('logs a suggestion and how it was settled, but not mechanical fixes', async () => {
    const s = await suggesting();
    await s.suggest('draft', { threadId: 't1', find: 'incredible amounts of', replace: 'a lot of', reason: 'Plainer.' });
    await s.suggest('draft', { threadId: 't1', find: 'work', replace: 'Work', reason: 'Case.', mechanical: true });
    s.agent.release();
    await s.replied;
    expect(s.proposals()).toEqual([
      expect.objectContaining({ key: 'post/draft/t2', asked: 'Plainer?', before: 'incredible amounts of', proposed: 'a lot of', outcome: 'open', link: expect.objectContaining({ surface: 'post', thread: 't1', message: 0 }) }),
    ]);
    await settleSuggestion(s.deps)('draft', 't2', 'accepted', 'lots of');
    expect(s.proposals().at(-1)).toMatchObject({ outcome: 'edited', final: 'lots of' });
    await settleSuggestion(s.deps)('draft', 't3', 'rejected');
    expect(s.proposals()).toHaveLength(2);
  });
});

describe('voice remarks', () => {
  it("logs Calvin's words with the message they're in", async () => {
    const s = setup(['ok', 'wait']);
    await (await s.shareConversation.send('live', "Don't call me an engineer, I'm a software developer.")).replied;
    const { replied } = await shareTurn(s, 'Shorter.');
    const noted = await s.noteShare('live', { quote: "don't call me an engineer", about: 'software developer, not engineer' });
    s.agent.release();
    await replied;
    expect(s.voice.entries).toEqual([noted]);
    expect(noted).toMatchObject<Partial<Remark>>({ type: 'remark', quote: "don't call me an engineer", link: { surface: 'share', post: 'live', thread: 'page', message: 0, session: 's1' } });
  });

  it("refuses words Calvin didn't write, a missing about, and a call outside a turn", async () => {
    const s = setup();
    await expect(s.noteShare('live', { quote: 'x', about: 'y' })).rejects.toBeInstanceOf(Refused);
    const { replied } = await shareTurn(s, 'Shorter.');
    await expect(s.noteShare('live', { quote: 'make it punchy', about: 'punchy' })).rejects.toThrow("isn't in any of Calvin's messages");
    await expect(s.noteShare('live', { quote: 'Shorter', about: ' ' })).rejects.toBeInstanceOf(Refused);
    s.agent.release();
    await replied;
    expect(s.voice.entries).toEqual([]);
  });
});

describe('createVoicePrompt', () => {
  const remark = (id: string, at: string): Remark => ({ type: 'remark', key: `remark/${id}`, at, link: { surface: 'post', post: 'a', thread: 't1', message: 0 }, quote: `quote ${id}`, about: 'x' });

  it("gives a first turn everything, newest first, later turns only what's new, and a session it hasn't seen (eg after a restart) everything", async () => {
    const { voicePrompt, voice } = setup();
    await voice.add([remark('a', '2026-11-25T10:00:00.000Z'), remark('b', '2026-11-25T11:00:00.000Z')]);
    const first = await voicePrompt('share/live', { first: true });
    expect(first.indexOf('quote b')).toBeLessThan(first.indexOf('quote a'));
    expect(await voicePrompt('share/live', { first: false })).toBe('');
    await voice.add([remark('c', '2026-11-25T12:00:00.000Z')]);
    const later = await voicePrompt('share/live', { first: false });
    expect(later).toContain('since your last turn');
    expect(later).toContain('quote c');
    expect(later).not.toContain('quote a');
    expect(await voicePrompt('post/a', { first: false })).toContain('quote a');
  });

  it('adds what Calvin posted on each network, only when asked', async () => {
    const { voicePrompt, share } = setup();
    await share.update('live', () => ({
      state: { schemaVersion: 1, networks: { linkedin: { text: 'x', status: 'posted', versions: [], posted: { url: 'https://l.in/1', at: 't', text: 'What I posted.' } } } },
      texts: {},
    }));
    expect(await voicePrompt('post/live', { first: true })).toBe('');
    expect(await voicePrompt('share/live', { first: true, examples: true })).toContain('This is his voice there:\n\n"""\nWhat I posted.\n"""');
  });

  it('goes into the share prompt, before the thread', async () => {
    const s = setup(['ok']);
    await s.voice.add([remark('a', 't')]);
    await (await s.shareConversation.send('live', 'Draft the X post.')).replied;
    const prompt = s.agent.turns[0].prompt;
    expect(prompt.indexOf('quote a')).toBeGreaterThan(0);
    expect(prompt.indexOf('quote a')).toBeLessThan(prompt.indexOf('Calvin: Draft the X post.'));
  });

  it('goes into the writing conversation', async () => {
    const s = setup(['ok']);
    await s.voice.add([remark('a', 't')]);
    const conversation = createConversation({ ...s.deps, agent: s.agent, voicePrompt: s.voicePrompt });
    await s.threads.update('draft', () => comment([], { id: 't1', anchor: { quote: 'incredible', line: 4 }, text: 'Better word?', at: '' }));
    await conversation.ask('draft', 't1');
    expect(s.agent.turns[0].prompt).toContain('- "quote a" (x)');
  });
});

describe('sessions', () => {
  it('names a new session up front and keeps it, so feedback can link to it', async () => {
    const s = setup(['ok', 'ok']);
    await (await s.shareConversation.send('live', 'Draft.')).replied;
    expect(s.agent.turns[0].session).toBeUndefined();
    expect(s.agent.turns[0].newSession).toBeTruthy();
    await (await s.shareConversation.send('live', 'Again.')).replied;
    expect(s.agent.turns[1].session).toBe('s1');
  });
});
