import type { ChildProcess } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { startEditor } from './start-editor.ts';

const port = 4460;
const url = `http://127.0.0.1:${port}/`;
let editor: ChildProcess;
let root: string;
let buffer: Server;
let scheduledInput: Record<string, unknown> | undefined;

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
  scheduledInput = undefined;
  buffer = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    const body = JSON.parse(Buffer.concat(chunks).toString()) as { query: string; variables: { input?: Record<string, unknown> } };
    response.setHeader('content-type', 'application/json');
    if (body.query.includes('query Organizations')) response.end(JSON.stringify({ data: { account: { organizations: [{ id: 'org-1', name: 'Calvin' }] } } }));
    else if (body.query.includes('query Channels')) response.end(JSON.stringify({ data: { channels: [{ id: 'channel-1', name: 'LinkedIn', service: 'linkedin' }] } }));
    else if (body.query.includes('mutation CreatePost')) {
      scheduledInput = body.variables.input;
      response.end(JSON.stringify({ data: { createPost: { __typename: 'PostActionSuccess', post: { id: 'buffer-post-1' } } } }));
    } else response.end(JSON.stringify({ data: { deletePost: { id: 'buffer-post-1' } } }));
  });
  await new Promise<void>((resolve) => buffer.listen(0, '127.0.0.1', resolve));
  process.env.BUFFER_API_KEY = 'test-buffer-key';
  const bufferPort = (buffer.address() as { port: number }).port;
  editor = await startEditor(root, port, '--no-preview', '--buffer-endpoint', `http://127.0.0.1:${bufferPort}`, '--claude', join(import.meta.dirname, '../infra/testdata/fake-claude.mjs'));
});

test.afterEach(async () => {
  editor?.kill();
  await new Promise<void>((resolve) => buffer?.close(() => resolve()));
  delete process.env.BUFFER_API_KEY;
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

test('Schedule sends text typed immediately before the click', async ({ page }) => {
  await page.goto(`${url}?social`);
  await page.getByLabel('A new thought').fill('The thought behind the post');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('listbox', { name: 'Thoughts' }).getByRole('option')).toHaveText([/The thought behind the post/]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\?standalone=\d{4}-\d{2}-\d{2}-the-thought-behind-the-post$/);

  const text = page.getByLabel('LinkedIn post text');
  await text.fill('Typed just before scheduling.');
  await page.getByRole('button', { name: 'Schedule', exact: true }).click();
  await expect(page.locator('.share-scheduled')).toContainText('Scheduled for');
  expect(scheduledInput?.text).toBe('Typed just before scheduling.');
  expect(scheduledInput?.channelId).toBe('channel-1');
  expect(scheduledInput?.mode).toBe('customScheduled');
  await expect(text).toHaveAttribute('contenteditable', 'false');
  await expect(page.getByRole('button', { name: /Copy text/ })).toBeDisabled();
  const shareFile = join(root, 'writing/social', new URL(page.url()).searchParams.get('standalone')!, 'share.json');
  expect(JSON.parse(await readFile(shareFile, 'utf8')).networks.linkedin.status).toBe('scheduled');

  await page.getByRole('button', { name: 'Unschedule' }).click();
  await expect(page.getByRole('button', { name: 'Schedule', exact: true })).toBeVisible();
  expect(JSON.parse(await readFile(shareFile, 'utf8')).networks.linkedin.status).toBe('ready');
});
