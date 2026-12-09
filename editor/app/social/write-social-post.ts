// Claude's write_social_post tool: it saves a version straight away (social posts are Claude's to
// write), and puts it on screen unless Calvin has typed since Claude's turn started.
import { claudeWrote, type ImageChoice, type ShareState } from '../../domain/social/social-post.ts';
import { Refused } from '../errors.ts';
import type { Clock, ThreadStore } from '../ports.ts';
import { clean } from './save-social-post.ts';
import { editPost, type Deps } from './share-post.ts';
import { type FeedbackDeps, logSocialProposal, type SurfaceDeps } from '../voice.ts';

export type Written = { network: string; text: string; hashtags: string[]; figure?: string; alt?: string; claims?: string[] };

type WriteDeps = Deps & FeedbackDeps & SurfaceDeps & { clock: Clock; threads: ThreadStore; /** Each network's text when Claude's turn started. */ turnStart: (slug: string) => Record<string, string> | undefined };

export const writeSocialPost = (deps: WriteDeps) => async (slug: string, w: Written): Promise<{ state: ShareState; replaced: boolean }> => {
  if (!w.text.trim()) throw new Refused('The text is empty.');
  // A turn about one network's draft may only fill that network's empty draft; changes to text go through suggest_edit.
  const turn = deps.turnOf(slug);
  const scoped = turn && (await deps.threads.load(slug)).find((t) => t.id === turn.thread)?.network;
  if (scoped && (w.network !== scoped || deps.turnStart(slug)?.[w.network]?.trim())) throw new Refused('Use suggest_edit once the draft has text.');
  const { figures } = await deps.subjects.get(slug);
  const figure = w.figure === undefined ? undefined : figures.find((f) => f.key === w.figure)?.figure;
  if (w.figure !== undefined && !figure) {
    throw new Refused(figures.length ? `No figure "${w.figure}". The keys are: ${figures.map((f) => f.key).join(', ')}.` : 'This post is text only: leave out figure.');
  }
  let replaced = false;
  let before = '';
  const at = deps.clock.now().toISOString();
  const state = await editPost(deps, slug, w.network, (post, network) => {
    const start = deps.turnStart(slug)?.[network.id];
    before = start ?? post.text;
    // Without a turn to compare against (eg a call after it ended), only fill an empty box.
    replaced = start === undefined ? !post.text.trim() : post.text === start;
    let media: ImageChoice | undefined;
    if ((figure || w.alt !== undefined) && network.media.includes('image')) {
      const current = post.media?.kind === 'image' ? post.media : { kind: 'image' as const };
      media = { ...current, ...(figure && { figure }), ...(w.alt !== undefined && { alt: w.alt }) };
    }
    const flags = (w.claims ?? []).map((c) => c.trim()).filter(Boolean);
    return claudeWrote(post, { text: w.text.trim(), hashtags: clean(w.hashtags), media, flags }, at, replaced);
  });
  await logSocialProposal(deps, slug, { network: w.network, before, proposed: w.text, versionAt: at });
  return { state, replaced };
};
