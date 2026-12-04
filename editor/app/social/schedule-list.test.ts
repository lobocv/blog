import { describe, expect, it, vi } from 'vitest';
import { FakeClock, FakeLiveChecker, FakeScheduler, MemoryPostLibrary, MemoryShareStore, MemorySocialStore } from '../testing/fakes.ts';
import { listScheduled, upcoming } from './schedule-list.ts';
import { checkScheduled, schedulePost } from './schedule-post.ts';
import { saveSocialPost } from './save-social-post.ts';
import { blogSubjects, standaloneSubjects } from './share-post.ts';

const published = (title: string) => `---\ntitle: "${title}"\nsummary: "S."\ndraft: false\ndate: 2026-11-24\ncategories: ["AI"]\n---\nBody.`;
const draft = '---\ntitle: Draft\ndraft: true\n---\n';
const thought = { date: '2026-11-24', text: 'Graphs beat grep' };

function setup() {
  const library = new MemoryPostLibrary({ first: published('First post'), second: published('Second post'), draft });
  const social = new MemorySocialStore();
  const scheduler = new FakeScheduler();
  const clock = new FakeClock();
  const checker = new FakeLiveChecker();
  const blog = { subjects: blogSubjects(library), share: new MemoryShareStore(), scheduler, checker, clock };
  const standalone = { subjects: standaloneSubjects(social), share: new MemoryShareStore(), scheduler, checker, clock };
  const lists = {
    blog: listScheduled({ ...blog, kind: 'share', check: checkScheduled(blog) }),
    standalone: listScheduled({ ...standalone, kind: 'standalone', check: checkScheduled(standalone) }),
  };
  const schedule = async (deps: typeof blog, key: string, network: string, at: string) => {
    await saveSocialPost(deps)(key, network, { text: `${network} text.`, hashtags: [], media: { kind: 'text-only' } });
    await schedulePost(deps)(key, network, new Date(at));
  };
  return { library, social, scheduler, blog, standalone, lists, schedule };
}

describe('listScheduled', () => {
  it('lists each kind of subject with its title, network and time', async () => {
    const { blog, lists, schedule } = setup();
    await schedule(blog, 'first', 'linkedin', '2026-11-27T09:00:00Z');
    const { posts, failed } = await lists.blog();
    expect(posts).toMatchObject([{ kind: 'share', key: 'first', title: 'First post', network: 'linkedin', label: 'LinkedIn', at: '2026-11-27T09:00:00.000Z' }]);
    expect(failed).toEqual([]);
  });

  it('checks each subject with Buffer first: a sent post is left off, and a lost one comes back with its reason', async () => {
    const { blog, scheduler, lists, schedule } = setup();
    await schedule(blog, 'first', 'linkedin', '2026-11-27T09:00:00Z');
    await schedule(blog, 'second', 'x', '2026-11-28T09:00:00Z');
    await schedule(blog, 'second', 'linkedin', '2026-11-29T09:00:00Z');
    const [sent] = [...scheduler.waiting.keys()];
    scheduler.statuses[sent] = { kind: 'sent', url: 'https://example.com/p/1', at: '2026-11-27T09:00:05.000Z' };
    scheduler.waiting.delete('buffer-3');
    const { posts, failed } = await lists.blog();
    expect(posts.map((p) => `${p.key}/${p.network}`)).toEqual(['second/x']);
    expect(failed).toMatchObject([{ kind: 'share', key: 'second', title: 'Second post', network: 'LinkedIn', reason: "it's no longer in Buffer" }]);
    expect((await blog.share.load('first'))?.networks.linkedin).toMatchObject({ status: 'posted' });
  });

  it("skips subjects with nothing scheduled, and doesn't ask Buffer about them", async () => {
    const { blog, scheduler, lists, schedule } = setup();
    await schedule(blog, 'first', 'linkedin', '2026-11-27T09:00:00Z');
    const status = vi.spyOn(scheduler, 'status');
    await lists.blog();
    expect(status).toHaveBeenCalledTimes(1);
  });

  it('leaves drafts out, since they cannot be shared', async () => {
    const { lists } = setup();
    expect((await lists.blog()).posts).toEqual([]);
  });
});

describe('upcoming', () => {
  it("lists every kind's scheduled posts in one list, soonest first", async () => {
    const { social, blog, standalone, lists, schedule } = setup();
    await social.saveStandalone({ id: 'graphs', source: { kind: 'thought', thought }, created: '2026-11-25T12:00:00.000Z' });
    await schedule(blog, 'first', 'linkedin', '2026-11-30T09:00:00Z');
    await schedule(standalone, 'graphs', 'x', '2026-11-27T09:00:00Z');
    const { posts } = await upcoming([lists.blog, lists.standalone])();
    expect(posts.map((p) => [p.kind, p.key, p.network])).toEqual([
      ['standalone', 'graphs', 'x'],
      ['share', 'first', 'linkedin'],
    ]);
  });
});
