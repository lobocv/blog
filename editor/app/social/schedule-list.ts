// The schedule page's list: every scheduled social post across articles and thoughts, after checking each with Buffer.
import { networks } from '../../domain/social/networks/registry.ts';
import type { ShareState } from '../../domain/social/social-post.ts';
import type { ScheduledCheck } from './schedule-post.ts';
import { type Deps } from './share-post.ts';

/** Which share page a subject opens: a published article's, or a thought's (a standalone post's). */
export type SubjectKind = 'share' | 'standalone';

/** One post waiting in Buffer, as the schedule page lists it. `kind` and `key` say which share page opens it. */
export type ScheduledEntry = { kind: SubjectKind; key: string; title: string; network: string; label: string; at: string; text: string };
export type ScheduleFailure = { kind: SubjectKind; key: string; title: string; network: string; reason: string };
export type Schedule = { posts: ScheduledEntry[]; failed: ScheduleFailure[] };

type ListDeps = Deps & { kind: SubjectKind; check: (key: string) => Promise<ScheduledCheck> };

const hasScheduled = (state: ShareState | undefined) => networks.some((n) => state?.networks[n.id]?.scheduled);

/** One kind of subject's scheduled posts, after checking each subject that has any with Buffer. */
export const listScheduled = (deps: ListDeps) => async (): Promise<Schedule> => {
  const posts: ScheduledEntry[] = [];
  const failed: ScheduleFailure[] = [];
  for (const key of await deps.subjects.keys()) {
    if (!hasScheduled(await deps.share.load(key))) continue;
    const { state, failed: back } = await deps.check(key);
    const { title } = await deps.subjects.get(key);
    for (const network of networks) {
      const scheduled = state.networks[network.id]?.scheduled;
      if (scheduled) posts.push({ kind: deps.kind, key, title, network: network.id, label: network.label, at: scheduled.at, text: scheduled.text });
    }
    failed.push(...back.map((f) => ({ kind: deps.kind, key, title, ...f })));
  }
  return { posts, failed };
};

/** Every kind's scheduled posts in one list, soonest first. */
export const upcoming = (lists: (() => Promise<Schedule>)[]) => async (): Promise<Schedule> => {
  const all = await Promise.all(lists.map((list) => list()));
  return { posts: all.flatMap((s) => s.posts).sort((a, b) => a.at.localeCompare(b.at)), failed: all.flatMap((s) => s.failed) };
};
