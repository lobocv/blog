import { describe, expect, it } from 'vitest';
import type { Thread } from '../domain/thread.ts';
import type { ShareState } from '../domain/social/social-post.ts';
import { createMcpHandler, createShareMcpHandler, SHARE_TOOL_NAMES } from './mcp-tools.ts';

function setup(fail?: string) {
  const calls: unknown[] = [];
  const changed: unknown[] = [];
  const wrote: unknown[] = [];
  const mcp = createMcpHandler({
    suggestEdit: async (slug, s) => {
      calls.push([slug, s]);
      if (fail) throw new Error(fail);
      return [] as Thread[];
    },
    reportReview: async (slug, r) => {
      calls.push([slug, r]);
      return [] as Thread[];
    },
    writeFirstDraft: async (slug, text) => {
      calls.push([slug, text]);
      if (fail) throw new Error(fail);
      return `---\n---\n\n${text}\n`;
    },
    changed: (slug) => changed.push(slug),
    wrote: (slug, text) => wrote.push([slug, text]),
    noteVoice: async (slug, r) => {
      calls.push([slug, r]);
      if (fail) throw new Error(fail);
    },
  });
  const rpc = (body: object) => mcp('a', new Request('http://x/mcp/a', { method: 'POST', body: JSON.stringify(body) }));
  return { rpc, calls, changed, wrote, mcp };
}

const call = (args: object) => ({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'suggest_edit', arguments: args } });
const args = { thread_id: 't1', find: 'incredible', replace: 'a lot', reason: 'Plainer.' };

describe('MCP tools', () => {
  it('initializes with the version the client asks for, and lists suggest_edit', async () => {
    const { rpc } = setup();
    const init = await (await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25' } })).json();
    expect(init.result).toMatchObject({ protocolVersion: '2025-11-25', capabilities: { tools: {} } });
    const list = await (await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).json();
    expect(list.result.tools.map((t: { name: string }) => t.name)).toEqual(['suggest_edit', 'write_first_draft', 'review_progress', 'note_voice_feedback']);
  });

  it('answers a notification with 202 and no body', async () => {
    expect((await setup().rpc({ jsonrpc: '2.0', method: 'notifications/initialized' })).status).toBe(202);
  });

  it('passes a suggestion on and tells the editor', async () => {
    const { rpc, calls, changed } = setup();
    const res = await (await rpc(call(args))).json();
    expect(res.result).toEqual({ content: [{ type: 'text', text: 'Suggested. Calvin will accept, tweak or reject it.' }], isError: false });
    expect(calls).toEqual([['a', { threadId: 't1', find: 'incredible', replace: 'a lot', reason: 'Plainer.', mechanical: false }]]);
    expect(changed).toEqual(['a']);
  });

  it('writes a first draft and tells the editor the new text', async () => {
    const { rpc, calls, wrote } = setup();
    const res = await (await rpc({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'write_first_draft', arguments: { text: '### Why' } } })).json();
    expect(res.result.isError).toBe(false);
    expect(calls).toEqual([['a', '### Why']]);
    expect(wrote).toEqual([['a', '---\n---\n\n### Why\n']]);
  });

  it('returns a refused first draft as a tool error, and tells the editor nothing', async () => {
    const { rpc, wrote } = setup('The post already has text.');
    const res = await (await rpc({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'write_first_draft', arguments: { text: '### Why' } } })).json();
    expect(res.result).toMatchObject({ isError: true, content: [{ text: 'The post already has text.' }] });
    expect(wrote).toEqual([]);
  });

  it('passes on critique progress', async () => {
    const { rpc, calls } = setup();
    const res = await (await rpc({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'review_progress', arguments: { title: 'Line critique', done: 2, total: 7 } } })).json();
    expect(res.result.isError).toBe(false);
    expect(calls).toEqual([['a', { title: 'Line critique', done: 2, total: 7 }]]);
  });

  it('returns a refused suggestion as a tool error Claude can read', async () => {
    const res = await (await setup('`find` is not in the post').rpc(call(args))).json();
    expect(res.result).toMatchObject({ isError: true, content: [{ text: '`find` is not in the post' }] });
  });

  it('rejects missing arguments, unknown tools and unknown methods', async () => {
    const { rpc } = setup();
    expect((await (await rpc(call({ thread_id: 't1' }))).json()).result.isError).toBe(true);
    expect((await (await rpc({ ...call(args), params: { name: 'nope' } })).json()).error.code).toBe(-32602);
    expect((await (await rpc({ jsonrpc: '2.0', id: 9, method: 'nope' })).json()).error.code).toBe(-32601);
  });

  it('only takes POST', async () => {
    expect((await setup().mcp('a', new Request('http://x/mcp/a'))).status).toBe(405);
  });
});

describe('share MCP tool', () => {
  function share(replaced = true, fail?: string) {
    const writes: unknown[] = [];
    const changed: string[] = [];
    const state = { schemaVersion: 1, networks: {} } as ShareState;
    const mcp = createShareMcpHandler({
      suggestEdit: async (slug, s) => {
        writes.push([slug, s]);
        return [] as Thread[];
      },
      threadsChanged: (slug) => changed.push(slug),
      writeSocialPost: async (slug, w) => {
        writes.push([slug, w]);
        if (fail) throw new Error(fail);
        return { state, replaced };
      },
      changed: (slug) => changed.push(slug),
      noteVoice: async (slug, r) => void writes.push([slug, r]),
    });
    const rpc = async (body: object) => (await mcp('a', new Request('http://x/mcp-share/a', { method: 'POST', body: JSON.stringify(body) }))).json();
    const write = (a: object) => rpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'write_social_post', arguments: a } });
    return { rpc, write, writes, changed };
  }
  const text = (r: { result: { content: { text: string }[] } }) => r.result.content[0].text;

  it('lists write_social_post, suggest_edit and note_voice_feedback', async () => {
    const { rpc } = share();
    const list = await rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    expect(list.result.tools.map((t: { name: string }) => t.name)).toEqual(['write_social_post', 'suggest_edit', 'note_voice_feedback']);
    expect(SHARE_TOOL_NAMES).toEqual(['mcp__editor__write_social_post', 'mcp__editor__suggest_edit', 'mcp__editor__note_voice_feedback']);
  });

  it('passes a suggestion on, including an empty replacement, and tells the page', async () => {
    const { rpc, writes, changed } = share();
    const suggest = (a: object) => rpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'suggest_edit', arguments: a } });
    const ok = await suggest({ thread_id: 't1', find: 'very ', replace: '', reason: 'Cut it.' });
    expect(text(ok)).toBe('Suggested. Calvin can review it beside the text.');
    expect(writes).toEqual([['a', { threadId: 't1', find: 'very ', replace: '', reason: 'Cut it.' }]]);
    expect(changed).toEqual(['a']);
    expect((await suggest({ thread_id: 't1', find: 'x' })).result.isError).toBe(true);
  });

  it("notes Calvin's voice remarks", async () => {
    const { rpc, writes } = share();
    const r = await rpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'note_voice_feedback', arguments: { quote: 'never engineer', about: 'title' } } });
    expect(text(r)).toBe('Noted. It goes into future prompts on every surface.');
    expect(writes).toEqual([['a', { quote: 'never engineer', about: 'title' }]]);
  });

  it('saves the post, tells the page, and says where it went', async () => {
    const { write, writes, changed } = share();
    const res = await write({ network: 'linkedin', text: 'Hook.', hashtags: ['AI'], figure: 'preview', alt: 'Card.', claims_to_check: ['over a year'] });
    expect(text(res)).toBe('Saved; it shows in the text box.');
    expect(writes).toEqual([['a', { network: 'linkedin', text: 'Hook.', hashtags: ['AI'], figure: 'preview', alt: 'Card.', claims: ['over a year'] }]]);
    expect(changed).toEqual(['a']);
    expect(text(await share(false).write({ network: 'linkedin', text: 'Hook.', hashtags: [] }))).toMatch(/Versions menu/);
  });

  it('answers bad arguments and refusals as tool errors Claude can act on', async () => {
    const bad = await share().write({ network: 'linkedin', text: 'Hook.', hashtags: 'AI' });
    expect(bad.result.isError).toBe(true);
    const refused = await share(true, 'No figure "x".').write({ network: 'linkedin', text: 'Hook.', hashtags: [], figure: 'x' });
    expect(refused.result).toMatchObject({ isError: true, content: [{ text: 'No figure "x".' }] });
  });
});

describe('note_voice_feedback', () => {
  const note = (args: object) => ({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'note_voice_feedback', arguments: args } });

  it('passes the quote and what it says on', async () => {
    const { rpc, calls } = setup();
    const r = await (await rpc(note({ quote: "Don't call me an engineer", about: 'software developer, not engineer' }))).json();
    expect(r.result.isError).toBe(false);
    expect(calls).toEqual([['a', { quote: "Don't call me an engineer", about: 'software developer, not engineer' }]]);
  });

  it('refuses missing fields, and passes on a refusal', async () => {
    expect((await (await setup().rpc(note({ quote: 'x' }))).json()).result.isError).toBe(true);
    const r = await (await setup("`quote` isn't in any of Calvin's messages").rpc(note({ quote: 'x', about: 'y' }))).json();
    expect(r.result).toMatchObject({ isError: true, content: [{ text: "`quote` isn't in any of Calvin's messages" }] });
  });
});
