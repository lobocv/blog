---
date: 2026-11-28
kind: architecture
---
# Keep thoughts in their own list, separate from post ideas

Decision record: explains why, as of its date. Code is authoritative for present behavior.

## Context

Calvin wants to jot down thoughts as they come and later turn them into social
posts (`docs/editor/social-posts-design.md`). The editor already has a list for
blog post ideas, `writing/ideas.md`, with its own page where ↵ on an idea starts
a draft and runs `/scope`. We had to choose between one list for both, with each
entry marked as a blog post or a social post, and a second list for thoughts.

## Decision

- Thoughts live in `writing/thoughts.md`, one dated bullet each under
  `## Thoughts`, in the same format as the ideas (optional series tag included)
- The editor has a thoughts page (`/?social`, T from the posts and ideas pages)
  that opens with the focus in a box for a new thought. Each thought can be
  removed, or moved to the ideas when it grows past a social post (M, or its
  To ideas button), keeping its date and series tag
- `writing/thoughts.md` is committed, like `writing/ideas.md`
- The code is shared, not copied: the ideas list functions take a heading, and
  one file adapter serves both files

## Why

The strongest argument is that the two lists lead to different places. ↵ on an
idea makes a blog draft and starts an interview; ↵ on a thought will make a
social post and open the share page. One list would need a type on every entry
and a branch in every action that reads it.

Beyond that:

- They live for different lengths of time. A thought is posted or dropped within
  days, while ideas sit for weeks. Mixing them would bury the ideas under
  short-lived thoughts and the other way round
- The page is built for speed. A thought has to go down before it's gone, so the
  box has the focus when the page opens. The ideas page is for picking what to
  write next, so it opens on the list
- Moving a thought to the ideas is one key, so keeping the lists apart costs
  nothing when a thought turns out to be bigger

Committing the file was Calvin's call. The design had left it open, since this
repo is public and a thought is an opinion he hasn't posted yet. He's fine with
them being public, and committing keeps them backed up and on every machine.

## Rejected options

- One list in `writing/ideas.md`, with a tag per entry (eg `[social]`). Fewer
  files, but every action would branch on the tag, and the ideas page would fill
  with entries it can't act on
- Gitignoring `writing/thoughts.md` like the rest of `writing/social/`. Safer for
  private Trellis details, but Calvin doesn't need that protection for thoughts,
  and an ignored file lives on one machine with no backup
