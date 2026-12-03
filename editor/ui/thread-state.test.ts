import { signal } from '@preact/signals';
import { describe, expect, it } from 'vitest';
import { settle } from '../domain/suggestion.ts';
import { comment, PAGE, reply, resolve, type Thread } from '../domain/thread.ts';
import { createThreadState } from './thread-state.ts';

const at = '2026-11-25T12:00:00.000Z';

// An in-memory server, using the same domain functions as the real one.
function fakeApi(initial: Thread[] = []) {
  let threads = initial;
  let ids = 0;
  return {
    loadThreads: async () => threads,
    addComment: async (_: string, c: { anchor?: { quote: string; line: number }; text: string }) =>
      (threads = comment(threads, { ...c, id: `t${++ids}`, at })),
    replyToThread: async (_: string, id: string, r: { text: string }) =>
      (threads = reply(threads, id, { author: 'calvin', text: r.text, at })!),
    resolveThread: async (_: string, id: string) => (threads = resolve(threads, id)!),
    stopClaude: async () => {},
    settleSuggestion: async (_: string, id: string, x: { status: 'accepted' | 'rejected'; replace?: string }) =>
      (threads = settle(threads, id, x.status, x.replace)!),
  };
}

const text = signal('---\ndraft: true\n---\nAlpha beta. @@ cut this?\nGamma delta.\n');

function setup(initial: Thread[] = []) {
  const state = createThreadState('a', text, fakeApi(initial));
  return state;
}

describe('thread state', () => {
  it('lists threads and notes in the order they appear', async () => {
    const s = setup();
    s.composing.value = { kind: 'comment', anchor: { quote: 'Gamma', line: 5 } };
    await s.send('why gamma?');
    expect(s.items.value.map((i) => [i.kind, i.messages[0].text])).toEqual([
      ['note', 'cut this?'],
      ['thread', 'why gamma?'],
    ]);
    expect(s.selected.value).toBe('t1');
    expect(s.composing.value).toBeUndefined();
  });

  it('moves between threads with J/K and stops at the ends', async () => {
    const s = setup();
    s.composing.value = { kind: 'comment', anchor: { quote: 'Gamma', line: 5 } };
    await s.send('x');
    s.selected.value = undefined;
    expect(s.move(1)?.kind).toBe('note');
    expect(s.move(1)?.id).toBe('t1');
    expect(s.move(1)?.id).toBe('t1');
    expect(s.move(-1)?.kind).toBe('note');
  });

  it('replies to and resolves the selected thread, but not a note', async () => {
    const s = setup();
    s.composing.value = { kind: 'comment', anchor: { quote: 'Gamma', line: 5 } };
    await s.send('x');
    s.replyToSelected();
    await s.send('y');
    expect(s.threads.value[0].messages).toHaveLength(2);
    await s.resolveSelected();
    expect(s.items.value.map((i) => i.kind)).toEqual(['note']);
    expect(s.tally.value).toEqual({ open: 1, resolved: 1 });

    s.selected.value = s.items.value[0].id;
    s.replyToSelected();
    expect(s.composing.value).toBeUndefined();
  });

  it('sends page comments to the page thread', async () => {
    const s = setup();
    s.composing.value = { kind: 'page' };
    await s.send('overall?');
    expect(s.page.value?.id).toBe(PAGE);
  });

  it('shows threads whose words are gone as lost', async () => {
    const s = setup([{ id: 'old', anchor: { quote: 'Epsilon', line: 4 }, resolved: false, messages: [] }]);
    await s.load();
    expect(s.lost.value.map((t) => t.id)).toEqual(['old']);
    expect(s.items.value.map((i) => i.kind)).toEqual(['note']);
  });

  it("hides lost threads only Claude wrote in, and leaves them out of the counts", async () => {
    const claude = { author: 'claude' as const, text: 'Suggested.', at };
    const s = setup([
      { id: 'mine', anchor: { quote: 'Epsilon', line: 4 }, resolved: false, messages: [{ author: 'calvin', text: 'Hmm', at }] },
      { id: 'claudes', anchor: { quote: 'Zeta', line: 4 }, resolved: false, messages: [claude] },
    ]);
    await s.load();
    expect(s.lost.value.map((t) => t.id)).toEqual(['mine']);
    expect(s.tally.value.open).toBe(s.items.value.filter((i) => i.kind === 'note').length + 1);
  });

  it("follows Claude's reply as it streams, then takes the saved threads", () => {
    const s = setup();
    s.apply({ type: 'working', threadId: 't1', text: '', tool: 'Read' });
    s.apply({ type: 'working', threadId: 't1', text: 'Because' });
    expect(s.working.value).toEqual({ threadId: 't1', text: 'Because', tool: 'Read' });
    const saved: Thread[] = [{ id: 't1', resolved: false, messages: [{ author: 'claude', text: 'Because.', at }] }];
    s.apply({ type: 'threads', threads: saved });
    s.apply({ type: 'idle' });
    expect(s.working.value).toBeUndefined();
    expect(s.threads.value).toEqual(saved);
  });

  it("finds the selected thread's open suggestion and settles it", async () => {
    const suggestion = { id: 's1', find: 'Gamma', replace: 'Delta', line: 5, status: 'open' as const };
    const s = setup([{ id: 't1', anchor: { quote: 'Gamma', line: 5 }, resolved: false, messages: [{ author: 'claude', text: 'why', at, suggestion }] }]);
    await s.load();
    s.selected.value = 't1';
    expect(s.selectedSuggestion()?.id).toBe('s1');
    s.composing.value = { kind: 'tweak', suggestion };
    await s.settle('s1', 'accepted', 'Delta!');
    expect(s.selectedSuggestion()).toBeUndefined();
    expect(s.composing.value).toBeUndefined();
    expect(s.threads.value[0].messages[0].suggestion).toMatchObject({ status: 'accepted', replace: 'Delta!' });
  });

  it('says when Claude could not reply', () => {
    const s = setup();
    s.apply({ type: 'failed', threadId: 't1', message: 'claude not found' });
    expect(s.error.value).toBe("Claude couldn't reply: claude not found");
  });

  it('keeps the composer open and shows why when sending fails', async () => {
    const s = createThreadState('a', text, {
      ...fakeApi(),
      addComment: async () => {
        throw new Error('disk full');
      },
    });
    s.composing.value = { kind: 'page' };
    expect(await s.send('x')).toBe(false);
    expect(s.error.value).toBe('disk full');
    expect(s.composing.value).toEqual({ kind: 'page' });
  });
});
