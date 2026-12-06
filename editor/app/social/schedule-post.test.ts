import { describe, expect, it } from 'vitest';
import { FakeClock, FakeLiveChecker, FakeScheduler, MemoryPostLibrary, MemoryShareStore } from '../testing/fakes.ts';
import type { Deps } from './share-post.ts';
import { blogSubjects } from './share-post.ts';
import { saveSocialPost } from './save-social-post.ts';
import { checkScheduled, reschedulePost, schedulePost, unschedulePost } from './schedule-post.ts';

const live = '---\ntitle: "Live post"\nsummary: "What it says."\ndraft: false\ndate: 2026-11-24\ncategories: ["AI", "Architecture"]\n---\nBody.';

function setup() {
  const library = new MemoryPostLibrary({ live });
  const share = new MemoryShareStore();
  const checker = new FakeLiveChecker();
  const scheduler = new FakeScheduler();
  const clock = new FakeClock();
  const deps: Deps & { checker: FakeLiveChecker; scheduler: FakeScheduler; clock: FakeClock; origin: string } = {
    subjects: blogSubjects(library), share, checker, scheduler, clock, origin: 'http://127.0.0.1:9',
  };
  return { deps, share, checker, scheduler, clock };
}

describe('schedulePost', () => {
  it('hands the ready-to-paste text and time to the network scheduler and records it', async () => {
    const { deps, scheduler } = setup();
    await saveSocialPost(deps)('live', 'linkedin', { text: 'Post text.', hashtags: [], media: { kind: 'link-card' } });
    const at = new Date('2026-11-26T09:00:00.000Z');
    const state = await schedulePost(deps)('live', 'linkedin', at);
    expect([...scheduler.waiting.values()]).toEqual([{
      service: 'linkedin', label: 'LinkedIn',
      text: 'Post text.\n\nhttps://www.lobocv.com/posts/live/?utm_source=linkedin&utm_medium=social',
      at,
    }]);
    expect(state.networks.linkedin).toMatchObject({ status: 'scheduled', scheduled: { at: at.toISOString(), id: 'buffer-1' } });
  });

  it('refuses an empty post or a time in the past before calling the scheduler', async () => {
    const { deps, scheduler } = setup();
    await expect(schedulePost(deps)('live', 'linkedin', new Date('2026-11-24T12:00:00Z'))).rejects.toThrow('Pick a time in the future.');
    await expect(schedulePost(deps)('live', 'linkedin', new Date('2026-11-26T12:00:00Z'))).rejects.toThrow('post is empty');
    expect(scheduler.waiting.size).toBe(0);
  });

  it('requires a current rendered image that is live on the site', async () => {
    const { deps, share, checker, scheduler } = setup();
    await share.update('live', () => ({
      state: { schemaVersion: 1, networks: { linkedin: { text: 'Image post.', status: 'ready', versions: [], media: { kind: 'image' } } } }, texts: {},
    }));
    await expect(schedulePost(deps)('live', 'linkedin', new Date('2026-11-26T12:00:00Z'))).rejects.toThrow('Render the LinkedIn image');
    await share.update('live', (current) => ({
      state: { ...current!, networks: { ...current!.networks, linkedin: { ...current!.networks.linkedin, rendered: { key: '["preview","day","auto"]', shape: 'landscape', width: 1200, height: 628, at: 'now' } } } }, texts: {},
    }));
    checker.images['http://127.0.0.1:9/share/live/linkedin.png'] = false;
    await expect(schedulePost(deps)('live', 'linkedin', new Date('2026-11-26T12:00:00Z'))).rejects.toThrow("isn't live on the site yet");
    expect(scheduler.waiting.size).toBe(0);
  });

  it('hands Buffer the public URL for a rendered image after checking it loads', async () => {
    const { deps, share, checker, scheduler } = setup();
    await share.update('live', () => ({
      state: { schemaVersion: 1, networks: { linkedin: { text: 'Image post.', status: 'ready', versions: [], media: { kind: 'image' }, rendered: { key: '["preview","day","auto"]', shape: 'landscape', width: 1200, height: 628, at: 'now' } } } }, texts: {},
    }));
    checker.images['http://127.0.0.1:9/share/live/linkedin.png'] = true;
    const state = await schedulePost(deps)('live', 'linkedin', new Date('2026-11-26T12:00:00Z'));
    expect(checker.urls).toContain('http://127.0.0.1:9/share/live/linkedin.png');
    expect([...scheduler.waiting.values()][0]?.imageUrl).toBe('https://www.lobocv.com/share/live/linkedin.png');
    expect(state.networks.linkedin.status).toBe('scheduled');
  });

  it('cancels Buffer if the share state changes before the scheduled record is saved', async () => {
    const { deps, share, scheduler } = setup();
    await saveSocialPost(deps)('live', 'linkedin', { text: 'Post text.', hashtags: [], media: { kind: 'link-card' } });
    const update = share.update.bind(share);
    const schedule = scheduler.schedule.bind(scheduler);
    scheduler.schedule = async (post) => {
      const id = await schedule(post);
      await update('live', (current) => ({ state: { ...current!, networks: { ...current!.networks, linkedin: { ...current!.networks.linkedin, text: 'Changed.' } } }, texts: {} }));
      return id;
    };
    await expect(schedulePost(deps)('live', 'linkedin', new Date('2026-11-26T12:00:00Z'))).rejects.toThrow('post changed while it was being scheduled');
    expect(scheduler.waiting.size).toBe(0);
  });

  it('says how to configure Buffer when its key is missing', async () => {
    const { deps } = setup();
    deps.scheduler = undefined as never;
    await expect(schedulePost(deps)('live', 'linkedin', new Date('2026-11-26T12:00:00Z'))).rejects.toThrow('Scheduling needs a Buffer API key: add BUFFER_API_KEY to your Infisical project, then restart `just write`.');
  });
});

describe('unschedulePost', () => {
  it('cancels the queued post and brings it back to ready', async () => {
    const { deps, share, scheduler } = setup();
    await saveSocialPost(deps)('live', 'linkedin', { text: 'Post text.', hashtags: [], media: { kind: 'link-card' } });
    const state = await schedulePost(deps)('live', 'linkedin', new Date('2026-11-26T12:00:00Z'));
    const back = await unschedulePost(deps)('live', 'linkedin');
    expect(scheduler.waiting.size).toBe(0);
    expect(back.networks.linkedin).toMatchObject({ status: 'ready' });
    expect('scheduled' in back.networks.linkedin).toBe(false);
    expect(share.texts.get('live')?.linkedin).toContain('Post text.');
    expect(state.networks.linkedin.status).toBe('scheduled');
  });

  it('finishes if Buffer already removed the post', async () => {
    const { deps, share } = setup();
    await share.update('live', () => ({ state: { schemaVersion: 1, networks: { linkedin: { text: 'Post text.', status: 'scheduled', versions: [], scheduled: { at: '2026-11-26T12:00:00.000Z', id: 'gone', text: 'Post text.' } } } }, texts: {} }));
    await expect(unschedulePost(deps)('live', 'linkedin')).resolves.toMatchObject({ networks: { linkedin: { status: 'ready' } } });
  });
});

describe('reschedulePost', () => {
  async function scheduled() {
    const ctx = setup();
    await saveSocialPost(ctx.deps)('live', 'linkedin', { text: 'Post text.', hashtags: [], media: { kind: 'link-card' } });
    const first = await schedulePost(ctx.deps)('live', 'linkedin', new Date('2026-11-26T14:00:00Z'));
    return { ...ctx, first: first.networks.linkedin.scheduled! };
  }

  it('moves the same text to the new time', async () => {
    const { deps, scheduler, first } = await scheduled();
    const at = new Date('2026-11-28T17:30:00Z');
    const state = await reschedulePost(deps)('live', 'linkedin', at);
    expect(scheduler.waiting.has(first.id)).toBe(false);
    expect([...scheduler.waiting.values()]).toEqual([expect.objectContaining({ text: first.text, at })]);
    expect(state.networks.linkedin).toMatchObject({ status: 'scheduled', scheduled: { at: at.toISOString(), text: first.text } });
  });

  it('refuses a past time first', async () => {
    const { deps, scheduler, first } = await scheduled();
    await expect(reschedulePost(deps)('live', 'linkedin', new Date('2026-11-24T12:00:00Z'))).rejects.toThrow('Pick a time in the future.');
    expect(scheduler.waiting.has(first.id)).toBe(true);
  });

  it('leaves the post ready when scheduling again fails', async () => {
    const { deps, scheduler, share } = await scheduled();
    scheduler.refuse = 'Buffer said no.';
    await expect(reschedulePost(deps)('live', 'linkedin', new Date('2026-11-28T17:30:00Z'))).rejects.toThrow("Buffer said no. It's unscheduled now: schedule it again from its share page.");
    expect(scheduler.waiting.size).toBe(0);
    expect(JSON.stringify((await share.load('live'))?.networks.linkedin)).not.toContain('"scheduled"');
  });
});

describe('checkScheduled', () => {
  async function scheduled() {
    const ctx = setup();
    await saveSocialPost(ctx.deps)('live', 'linkedin', { text: 'Post text.', hashtags: [], media: { kind: 'link-card' } });
    const state = await schedulePost(ctx.deps)('live', 'linkedin', new Date('2026-11-26T12:00:00Z'));
    return { ...ctx, id: state.networks.linkedin.scheduled!.id, text: state.networks.linkedin.scheduled!.text };
  }

  it('records a sent post as posted with its link and the text handed over', async () => {
    const { deps, scheduler, id, text } = await scheduled();
    scheduler.statuses[id] = { kind: 'sent', url: 'https://www.linkedin.com/feed/update/1', at: '2026-11-26T12:00:03.000Z' };
    const { state, failed } = await checkScheduled(deps)('live');
    expect(failed).toEqual([]);
    expect(state.networks.linkedin).toMatchObject({ status: 'posted', posted: { url: 'https://www.linkedin.com/feed/update/1', at: '2026-11-26T12:00:03.000Z', text } });
    expect('scheduled' in state.networks.linkedin).toBe(false);
  });

  it("brings back a post Buffer couldn't send, with the reason", async () => {
    const { deps, scheduler, id } = await scheduled();
    scheduler.statuses[id] = { kind: 'failed', reason: 'The account was disconnected' };
    const { state, failed } = await checkScheduled(deps)('live');
    expect(failed).toEqual([{ network: 'LinkedIn', reason: 'The account was disconnected' }]);
    expect(state.networks.linkedin.status).toBe('ready');
    expect('scheduled' in state.networks.linkedin).toBe(false);
  });

  it('brings back a post Buffer no longer has', async () => {
    const { deps, scheduler, id } = await scheduled();
    scheduler.waiting.delete(id);
    const { state, failed } = await checkScheduled(deps)('live');
    expect(failed).toEqual([{ network: 'LinkedIn', reason: "it's no longer in Buffer" }]);
    expect(state.networks.linkedin.status).toBe('ready');
  });

  it('writes nothing while posts are waiting', async () => {
    const { deps, share } = await scheduled();
    const update = share.update.bind(share);
    let writes = 0;
    share.update = (...args) => { writes++; return update(...args); };
    const { state } = await checkScheduled(deps)('live');
    expect(writes).toBe(0);
    expect(state.networks.linkedin.status).toBe('scheduled');
  });

  it('leaves a post unscheduled meanwhile alone', async () => {
    const { deps, scheduler, id } = await scheduled();
    scheduler.statuses[id] = { kind: 'sent', url: 'https://www.linkedin.com/feed/update/1', at: '2026-11-26T12:00:03.000Z' };
    const status = scheduler.status.bind(scheduler);
    scheduler.status = async (ids) => {
      const found = await status(ids);
      await unschedulePost(deps)('live', 'linkedin');
      return found;
    };
    const { state, failed } = await checkScheduled(deps)('live');
    expect(failed).toEqual([]);
    expect(state.networks.linkedin.status).toBe('ready');
  });
});
