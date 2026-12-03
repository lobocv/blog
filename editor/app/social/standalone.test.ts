import { describe, expect, it } from 'vitest';
import { PAGE } from '../../domain/thread.ts';
import { Refused } from '../errors.ts';
import { chooseLink } from './choose-link.ts';
import { preflight } from './open-share.ts';
import { standaloneSubjects } from './share-post.ts';
import { FIRST_ASK, listStandalones, setStandaloneLink, startStandalone } from './standalone.ts';
import { FakeClock, FakeLiveChecker, MemoryIdeasFile, MemoryShareStore, MemoryShortLinks, MemorySocialStore, MemoryThreadStore } from '../testing/fakes.ts';

const thoughtsMd = '## Thoughts\n\n- 2026-11-24: [trellis] Graphs beat grep\n- 2026-11-23: Reviews are a symptom\n';

function setup() {
  return { thoughts: new MemoryIdeasFile(thoughtsMd), social: new MemorySocialStore(), threads: new MemoryThreadStore(), clock: new FakeClock(), share: new MemoryShareStore() };
}

describe('startStandalone', () => {
  it('makes a post from the thought, takes it off the list and asks Claude to draft', async () => {
    const deps = setup();
    const thought = { date: '2026-11-24', text: 'Graphs beat grep', series: 'trellis' };
    const { id, threadId } = await startStandalone(deps)(thought);
    expect(id).toBe('2026-11-25-graphs-beat-grep');
    expect(threadId).toBe(PAGE);
    expect(await deps.social.standalone(id)).toEqual({ id, source: { kind: 'thought', thought }, created: '2026-11-25T12:00:00.000Z' });
    expect(deps.thoughts.text).toBe('## Thoughts\n\n- 2026-11-23: Reviews are a symptom\n');
    const [page] = await deps.threads.load(id);
    expect(page.messages).toMatchObject([{ author: 'calvin', text: FIRST_ASK }]);
  });

  it("refuses a thought that's gone, and makes nothing", async () => {
    const deps = setup();
    await expect(startStandalone(deps)({ text: 'Not there' })).rejects.toThrow(Refused);
    expect(await deps.social.standalones()).toEqual([]);
  });

  it('gives two posts from the same words different ids', async () => {
    const deps = setup();
    deps.thoughts.text = '## Thoughts\n\n- 2026-11-24: Same\n- 2026-11-23: Same\n';
    const a = await startStandalone(deps)({ date: '2026-11-24', text: 'Same' });
    const b = await startStandalone(deps)({ date: '2026-11-23', text: 'Same' });
    expect([a.id, b.id]).toEqual(['2026-11-25-same', '2026-11-25-same-2']);
  });
});

describe('listStandalones', () => {
  it('lists each post with how many networks have text and are posted', async () => {
    const deps = setup();
    const { id } = await startStandalone(deps)({ date: '2026-11-24', text: 'Graphs beat grep', series: 'trellis' });
    await deps.share.update(id, () => ({
      state: {
        schemaVersion: 1,
        networks: {
          linkedin: { text: 'Posted one', status: 'posted', versions: [] },
          x: { text: 'Draft one', status: 'draft', versions: [] },
          bluesky: { text: '', status: 'draft', versions: [] },
        },
      },
      texts: {},
    }));
    expect(await listStandalones(deps)()).toEqual([{ id, title: 'Graphs beat grep', series: 'trellis', written: 2, posted: 1 }]);
  });
});

describe('setStandaloneLink', () => {
  const page = 'https://trellis.technology/';
  async function linked() {
    const deps = { ...setup(), checker: new FakeLiveChecker({ [page]: [{ ok: true, message: 'page loads (200)' }] }) };
    deps.checker.cards[page] = { title: 'Trellis', summary: 'A harness.' };
    const { id } = await startStandalone(deps)({ date: '2026-11-24', text: 'Graphs beat grep', series: 'trellis' });
    await deps.share.update(id, () => ({ state: { schemaVersion: 1, networks: { linkedin: { text: 'Have a look.', status: 'draft', versions: [] } } }, texts: {} }));
    await setStandaloneLink(deps)(id, page);
    return { ...deps, id };
  }

  it("saves the page with its card, and puts the link in the ready-to-paste text", async () => {
    const { social, share, id } = await linked();
    expect((await social.standalone(id))?.link).toEqual({ url: page, title: 'Trellis', summary: 'A harness.' });
    expect(share.texts.get(id)?.linkedin).toContain('https://trellis.technology/?utm_source=linkedin&utm_medium=social');
  });

  it('clears the link, so the post is text only again', async () => {
    const deps = await linked();
    await setStandaloneLink(deps)(deps.id, undefined);
    expect((await deps.social.standalone(deps.id))?.link).toBeUndefined();
    expect(deps.share.texts.get(deps.id)?.linkedin).not.toContain('trellis.technology');
  });

  it('refuses to change a standalone link while any network is scheduled', async () => {
    const deps = await linked();
    await deps.share.update(deps.id, (current) => ({
      state: { ...current!, networks: { ...current!.networks, x: { text: 'Held', status: 'scheduled', versions: [], scheduled: { at: '2026-11-26T09:00:00.000Z', id: 'buffer-1', text: 'Held' } } } }, texts: {},
    }));
    const beforePost = await deps.social.standalone(deps.id);
    const beforeState = await deps.share.load(deps.id);
    await expect(setStandaloneLink(deps)(deps.id, 'https://example.com/')).rejects.toThrow('post is scheduled');
    expect(await deps.social.standalone(deps.id)).toEqual(beforePost);
    expect(await deps.share.load(deps.id)).toEqual(beforeState);
  });

  it('checks the page where it is, and refuses a short link to another site', async () => {
    const deps = await linked();
    const subjects = standaloneSubjects(deps.social);
    const links = new MemoryShortLinks();
    // origin points pages on the site at a test server; this page isn't on the site.
    expect(await preflight({ ...deps, subjects, links, origin: 'http://127.0.0.1:9' })(deps.id)).toEqual([{ ok: true, message: 'page loads (200)' }]);
    const choose = chooseLink({ ...deps, subjects, links, randomBytes: (n) => new Uint8Array(n) });
    await expect(choose(deps.id, 'bluesky', 'short')).rejects.toThrow(Refused);
    expect(links.links).toEqual({});
  });
});
