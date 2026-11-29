// writing/thoughts.md: thoughts to turn into social posts, one bullet each under "## Thoughts",
// newest first, as `- YYYY-MM-DD: <thought>` with an optional series tag (eg `[trellis]`). The
// same format as writing/ideas.md, so the ideas list functions do the work.
import { addIdea, type Idea, ideas, removeIdea } from '../ideas.ts';

export type Thought = Idea;

const HEADING = 'Thoughts';

/** The thoughts in the order the file lists them. */
export const thoughts = (md: string): Thought[] => ideas(md, HEADING);

/** The file with `text` added at the top of the list. */
export const addThought = (md: string, text: string, today: string): string => addIdea(md, text, today, HEADING);

/** The file without the first bullet that is `thought`. Unchanged when it's gone already. */
export const removeThought = (md: string, thought: Thought): string => removeIdea(md, thought, HEADING);
