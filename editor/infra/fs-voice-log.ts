// writing/voice/feedback.jsonl: one piece of feedback per line, only ever appended. Gitignored,
// since it can quote drafts about private projects and this repo is public.
import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import type { VoiceLog } from '../app/ports.ts';
import type { Feedback } from '../domain/voice/feedback.ts';

const Link = z.looseObject({
  surface: z.enum(['share', 'post']),
  post: z.string(),
  thread: z.string(),
  message: z.number(),
  session: z.string().optional(),
});
const Base = { key: z.string(), at: z.string(), link: Link };
const Line = z.discriminatedUnion('type', [
  z.looseObject({
    ...Base,
    type: z.literal('proposal'),
    asked: z.string(),
    network: z.string().optional(),
    before: z.string().optional(),
    proposed: z.string(),
    outcome: z.enum(['open', 'accepted', 'edited', 'rejected', 'replaced']),
    final: z.string().optional(),
  }),
  z.looseObject({ ...Base, type: z.literal('remark'), quote: z.string(), about: z.string() }),
]);

export class FsVoiceLog implements VoiceLog {
  readonly #path: string;
  #queue: Promise<unknown> = Promise.resolve();

  constructor(root: string) {
    this.#path = join(root, 'writing/voice/feedback.jsonl');
  }

  // One at a time, so lines from adds made at once never interleave. A last line cut short (no
  // newline) gets one first, so it doesn't swallow the next line.
  add(entries: Feedback[]): Promise<void> {
    const run = async () => {
      if (!entries.length) return;
      await mkdir(dirname(this.#path), { recursive: true });
      const current = await this.#read();
      const gap = current && !current.endsWith('\n') ? '\n' : '';
      await appendFile(this.#path, gap + entries.map((e) => `${JSON.stringify(e)}\n`).join(''), 'utf8');
    };
    const next = this.#queue.then(run, run);
    this.#queue = next;
    return next;
  }

  // A line that can't be read (eg cut short, or edited by hand) is skipped rather than failing:
  // the rest of the log is still worth learning from.
  async list(): Promise<Feedback[]> {
    return (await this.#read()).split('\n').flatMap((line) => {
      if (!line.trim()) return [];
      try {
        const parsed = Line.safeParse(JSON.parse(line));
        return parsed.success ? [parsed.data as Feedback] : [];
      } catch {
        return [];
      }
    });
  }

  #read() {
    return readFile(this.#path, 'utf8').catch((err: NodeJS.ErrnoException) => {
      if (err.code === 'ENOENT') return '';
      throw err;
    });
  }
}
