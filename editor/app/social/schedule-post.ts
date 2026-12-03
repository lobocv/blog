import { shareImageUrl } from '../../domain/social/links.ts';
import { networkById } from '../../domain/social/networks/registry.ts';
import { imageKey, resolvePost } from '../../domain/social/resolve.ts';
import { clearScheduled, markScheduled, type ShareState } from '../../domain/social/social-post.ts';
import { NotFound, Refused } from '../errors.ts';
import type { Clock, LiveChecker, Scheduler } from '../ports.ts';
import { changePost, fill, type Deps } from './share-post.ts';

type ScheduleDeps = Deps & { scheduler?: Scheduler; checker: LiveChecker; clock: Clock; origin?: string };
type UnscheduleDeps = Deps & { scheduler?: Scheduler };

function needScheduler(scheduler?: Scheduler): Scheduler {
  if (!scheduler) throw new Refused('Scheduling needs a Buffer API key: add BUFFER_API_KEY to your Infisical project, then restart `just write`.');
  return scheduler;
}

async function load(deps: Deps, key: string, networkId: string) {
  const subject = await deps.subjects.get(key);
  const network = networkById(networkId);
  if (!network) throw new NotFound(`No network named "${networkId}".`);
  const post = fill(await deps.share.load(key)).networks[network.id];
  return { subject, network, post };
}

/** Hands the post to the scheduler, then records the exact text that it will send. */
export const schedulePost = (deps: ScheduleDeps) => async (key: string, networkId: string, at: Date): Promise<ShareState> => {
  const scheduler = needScheduler(deps.scheduler);
  if (at <= deps.clock.now()) throw new Refused('Pick a time in the future.');
  const { subject, network, post } = await load(deps, key, networkId);
  if (post.status === 'scheduled' || post.status === 'posted') throw new Refused(`The ${network.label} post is already ${post.status}.`);
  if (!post.text.trim()) throw new Refused(`The ${network.label} post is empty.`);
  const resolved = resolvePost(network, post, subject);
  if (resolved.image && post.rendered?.key !== imageKey(resolved.image)) {
    throw new Refused(`Render the ${network.label} image from its current choices before scheduling.`);
  }
  const imageUrl = resolved.image ? shareImageUrl(key, network.id) : undefined;
  if (imageUrl) {
    const live = await deps.checker.imageLoads(shareImageUrl(key, network.id, deps.origin));
    if (!live.ok) throw new Refused(`The ${network.label} image isn't live on the site yet (${live.message}). Deploy, then schedule.`);
  }

  const text = resolved.assembled.text;
  const scheduledImage = resolved.image ? imageKey(resolved.image) : undefined;
  const id = await scheduler.schedule({ service: network.bufferService, label: network.label, text, at, ...(imageUrl && { imageUrl }) });
  try {
    return await changePost(deps, key, network.id, (current, currentNetwork, currentSubject) => {
      const latest = resolvePost(currentNetwork, current, currentSubject);
      const latestImage = latest.image ? imageKey(latest.image) : undefined;
      if (current.status === 'scheduled' || current.status === 'posted' || latest.assembled.text !== text || latestImage !== scheduledImage) {
        throw new Refused('The post changed while it was being scheduled. Schedule it again.');
      }
      return markScheduled(current, { at: at.toISOString(), id, text });
    });
  } catch (err) {
    await scheduler.cancel(id).catch((cancel: Error) => {
      throw new Error(`${(err as Error).message} It's still in Buffer: delete it there (${cancel.message}).`, { cause: err });
    });
    throw err;
  }
};

/** Removes a post from the scheduler and returns it to ready. */
export const unschedulePost = (deps: UnscheduleDeps) => async (key: string, networkId: string): Promise<ShareState> => {
  const scheduler = needScheduler(deps.scheduler);
  const { network, post } = await load(deps, key, networkId);
  if (post.status !== 'scheduled' || !post.scheduled) throw new Refused(`The ${network.label} post isn't scheduled.`);
  await scheduler.cancel(post.scheduled.id);
  return changePost(deps, key, network.id, clearScheduled);
};
