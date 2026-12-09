import { describe, expect, it } from 'vitest';
import type { Thread } from '../../domain/thread.ts';
import { NotFound, PostChanged, Refused } from '../errors.ts';
import { FakeAgent, FakeClock, MemoryPostLibrary, MemoryShareStore, MemoryThreadStore, MemoryVoiceLog } from '../testing/fakes.ts';
import { saveSocialPost } from './save-social-post.ts';
import { createShareConversation } from './share-conversation.ts';
import { blogSubjects } from './share-post.ts';
import { decideShareSuggestion, replyToShareThread, resolveShareThread, suggestSocialEdit } from './share-review.ts';

const live = '---\ntitle: "Live post"\nsummary: "What it says."\ndraft: false\ncategories: ["AI"]\n---\nBody.';
const TEXT = 'Line one.\nThe incredible hook.';

/** Fails the next update after its change ran, as a disk error while saving the threads would. */
class FlakyThreadStore extends MemoryThreadStore {
  failNext = false;

  override update<R extends Thread[] | undefined>(slug: string, change: (current: Thread[]) => R | Promise<R>): Promise<R> {
    if (!this.failNext) return super.update(slug, change);
    this.failNext = false;
    return super.update(slug, async (current) => {
      await change(current);
      throw new Error('disk full');
    });
  }
}

function setup() {
  const library = new MemoryPostLibrary({ live });
  const deps = { library, subjects: blogSubjects(library), share: new MemoryShareStore(), threads: new FlakyThreadStore(), clock: new FakeClock(), voice: new MemoryVoiceLog() };
  const agent = new FakeAgent(['wait']);
  const conversation = createShareConversation({ ...deps, agent });
  const turn = { turnOf: conversation.turnOf, turnStart: conversation.turnStart };
  return {
    ...deps,
    deps,
    agent,
    conversation,
    suggest: suggestSocialEdit({ ...deps, ...turn }),
    decide: decideShareSuggestion(deps),
    text: async (network = 'linkedin') => (await deps.share.load('live'))?.networks[network]?.text,
    /** Asks about the selected words on a network and proposes `replace` for `find` while Claude's turn is open. */
    async propose(network: string, find: string, replace: string, anchor = { quote: 'incredible hook', line: 2 }) {
      await saveSocialPost(deps)('live', network, { text: TEXT });
      const sent = await conversation.send('live', 'Punchier?', { network, anchor });
      await new Promise((r) => setTimeout(r, 0));
      const thread = sent.threads.find((t) => t.anchor)!;
      const threads = await suggest(thread.id, find, replace);
      agent.release();
      await sent.replied;
      return { thread, threads, suggestion: threads.find((t) => t.id === thread.id)!.messages.find((m) => m.suggestion)!.suggestion! };
    },
  };

  async function suggest(threadId: string, find: string, replace: string) {
    return suggestSocialEdit({ ...deps, ...turn })('live', { threadId, find, replace, reason: 'Plainer.' });
  }
}

describe('share review', () => {
  it('keeps a decision in its private network thread, and the draft in the share files', async () => {
    const t = setup();
    const { suggestion } = await t.propose('linkedin', 'incredible hook', 'hook');
    await saveSocialPost(t.deps)('live', 'x', { text: 'Other network.' });
    expect(suggestion).toMatchObject({ find: 'incredible hook', replace: 'hook', status: 'open', line: 2 });

    const result = await t.decide('live', 'linkedin', suggestion.id, { status: 'accepted', base: TEXT, replace: 'sharp hook' });
    expect(result.state.networks.linkedin.text).toBe('Line one.\nThe sharp hook.');
    expect(await t.text('x')).toBe('Other network.');
    const thread = (await t.threads.load('live')).find((x) => x.network === 'linkedin' && x.anchor)!;
    expect(thread.messages.find((m) => m.suggestion)!.suggestion).toMatchObject({ status: 'accepted', replace: 'sharp hook' });
    expect(thread.anchor).toEqual({ quote: 'sharp hook', line: 2 });
    expect(t.share.texts.get('live')?.linkedin).toContain('The sharp hook.');
    expect((await t.voice.list()).at(-1)).toMatchObject({ outcome: 'edited', final: 'sharp hook', key: `share/live/suggestion/${suggestion.id}` });
  });

  it('rejects without touching the draft, and refuses a different decision afterwards', async () => {
    const t = setup();
    const { suggestion } = await t.propose('linkedin', 'incredible hook', 'hook');
    const { state } = await t.decide('live', 'linkedin', suggestion.id, { status: 'rejected' });
    expect(state.networks.linkedin.text).toBe(TEXT);
    await expect(t.decide('live', 'linkedin', suggestion.id, { status: 'accepted', base: TEXT })).rejects.toThrow('already has a decision');
    await expect(t.decide('live', 'x', suggestion.id, { status: 'rejected' })).rejects.toBeInstanceOf(NotFound);
  });

  it('refuses an ambiguous or stale replacement', async () => {
    const t = setup();
    await saveSocialPost(t.deps)('live', 'linkedin', { text: 'a and a' });
    const sent = await t.conversation.send('live', 'Fix.', { network: 'linkedin', anchor: { quote: 'a and a', line: 1 } });
    await new Promise((r) => setTimeout(r, 0));
    const id = sent.threads.find((x) => x.anchor)!.id;
    const suggest = suggestSocialEdit({ ...t.deps, turnOf: t.conversation.turnOf, turnStart: t.conversation.turnStart });
    await expect(suggest('live', { threadId: id, find: 'a', replace: 'b', reason: 'r' })).rejects.toThrow('Copy a longer exact quote from the current draft.');
    await expect(suggest('live', { threadId: id, find: 'a', replace: 'a', reason: 'r' })).rejects.toBeInstanceOf(Refused);
    await expect(suggest('live', { threadId: 'page', find: 'and', replace: 'or', reason: 'r' })).rejects.toBeInstanceOf(Refused);
    const threads = await suggest('live', { threadId: id, find: 'and', replace: 'or', reason: 'r' });
    // The words differ from the selection, so the suggestion gets its own card.
    const suggestion = threads.flatMap((x) => x.messages).find((m) => m.suggestion)!.suggestion!;
    t.agent.release();
    await sent.replied;

    await expect(t.decide('live', 'linkedin', suggestion.id, { status: 'accepted', base: 'nothing here' })).rejects.toThrow('This edit no longer fits');
    await expect(t.decide('live', 'linkedin', suggestion.id, { status: 'accepted', base: 'a and a', replace: 'and' })).rejects.toThrow('Enter different wording');
    await saveSocialPost(t.deps)('live', 'linkedin', { text: 'a and a, edited' });
    await expect(t.decide('live', 'linkedin', suggestion.id, { status: 'accepted', base: 'a and a' })).rejects.toBeInstanceOf(PostChanged);
    expect(await t.text()).toBe('a and a, edited');
    expect((await t.threads.load('live')).flatMap((x) => x.messages).find((m) => m.suggestion)!.suggestion!.status).toBe('open');
  });

  it('finishes a decision after the private write fails', async () => {
    const t = setup();
    const { suggestion } = await t.propose('linkedin', 'incredible hook', 'hook');
    t.threads.failNext = true;
    const accept = { status: 'accepted' as const, base: TEXT };
    await expect(t.decide('live', 'linkedin', suggestion.id, accept)).rejects.toThrow('The draft was saved. Retry to finish recording the decision.');
    expect(await t.text()).toBe('Line one.\nThe hook.');

    const result = await t.decide('live', 'linkedin', suggestion.id, accept);
    expect(result.state.networks.linkedin.text).toBe('Line one.\nThe hook.');
    expect(result.threads.find((x) => x.anchor)!.messages.find((m) => m.suggestion)!.suggestion!.status).toBe('accepted');
    // Repeating a settled decision changes nothing.
    expect((await t.decide('live', 'linkedin', suggestion.id, accept)).state.networks.linkedin.text).toBe('Line one.\nThe hook.');
  });

  it('keeps Calvin\'s newer text when the draft changed before the retry', async () => {
    const t = setup();
    const { suggestion } = await t.propose('linkedin', 'incredible hook', 'hook');
    t.threads.failNext = true;
    const accept = { status: 'accepted' as const, base: TEXT };
    await expect(t.decide('live', 'linkedin', suggestion.id, accept)).rejects.toThrow('The draft was saved');
    await saveSocialPost(t.deps)('live', 'linkedin', { text: 'Calvin rewrote it.' });
    await expect(t.decide('live', 'linkedin', suggestion.id, accept)).rejects.toMatchObject({ text: 'Calvin rewrote it.' });
    expect(await t.text()).toBe('Calvin rewrote it.');
  });

  it('replies and resolves only in an anchored thread of that network', async () => {
    const t = setup();
    await saveSocialPost(t.deps)('live', 'linkedin', { text: TEXT });
    const sent = await t.conversation.send('live', 'Hook?', { network: 'linkedin', anchor: { quote: 'incredible hook', line: 2 } });
    await new Promise((r) => setTimeout(r, 0));
    t.agent.release();
    await sent.replied;
    const id = sent.threads.find((x) => x.anchor)!.id;
    const ask = async () => {};
    const reply = replyToShareThread({ ...t.deps, ask });
    expect((await reply('live', 'linkedin', id, 'And shorter?')).threads.find((x) => x.id === id)!.messages.at(-1)!.text).toBe('And shorter?');
    await expect(reply('live', 'x', id, 'Wrong tab.')).rejects.toBeInstanceOf(NotFound);
    expect((await resolveShareThread(t.deps)('live', 'linkedin', id)).find((x) => x.id === id)!.resolved).toBe(true);
    await expect(resolveShareThread(t.deps)('live', 'x', id)).rejects.toBeInstanceOf(NotFound);
  });
});
