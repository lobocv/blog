---
date: 2026-11-28
kind: architecture
---
# Let Claude write a post's first text, then only suggest edits

Decision record: explains why, as of its date. Code is authoritative for present behavior.

## Context

In the writing editor, Claude could only change a post through `suggest_edit`.
That works for edits to Calvin's text, but not for the first text of a new post
(eg the outline from `/outline`). A new post has nothing below its front matter,
so the only words a suggestion could replace were front matter lines. The source
view hides those lines and drops any edit that touches them, so accepting the
outline marked the suggestion accepted while nothing reached the post.

## Decision

- A `write_first_draft` tool writes straight into the post, below the front
  matter, but only while the post has no text there (blank lines and MDX
  imports don't count). The open editor loads it like an outside edit
- Once the post has any text, the tool is refused and `suggest_edit` is the only
  way Claude changes the post
- `suggest_edit` refuses a suggestion that reaches into the front matter, and
  accepting one fails with a message if the editor drops it

## Why

The first text of a post is structure Calvin has already approved in the
thread (eg the outline), so making him accept it again as a suggestion adds a
step without adding a review. Once he has written anything, the edit levels in
`docs/writing.md` apply, and suggestions keep his text his.

"No text below the front matter" is a rule the server can check on every call,
so Claude can't use the tool to overwrite his work, even by mistake.

## Rejected options

- Let Claude write whenever Calvin asks. Harder to enforce, and it puts the
  edit levels back on Claude's judgement
- Anchor first-draft suggestions on the front matter and let the editor apply
  them. It would need an exception in the filter that protects the front matter
  from typing, for a case that is really a write, not an edit
