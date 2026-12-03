import type { ChildProcess } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { startEditor } from './start-editor.ts';

const port = 4460;
const url = `http://127.0.0.1:${port}/`;
let editor: ChildProcess;
let root: string;

test.beforeEach(async ({ context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  // A throwaway repo with no posts, only the thoughts file.
  root = await mkdtemp(join(tmpdir(), 'editor-standalone-'));
  await mkdir(join(root, 'src/content/articles'), { recursive: true });
  await mkdir(join(root, 'writing'), { recursive: true });
  await writeFile(join(root, 'writing/thoughts.md'), '# Thoughts\n\n## Thoughts\n');
  // Claude is a fake that makes the tool calls in tools.json, then replays a recorded reply.
  process.env.FAKE_CLAUDE_STREAM = join(import.meta.dirname, '../infra/testdata/reply.jsonl');
  process.env.FAKE_CLAUDE_DELAY = '0';
  process.env.FAKE_CLAUDE_TOOLS = join(root, 'tools.json');
  process.env.FAKE_CLAUDE_ARGS = join(root, 'claude-args');
  editor = await startEditor(root, port, '--no-preview', '--claude', join(import.meta.dirname, '../infra/testdata/fake-claude.mjs'));
});

test.afterEach(async () => {
  editor?.kill();
  if (root) await rm(root, { recursive: true, force: true });
});

test('a thought becomes a text-only post that Claude drafts, and shows on the thoughts page', async ({ page }) => {
  await writeFile(
    join(root, 'tools.json'),
    JSON.stringify([{ name: 'write_social_post', arguments: { network: 'linkedin', text: 'Reviews catch symptoms.', hashtags: ['CodeReview'] } }]),
  );
  await page.goto(`${url}?social`);
  await expect(page.getByLabel('A new thought')).toBeFocused();
  await page.keyboard.type('Reviews are a symptom');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('listbox', { name: 'Thoughts' }).getByRole('option')).toHaveText([/Reviews are a symptom/]);

  // ↵ on the thought makes the post and opens its share page, where Claude drafts straight away.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\?standalone=\d{4}-\d{2}-\d{2}-reviews-are-a-symptom$/);
  const id = new URL(page.url()).searchParams.get('standalone')!;
  const thread = page.getByLabel('Claude', { exact: true });
  await expect(thread).toContainText('Draft a post for each network from this thought.');
  await expect(page.getByLabel('LinkedIn post text')).toHaveText('Reviews catch symptoms.');

  // Text only: the thought where a blog post shows its title and card, and no pre-flight, link or media.
  await expect(page.locator('.share-head')).toContainText('Reviews are a symptom');
  await expect(page.getByLabel('Pre-flight')).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Link' })).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Media' })).toHaveCount(0);

  // The ready-to-paste text has no link, and the files live in writing/social/<id>/.
  expect(await readFile(join(root, 'writing/social', id, 'linkedin.txt'), 'utf8')).toBe('Reviews catch symptoms.\n\n#CodeReview\n');
  expect(JSON.parse(await readFile(join(root, 'writing/social', id, 'post.json'), 'utf8')).source.thought.text).toBe('Reviews are a symptom');
  expect(await readFile(join(root, 'writing/thoughts.md'), 'utf8')).not.toContain('Reviews are a symptom');

  // Claude got the standalone prompt and its own tool endpoint.
  const args: string[] = JSON.parse((await readFile(join(root, 'claude-args'), 'utf8')).split('\n')[0]);
  expect(args[args.indexOf('--append-system-prompt') + 1]).toContain('turning one of his thoughts into a social post');
  expect(JSON.parse(args[args.indexOf('--mcp-config') + 1]).mcpServers.editor.url).toMatch(new RegExp(`/mcp-standalone/${id}$`));

  // Esc goes back to the thoughts page, which lists the post; ↵ opens it again.
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(`${url}?social`);
  await expect(page.getByRole('listbox', { name: 'Posts' }).getByRole('option')).toHaveText([/Reviews are a symptom/]);
  await expect(page.getByRole('listbox', { name: 'Posts' })).toContainText('1 drafted');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`${url}?standalone=${id}`);
});
