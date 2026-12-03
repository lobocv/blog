---
name: outline
description: Propose the section order for the active post as terse bullet fragments, then write it into the post as headings and fragments for Calvin to write over. Use when Calvin says /outline or asks how to structure or order a post.
---

# Outline the active post

Find the active post and read its brief (see "Where things live" in `docs/writing.md`).
If there is no brief, suggest `/scope` first.

- Propose 3 to 6 sections. For each: a heading option and 1 to 3 bullet
  fragments of what it covers (eg "grep finds files, not relationships")
- Fragments, never sentences Calvin could paste into the post
- Explain in one line each why this order works (eg "problem first so the
  reader feels the pain before the fix")
- Check every section against the thesis. If one doesn't serve it, leave it out
  and say so
- Offer at most one alternative order, and only if it is genuinely different
- Estimate words per section so the total fits the budget in the brief

Wait for Calvin to approve or rearrange. Then write the approved outline into
the post below the front matter (with `write_first_draft` in the editor):
`###` headings with the fragments as a comment under each, so they don't render
if forgotten. In an `index.mdx` post the comment is `{/* ... */}`, since MDX
has no HTML comments; in an older `index.md` post it is `<!-- ... -->`:

```mdx
### Why grep isn't enough

{/* grep finds files, not relationships; agent re-reads the same 20 files */}
```

A post that is only headings, comments and `@@` notes still counts as having no
prose, so a first draft written from the outline replaces it in one go.

Then ask whether Calvin wants to write the draft himself or have you draft it in the editor from the outline and his notes (see "Agents draft, Calvin publishes" in `docs/writing.md`).
