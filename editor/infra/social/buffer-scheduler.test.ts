import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import { Refused } from '../../app/errors.ts';
import type { Outgoing } from '../../app/ports.ts';
import { BufferScheduler } from './buffer-scheduler.ts';

const fixture = (name: string) => readFile(new URL(`./testdata/buffer/${name}.json`, import.meta.url), 'utf8').then(JSON.parse);

async function server() {
  const requests: { query: string; variables: Record<string, unknown> }[] = [];
  let createError = false;
  const http = createServer(async (req, res) => {
    const body = await new Promise<string>((resolve) => {
      let text = '';
      req.setEncoding('utf8').on('data', (chunk) => (text += chunk)).on('end', () => resolve(text));
    });
    const request = JSON.parse(body);
    requests.push(request);
    const filename = request.query.includes('Organizations') ? 'organizations' :
      request.query.includes('Channels') ? 'channels' :
      request.query.includes('CreatePost') ? (createError ? 'create-post-error' : 'create-post') :
      request.query.includes('query Post(') ? (({ 'post-sent': 'post-sent', 'post-failed': 'post-failed', 'post-waiting': 'post-waiting' } as Record<string, string>)[request.variables.input.id] ?? 'post-unknown') :
      request.query.includes('DeletePost') ? (request.variables.input.id === 'missing' ? 'delete-post-missing' : 'delete-post') : 'unknown';
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(await fixture(filename)));
  });
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
  const endpoint = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  return { requests, endpoint, setCreateError: () => (createError = true), close: () => new Promise<void>((resolve, reject) => http.close((err) => err ? reject(err) : resolve())) };
}

const post: Outgoing = { service: 'twitter', label: 'X', text: 'Post text', at: new Date('2026-11-26T09:00:00.000Z'), imageUrl: 'https://www.lobocv.com/share/live/x.png' };

describe('BufferScheduler', () => {
  it('creates a scheduled post on the network channel with its text, time and image URL', async () => {
    const api = await server();
    try {
      const scheduler = new BufferScheduler({ apiKey: 'test-key', endpoint: api.endpoint });
      expect(await scheduler.schedule(post)).toBe('post-123');
      expect(api.requests.map((r) => r.query)).toEqual(expect.arrayContaining([expect.stringContaining('channels'), expect.stringContaining('createPost')]));
      expect(api.requests.at(-1)?.variables).toEqual({ input: {
        channelId: 'channel-x', text: 'Post text', schedulingType: 'automatic', mode: 'customScheduled', dueAt: '2026-11-26T09:00:00.000Z',
        assets: [{ image: { url: 'https://www.lobocv.com/share/live/x.png' } }],
      } });
    } finally { await api.close(); }
  });

  it("turns Buffer's user error into Refused with its message", async () => {
    const api = await server();
    try {
      api.setCreateError();
      await expect(new BufferScheduler({ apiKey: 'test-key', endpoint: api.endpoint }).schedule(post)).rejects.toBeInstanceOf(Refused);
    } finally { await api.close(); }
  });

  it('deletes a scheduled post by id', async () => {
    const api = await server();
    try {
      await new BufferScheduler({ apiKey: 'test-key', endpoint: api.endpoint }).cancel('post-123');
      expect(api.requests.at(-1)?.variables).toEqual({ input: { id: 'post-123' } });
    } finally { await api.close(); }
  });

  it('succeeds when Buffer says the post id was not found', async () => {
    const api = await server();
    try {
      await expect(new BufferScheduler({ apiKey: 'test-key', endpoint: api.endpoint }).cancel('missing')).resolves.toBeUndefined();
    } finally { await api.close(); }
  });

  it("reads each post's status", async () => {
    const api = await server();
    try {
      const status = await new BufferScheduler({ apiKey: 'test-key', endpoint: api.endpoint }).status(['post-sent', 'post-failed', 'post-waiting', 'post-unknown']);
      expect(status).toEqual({
        'post-sent': { kind: 'sent', url: 'https://www.linkedin.com/feed/update/urn:li:share:1234567890', at: '2026-11-26T09:00:04.000Z' },
        'post-failed': { kind: 'failed', reason: 'The LinkedIn account was disconnected' },
        'post-waiting': { kind: 'waiting' },
        'post-unknown': { kind: 'gone' },
      });
    } finally { await api.close(); }
  });
});
