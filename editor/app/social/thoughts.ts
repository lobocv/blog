// The social page's thoughts: writing/thoughts.md, jotted down to turn into social posts later.
import { addIdea as addToIdeas, textOf } from '../../domain/ideas.ts';
import { dayOf } from '../../domain/post.ts';
import { addThought as add, removeThought as remove, type Thought, thoughts } from '../../domain/social/thoughts.ts';
import { Refused } from '../errors.ts';
import type { Clock, IdeasFile, ThoughtsFile } from '../ports.ts';

export const listThoughts = (file: ThoughtsFile) => async (): Promise<Thought[]> => thoughts(await file.read());

/** Adds a thought at the top of the list, dated today. */
export const addThought = (file: ThoughtsFile, clock: Clock) => async (text: string): Promise<Thought[]> => {
  if (!text.trim()) throw new Refused('A thought needs some words.');
  const next = add(await file.read(), text, dayOf(clock.now()));
  await file.write(next);
  return thoughts(next);
};

export const removeThought = (file: ThoughtsFile) => async (thought: Thought): Promise<Thought[]> => {
  const before = await file.read();
  const next = remove(before, thought);
  if (next !== before) await file.write(next);
  return thoughts(next);
};

/**
 * Moves a thought that has grown past a social post to writing/ideas.md, as a blog post idea. It
 * keeps its date and series tag. Answers with the thoughts left.
 */
export const moveThoughtToIdeas =
  ({ thoughts: file, ideas, clock }: { thoughts: ThoughtsFile; ideas: IdeasFile; clock: Clock }) =>
  async (thought: Thought): Promise<Thought[]> => {
    const before = await file.read();
    const next = remove(before, thought);
    if (next === before) throw new Refused('That thought is no longer in writing/thoughts.md.');
    // Ideas first: if the second write fails, the thought is in both lists rather than neither.
    await ideas.write(addToIdeas(await ideas.read(), textOf(thought), thought.date ?? dayOf(clock.now())));
    await file.write(next);
    return thoughts(next);
  };
