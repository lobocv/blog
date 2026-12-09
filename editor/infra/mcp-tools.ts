// The tools Claude calls during a turn, as a small MCP server over HTTP (JSON-RPC, JSON
// responses, no sessions). Served by the editor itself, so a tool call lands in the process that
// owns the threads. See the Trellis decision record 2026-11-25-serve-the-editors-mcp-tools-over-http.md.
import type { Written } from '../app/social/write-social-post.ts';
import type { ShareState } from '../domain/social/social-post.ts';
import type { Thread } from '../domain/thread.ts';

/** Claude's note_voice_feedback tool, on both endpoints: what Calvin said about how he wants to sound. */
type NoteVoice = (slug: string, r: { quote: string; about: string }) => Promise<unknown>;

const NOTE_VOICE = {
  name: 'note_voice_feedback',
  description:
    'Record something Calvin said about how he wants to sound (tone, words, framing, what to avoid) that should apply beyond this one text, ' +
    "so future drafts and edits follow it. `quote` must be his exact words from this thread; it's refused otherwise. " +
    'Not for requests about this text alone (eg "shorter"), or about images, links or hashtags. One remark per call.',
  inputSchema: {
    type: 'object',
    properties: {
      quote: { type: 'string', description: "Calvin's words, copied exactly from his message (the part that says it)." },
      about: { type: 'string', description: 'What it tells you about his voice, in one short line (eg "says software developer, never engineer").' },
    },
    required: ['quote', 'about'],
  },
} as const;

async function noteVoice(note: NoteVoice, slug: string, a: Record<string, unknown>) {
  if (typeof a.quote !== 'string' || typeof a.about !== 'string') return { text: 'quote and about are required strings.', isError: true };
  await note(slug, { quote: a.quote, about: a.about });
  return { text: 'Noted. It goes into future prompts on every surface.' };
}

const SUGGEST_EDIT_NAME = 'suggest_edit';
const SUGGEST_EDIT_INPUT = {
  type: 'object',
  properties: {
    thread_id: { type: 'string', description: 'The thread the suggestion answers, as named in the message.' },
    find: { type: 'string', description: 'The exact text to replace.' },
    replace: { type: 'string', description: 'The new text.' },
    reason: { type: 'string', description: 'Why, in one short sentence.' },
  },
  required: ['thread_id', 'find', 'replace', 'reason'],
} as const;

type SuggestionArgs = { threadId: string; find: string; replace: string; reason: string };

/** The four fields suggest_edit has on both endpoints, or undefined when one isn't a string. */
function suggestionArgs(a: Record<string, unknown>): SuggestionArgs | undefined {
  if (![a.thread_id, a.find, a.replace, a.reason].every((v) => typeof v === 'string')) return undefined;
  return { threadId: a.thread_id as string, find: a.find as string, replace: a.replace as string, reason: a.reason as string };
}

const SUGGESTION_ARGS_ERROR = { text: 'thread_id, find, replace and reason are all required strings.', isError: true };

type Handlers = {
  suggestEdit: (
    slug: string,
    s: { threadId: string; find: string; replace: string; reason: string; mechanical?: boolean },
  ) => Promise<Thread[]>;
  reportReview: (slug: string, r: { title: string; done: number; total: number }) => Promise<Thread[]>;
  /** Writes the post's first text and returns the post's new text. Refused once the post has text. */
  writeFirstDraft: (slug: string, text: string) => Promise<string>;
  /** Tells the open editor about the change straight away, before Claude's turn ends. */
  changed: (slug: string, threads: Thread[]) => void;
  /** Tells the open editor the post's text changed, so it loads it. */
  wrote: (slug: string, text: string) => void;
  noteVoice: NoteVoice;
};

type Rpc = { jsonrpc: '2.0'; id?: string | number; method: string; params?: Record<string, unknown> };

const TOOLS = [
  {
    name: SUGGEST_EDIT_NAME,
    description:
      "Propose an edit to the post. It appears in the thread for Calvin to accept, tweak or reject; you can't change the post yourself " +
      '(except for its first text: see write_first_draft). ' +
      '`find` must be the exact words from the post as it is now (read it first), as short as is unambiguous. ' +
      'One suggestion per call. Put the reason in `reason`, not in your reply.',
    inputSchema: {
      type: 'object',
      properties: {
        ...SUGGEST_EDIT_INPUT.properties,
        mechanical: {
          type: 'boolean',
          description: 'True for a mechanical fix (typo, spacing, punctuation, capitalisation). The editor applies it straight away (Calvin can undo it), so use it only for fixes that change no meaning.',
        },
      },
      required: ['thread_id', 'find', 'replace', 'reason'],
    },
  },
  {
    name: 'write_first_draft',
    description:
      'Write the whole body of a post that has no prose yet: nothing below its front matter, or only an outline ' +
      '(headings, comments, @@ notes and imports). Use it for the approved outline, and for the first draft written from that outline, ' +
      'which replaces the outline. It goes straight into the post as plain text and shows in the editor. ' +
      'Leave out the front matter and imports: the post keeps its own. ' +
      'Refused once the post has prose; from then on, propose changes with suggest_edit.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'The Markdown body, which replaces everything below the front matter and imports.' },
      },
      required: ['text'],
    },
  },
  {
    name: 'review_progress',
    description:
      'Report progress through a checklist (eg a critique), shown to Calvin as "<title> · <done> of <total>". ' +
      'Call it when you start (done: 0) and after each item.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'eg "Line critique"' },
        done: { type: 'integer', minimum: 0 },
        total: { type: 'integer', minimum: 1 },
      },
      required: ['title', 'done', 'total'],
    },
  },
  NOTE_VOICE,
];

/** The tool names Claude is allowed to call without asking, as Claude Code names them. */
export const TOOL_NAMES = TOOLS.map((t) => `mcp__editor__${t.name}`);

type Tool = (typeof TOOLS)[number] | (typeof SHARE_TOOLS)[number] | typeof NOTE_VOICE;
type ToolResult = { text: string; isError?: boolean };

/** A tiny MCP server over HTTP: `call` runs a tool and returns its text, or undefined for an unknown tool. */
function serveTools(tools: readonly Tool[], call: (slug: string, name: string, args: Record<string, unknown>) => Promise<ToolResult | undefined>) {
  async function answer(slug: string, msg: Rpc): Promise<object | undefined> {
    const ok = (result: object) => ({ jsonrpc: '2.0', id: msg.id, result });
    const fail = (code: number, message: string) => ({ jsonrpc: '2.0', id: msg.id, error: { code, message } });
    if (msg.id === undefined) return undefined; // a notification: nothing to answer

    switch (msg.method) {
      case 'initialize':
        return ok({
          protocolVersion: (msg.params?.protocolVersion as string | undefined) ?? '2025-06-18',
          capabilities: { tools: {} },
          serverInfo: { name: 'writing-editor', version: '1' },
        });
      case 'ping':
        return ok({});
      case 'tools/list':
        return ok({ tools });
      case 'tools/call': {
        const { name, arguments: a = {} } = (msg.params ?? {}) as { name: string; arguments?: Record<string, unknown> };
        const result = await call(slug, name, a).catch((err: Error) => ({ text: err.message, isError: true }));
        if (!result) return fail(-32602, `Unknown tool "${name}".`);
        return ok({ content: [{ type: 'text', text: result.text }], isError: result.isError ?? false });
      }
      default:
        return fail(-32601, `Unknown method "${msg.method}".`);
    }
  }

  /** Handles one HTTP request to the tools' URL for a post. */
  return async (slug: string, req: Request): Promise<Response> => {
    if (req.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST' } });
    let body: Rpc | Rpc[];
    try {
      body = await req.json();
    } catch {
      return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, { status: 400 });
    }
    const replies = (await Promise.all((Array.isArray(body) ? body : [body]).map((m) => answer(slug, m)))).filter(Boolean);
    if (!replies.length) return new Response(null, { status: 202 });
    return Response.json(Array.isArray(body) ? replies : replies[0]);
  };
}

/** The writing editor's tools, at /mcp/<slug>. */
export function createMcpHandler({ suggestEdit, reportReview, writeFirstDraft, changed, wrote, noteVoice: note }: Handlers) {
  return serveTools(TOOLS, async (slug, name, a) => {
    const run = async (work: () => Promise<Thread[]>, done: string) => {
      changed(slug, await work());
      return { text: done };
    };
    if (name === SUGGEST_EDIT_NAME) {
      const fields = suggestionArgs(a);
      if (!fields) return SUGGESTION_ARGS_ERROR;
      const s = { ...fields, mechanical: a.mechanical === true };
      return run(() => suggestEdit(slug, s), 'Suggested. Calvin will accept, tweak or reject it.');
    }
    if (name === 'write_first_draft') {
      if (typeof a.text !== 'string') return { text: 'text is a required string.', isError: true };
      wrote(slug, await writeFirstDraft(slug, a.text));
      return { text: 'Written. It shows in the editor. From now on, propose changes with suggest_edit.' };
    }
    if (name === 'review_progress') {
      if (typeof a.title !== 'string' || typeof a.done !== 'number' || typeof a.total !== 'number') {
        return { text: 'title (string), done and total (numbers) are required.', isError: true };
      }
      return run(() => reportReview(slug, { title: a.title as string, done: a.done as number, total: a.total as number }), 'Noted.');
    }
    if (name === NOTE_VOICE.name) return noteVoice(note, slug, a);
    return undefined;
  });
}

const SHARE_TOOLS = [
  {
    name: 'write_social_post',
    description:
      "Write the first draft of a network's post: it's refused once that network has text, so use suggest_edit then. It's saved as a version straight away and shows in the text box, unless Calvin " +
      "has typed since your turn started, in which case it waits in his Versions menu. Leave the link and hashtags out of `text`: " +
      'the editor adds them.',
    inputSchema: {
      type: 'object',
      properties: {
        network: { type: 'string', description: 'The network id, as the message lists it.' },
        text: { type: 'string', description: 'The post text, without the link or hashtags.' },
        hashtags: { type: 'array', items: { type: 'string' }, description: "Without the #, within the network's range." },
        figure: { type: 'string', description: "The key of the figure the image shows, when the post carries one (eg \"preview\")." },
        alt: { type: 'string', description: 'Alt text for the image: what it shows.' },
        claims_to_check: {
          type: 'array',
          items: { type: 'string' },
          description: "Claims in the text you couldn't find in the post or brief, shown to Calvin to check.",
        },
      },
      required: ['network', 'text', 'hashtags'],
    },
  },
  {
    name: SUGGEST_EDIT_NAME,
    description:
      "Propose an exact edit to the active network's draft. It appears beside the text for Calvin to accept, tweak or reject; you can't change a draft that has text yourself. " +
      '`find` must be the exact words from the draft as it is now, and occur once: add surrounding words if they repeat. ' +
      'One suggestion per call. Put the reason in `reason`, not in your reply.',
    inputSchema: SUGGEST_EDIT_INPUT,
  },
  NOTE_VOICE,
] as const;

type ShareHandlers = {
  suggestEdit: (slug: string, s: SuggestionArgs) => Promise<Thread[]>;
  /** Tells the open share page about the changed threads straight away, before Claude's turn ends. */
  threadsChanged: (slug: string, threads: Thread[]) => void;
  writeSocialPost: (slug: string, w: Written) => Promise<{ state: ShareState; replaced: boolean }>;
  /** Tells the open share page straight away, before Claude's turn ends. */
  changed: (slug: string, state: ShareState) => void;
  noteVoice: NoteVoice;
};

/** The share page's tools, at /mcp-share/<slug>. Its suggest_edit proposes plain-text edits to a network's draft. */
export function createShareMcpHandler({ suggestEdit, threadsChanged, writeSocialPost, changed, noteVoice: note }: ShareHandlers) {
  return serveTools(SHARE_TOOLS, async (slug, name, a) => {
    if (name === NOTE_VOICE.name) return noteVoice(note, slug, a);
    if (name === SUGGEST_EDIT_NAME) {
      const fields = suggestionArgs(a);
      if (!fields) return SUGGESTION_ARGS_ERROR;
      threadsChanged(slug, await suggestEdit(slug, fields));
      return { text: 'Suggested. Calvin can review it beside the text.' };
    }
    if (name !== 'write_social_post') return undefined;
    const strings = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === 'string');
    if (typeof a.network !== 'string' || typeof a.text !== 'string' || !strings(a.hashtags)) {
      return { text: 'network and text (strings) and hashtags (a list of strings) are required.', isError: true };
    }
    if ((a.figure !== undefined && typeof a.figure !== 'string') || (a.alt !== undefined && typeof a.alt !== 'string') || (a.claims_to_check !== undefined && !strings(a.claims_to_check))) {
      return { text: 'figure and alt are strings, and claims_to_check a list of strings.', isError: true };
    }
    const { state, replaced } = await writeSocialPost(slug, { network: a.network, text: a.text, hashtags: a.hashtags, figure: a.figure, alt: a.alt, claims: a.claims_to_check });
    changed(slug, state);
    return { text: replaced ? 'Saved; it shows in the text box.' : "Saved as a version. Calvin was typing, so it's in his Versions menu to restore." };
  });
}

/** The share tools' names, as Claude Code names them. */
export const SHARE_TOOL_NAMES = SHARE_TOOLS.map((t) => `mcp__editor__${t.name}`);
