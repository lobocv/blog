import { describe, expect, it } from 'vitest';
import { bluesky } from './networks/bluesky/index.ts';
import { linkedin } from './networks/linkedin/index.ts';
import { x } from './networks/x/index.ts';
import { describeNetwork, draftRequest, SHARE_SYSTEM_PROMPT, sharePrompt, STANDALONE_SYSTEM_PROMPT, type ShareTurn } from './share-prompt.ts';
import { resolvePost } from './resolve.ts';
import { emptyPost } from './social-post.ts';

const ctx = { postUrl: 'https://www.lobocv.com/posts/a/', categories: ['AI'], title: 'A post', summary: 'What it says.', figures: [{ key: 'preview', label: 'Preview card', figure: { kind: 'preview' as const } }] };
const figures = [
  { key: 'preview', label: 'Preview card', figure: { kind: 'preview' as const } },
  { key: 'component:src/components/post/Tree.astro', label: 'Tree', figure: { kind: 'component' as const, source: 'src/components/post/Tree.astro' } },
];
const turn = (over: Partial<ShareTurn> = {}): ShareTurn => ({
  first: true,
  title: 'A post',
  source: { kind: 'post', postPath: 'src/content/articles/a/index.mdx', briefPath: 'writing/articles/a/brief.md' },
  figures,
  networks: [{ network: linkedin, resolved: resolvePost(linkedin, { ...emptyPost(), text: 'Hook.' }, ctx), failures: [] }],
  messages: [{ author: 'calvin', text: 'Draft the LinkedIn post.' }],
  ...over,
});

describe('sharePrompt', () => {
  it('tells Claude X and Bluesky want one or two hashtags', () => {
    for (const network of [x, bluesky]) {
      const description = describeNetwork(network);
      expect(description).toContain('1 to 2 hashtags');
      expect(description).toContain('one or two hashtags');
    }
  });

  it('says what to read and the rules on the first turn only', () => {
    const first = sharePrompt(turn());
    expect(first).toContain('read the post, its brief (writing/articles/a/brief.md, if it exists) and docs/voice.md');
    expect(first).toContain(describeNetwork(linkedin));
    expect(first).toContain('- component:src/components/post/Tree.astro: Tree');
    const later = sharePrompt(turn({ first: false }));
    expect(later).not.toContain('docs/voice.md');
    expect(later).not.toContain('Figures an image can show');
  });

  it('quotes the thought for a standalone post, with no figures to pick from', () => {
    const resolved = resolvePost(linkedin, emptyPost(), { ...ctx, postUrl: undefined });
    const p = sharePrompt(turn({ source: { kind: 'thought', text: 'Reviews are a symptom.' }, figures: [], networks: [{ network: linkedin, resolved, failures: [] }] }));
    expect(p).toContain(`This is a standalone post, made from this thought of Calvin's:\n"""\nReviews are a symptom.\n"""`);
    expect(p).not.toContain('read the post');
    expect(p).not.toContain('Figures an image can show');
    expect(p).toContain('Media: text-only');
    const textOnly = sharePrompt(turn({ source: { kind: 'thought', text: 'x' }, figures: [], networks: [{ network: linkedin, resolved, failures: [], media: ['text-only'] }] }));
    expect(textOnly).toContain(describeNetwork(linkedin, ['text-only']));
    expect(textOnly).toContain('This post is text only.');
    expect(textOnly).not.toContain('It can carry');
  });

  it('shows each network as it stands, then the thread', () => {
    const p = sharePrompt(turn({ first: false, messages: [{ author: 'calvin', text: 'Shorter.' }, { author: 'claude', text: 'Done.' }, { author: 'calvin', text: 'Again.' }] }));
    expect(p).toContain('## LinkedIn\nText on screen:\n"""\nHook.\n"""');
    expect(p).toContain('Hashtags: #AI #AIAgents #SoftwareEngineering');
    expect(p).toContain('Link: https://www.lobocv.com/posts/a/?utm_source=linkedin&utm_medium=social');
    expect(p).toContain('Image: Preview card (day), alt text "A post. What it says."');
    expect(p.endsWith('Calvin: Shorter.\n\nYou: Done.\n\nCalvin: Again.')).toBe(true);
  });

  it("names failing checks, and Claude's version when Calvin rewrote it", () => {
    const n = turn().networks[0];
    const p = sharePrompt(
      turn({ networks: [{ ...n, failures: [{ check: 'banned', message: 'Reads as AI-written: "leverage"', ranges: [] }], rewrite: { text: 'Mine.', hashtags: [], author: 'claude', at: 'x' } }] }),
    );
    expect(p).toContain('Failing checks: Reads as AI-written: "leverage"');
    expect(p).toContain('Calvin rewrote your last version. Yours was:\n"""\nMine.\n"""');
  });

  it('shows empty text as empty', () => {
    const n = turn().networks[0];
    expect(sharePrompt(turn({ networks: [{ ...n, resolved: resolvePost(linkedin, emptyPost(), ctx) }] }))).toContain('Text on screen:\n(empty)');
  });
});

describe('draftRequest', () => {
  it('drafts from an empty box and critiques a draft', () => {
    expect(draftRequest(linkedin, ' ')).toBe('Draft the LinkedIn post.');
    expect(draftRequest(linkedin, 'Mine.')).toBe('Critique my LinkedIn draft, then rewrite it.');
  });
});

it('keeps the system prompts free of em-dashes', () => {
  expect(SHARE_SYSTEM_PROMPT).not.toContain('—');
  expect(STANDALONE_SYSTEM_PROMPT).not.toContain('—');
});
