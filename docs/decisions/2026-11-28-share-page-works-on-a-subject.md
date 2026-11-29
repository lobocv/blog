---
date: 2026-11-28
kind: architecture
---
# The share page works on a subject, wired once per kind

Decision record: explains why, as of its date. Code is authoritative for present behavior.

## Context

The share page was built around a published blog post: every use case started by
loading the post by its slug, and the page assumed a URL, a preview card and the
post's figures. Standalone posts (social posts made from one of Calvin's thoughts,
`docs/editor/social-posts-design.md`) need the same page: tabs per network, checks,
versions, phone previews, copying, marking posted, and Claude drafting with
`write_social_post`. They have no blog post behind them, no URL and no figures.

We had to choose how one page serves both.

## Decision

- The share use cases work on a share subject (`domain/social/subject.ts`): a key,
  a title, categories, an optional URL and preview card, the figures an image can
  show, and the source Claude writes from (the post and its brief, or the thought).
  A `ShareSubjects` port looks one up by key
- `main.ts` wires the share use cases twice. Blog posts get their subjects from the
  posts, files in `writing/share/`, threads in `writing/threads/share/`, routes under
  `/api/share/` and the share system prompt. Standalone posts get theirs from
  `writing/social/`, threads in `writing/threads/social/`, routes under
  `/api/standalone/` and their own system prompt. Each has its own Claude endpoint
- Without a URL, a post has no link and can only be text (`mediaFor` in
  `domain/social/resolve.ts`). Pre-flight has nothing to check, choosing a link is
  refused, and the page hides the pre-flight, link and media sections because the
  data says there's nothing to show, not because it knows the kind
- ShareView gets its calls from `shareApi(kind)`, so the same view serves both

## Why

The strongest argument is that the code never asks which kind of post it has.
Every difference is either data on the subject (no URL, no figures) or a choice
made once in `main.ts` (which folder, which prompt). That's the same rule the share
page already follows for networks: shared code doesn't branch on a network.

Beyond that:

- Keys never collide or need a format. A blog slug and a standalone id live in
  different folders and on different routes, so neither has to be told apart by a
  prefix or a pattern
- Each kind keeps its own Claude sessions, so a thought's conversation never
  resumes a blog post's
- Adding a third kind later (eg a suggestion from a commit scan, if it ever needs
  its own page) is another wiring, not another branch in every use case

## Rejected options

- One set of routes and files, telling the kinds apart by key (eg ids that start
  with a date, or a `social:` prefix). Every use case and adapter would have to
  parse the key, and a blog slug could one day look like a standalone id
- A separate page and use cases for standalone posts. Most of the share page would
  be copied, and the two would drift
