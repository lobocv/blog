import { NOTE } from '../../shared/notes.ts';
import { countWords, readingMinutes } from '../../shared/reading.ts';

export type Stats = { words: number; minutes: number };

/** Splits a post into its front matter block (with the --- fences) and body. */
export function splitFrontMatter(text: string): { frontMatter: string; body: string } {
  const m = text.match(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/);
  return m ? { frontMatter: m[0], body: text.slice(m[0].length) } : { frontMatter: '', body: text };
}

const IMPORT = /^import\s.*['"];?\s*$/;

/** True while the post has nothing below its front matter but blank lines and MDX imports, as a new draft does. */
export function hasNoText(text: string): boolean {
  return splitFrontMatter(text)
    .body.split('\n')
    .every((line) => !line.trim() || IMPORT.test(line));
}

/**
 * True while the post is still only an outline: below its front matter there are just headings,
 * comments (`<!-- -->` or MDX's `{/* *\/}`), `@@` notes, MDX imports and blank lines. Claude may
 * replace an outline with a first draft, since none of it is prose Calvin has written.
 */
export function isOutlineOnly(text: string): boolean {
  const body = splitFrontMatter(text)
    .body.replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(NOTE, '');
  return body.split('\n').every((line) => !line.trim() || IMPORT.test(line) || /^#{1,6}\s/.test(line));
}

/**
 * The post with `draft` as its whole body, for a post that has no text yet or only an outline.
 * The front matter and any MDX imports stay; the outline the draft was written from goes.
 */
export function withFirstDraft(text: string, draft: string): string {
  const { frontMatter, body } = splitFrontMatter(text);
  const imports = body.split('\n').filter((line) => IMPORT.test(line));
  const head = [frontMatter.trimEnd(), ...imports].join('\n');
  return `${head}\n\n${draft.trim()}\n`;
}

/** Words and reading time, counted the same way as the site's post pages. */
export function stats(text: string): Stats {
  const { body } = splitFrontMatter(text);
  return { words: countWords(body), minutes: readingMinutes(body) };
}

/** A heading in the post: its level (1 for `#`), its text, and the line it's on (front matter included). */
export type Section = { level: number; title: string; line: number };

/** The post's Markdown headings in order, skipping front matter and code blocks. */
export function sections(text: string): Section[] {
  const { frontMatter, body } = splitFrontMatter(text);
  const first = frontMatter ? frontMatter.split('\n').length - (frontMatter.endsWith('\n') ? 1 : 0) : 0;
  const out: Section[] = [];
  let fence: string | undefined;
  body.split(/\r?\n/).forEach((line, i) => {
    const f = line.match(/^\s*(`{3,}|~{3,})/);
    if (f) {
      if (!fence) fence = f[1];
      else if (f[1][0] === fence[0] && f[1].length >= fence.length) fence = undefined;
      return;
    }
    const h = !fence && line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (h) out.push({ level: h[1].length, title: h[2], line: first + i + 1 });
  });
  return out;
}
