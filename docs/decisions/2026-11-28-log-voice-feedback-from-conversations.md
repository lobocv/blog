---
date: 2026-11-28
kind: architecture
---
# Voice feedback comes from editor conversations, and rules still need Calvin's approval

Decision record: explains why, as of its date. Code is authoritative for present behavior.

## Context

Claude writes social posts for Calvin and suggests line edits on his blog posts,
both in conversations in the editor. Those conversations are full of signal
about his voice: what he asks for, which proposals he takes, how he changes
them, and what he says outright (eg "don't call me an engineer"). Until now
that was only captured when the share page asked "is this a voice rule?" after
a rewrite and he said yes, so most of it was lost the moment he moved on.

We want Claude to get better at his voice with use, without `docs/voice.md`
filling up with rules drawn from single edits.

## Decision

- The editor logs two kinds of feedback to `writing/voice/feedback.jsonl`:
  - Proposals: each social post version and each suggested edit Claude makes in
    a turn, with Calvin's message it answered and how it turned out (accepted,
    edited with his text, rejected, or replaced by a newer version). Copying a
    social post settles it; so does settling a suggestion. Mechanical fixes
    aren't logged.
  - Remarks: Claude calls `note_voice_feedback` when Calvin says something about
    how he wants to sound. The tool refuses anything that isn't his exact words
    in the thread.
- Every entry links to the surface, post, thread, message and Claude session. The
  editor names new sessions itself (`claude --session-id`) so the link is known
  during the turn.
- Lines are only appended; an outcome is a new line with the same key.
- Both conversations put the latest remarks and settled proposals in their
  prompts (a session's first turn gets them all up to a limit, later turns only
  new ones). The share page adds the last few posts Calvin made on each network.
- `docs/voice.md` still changes only when Calvin approves a rule. A voice review
  that proposes rules from the log comes later
  (`docs/editor/social-posts-design.md`).
- Only editor conversations count. The terminal isn't part of it.
- `writing/voice/` is gitignored.

## Why

The strongest argument is that conversations carry the why, not just the what.
A diff shows Calvin changed a sentence; the thread shows he asked for a shorter
hook first, or said the tone was too salesy. Logging proposals against the
message they answered keeps both together, and the link back means a review can
read the whole exchange instead of guessing from a fragment.

Beyond that:

- Feedback works before anyone writes a rule. Showing Claude "Calvin asked for
  X, you wrote Y, he changed it to Z" improves the next draft straight away.
- Hand edits still count, as the outcome of the proposal they change. That keeps
  every entry tied to a conversation instead of logging edits with no context.
- Remarks in his exact words can't drift into Claude's paraphrase of what he
  meant.
- Keeping rules behind his approval stops one odd edit (eg cutting a line for
  length) from becoming a rule that shapes every post after it.
- The log is gitignored because this repo is public and feedback can quote
  drafts about Trellis, which is private.

## Rejected options

- Logging every change Calvin makes to Claude's text, on its own. It loses the
  conversation that explains the change, and misses feedback he gives in words.
- Claude updating `docs/voice.md` on its own. Faster, but the rules would drift
  with single edits, and Calvin would only see changes after the fact.
- Logging every message Calvin sends as a remark. Most are about one text (eg
  "shorter"), which the proposal it leads to already covers.
- Including Claude Code sessions in the terminal. Writing happens in the editor,
  and there's no reliable way to see what Calvin did with the terminal's edits.
