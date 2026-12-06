// The ideas page: the same writing/ideas.md that /idea adds to.
import { addIdea as add, type Idea, ideas, removeIdea as remove } from '../domain/ideas.ts';
import { dayOf } from '../domain/post.ts';
import { Refused } from './errors.ts';
import type { Clock, IdeasFile } from './ports.ts';

export const listIdeas = (file: IdeasFile) => async (): Promise<Idea[]> => ideas(await file.read());

/** Adds an idea at the top of the list, dated today, as /idea does. */
export const addIdea = (file: IdeasFile, clock: Clock) => async (text: string): Promise<Idea[]> => {
  if (!text.trim()) throw new Refused('An idea needs some words.');
  return ideas(await file.update((current) => add(current, text, dayOf(clock.now()))));
};

export const removeIdea = (file: IdeasFile) => async (idea: Idea): Promise<Idea[]> => {
  return ideas(await file.update((current) => remove(current, idea)));
};
