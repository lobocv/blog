# Writing editor: social posts between blog posts

A section of the editor for social posts that don't share a blog post: random
thoughts on software and the industry, and progress updates or lessons from
Trellis and this site. Claude suggests updates from the projects' commits and
turns Calvin's thoughts into a post for each network. Calvin signs off on every
post, and his conversations with Claude in the editor teach it his voice, here
and on every other surface that writes public text. Everything follows `architecture.md`, and
it reuses the share page (`sharing-design.md`) wherever it can.

## Intent

Blog posts come out every few weeks. In between, a lot happens that's worth a
short post: a thing that broke in Trellis, a design choice in the editor, an
opinion formed in a code review. Most of it never gets written down, because
turning a half-formed thought into three posts (one per network, each with its
own length and tone) is more work than the thought seems worth.

The parts that are routine (watching commits, fitting text to each network,
checking length) can be automated. The part that can't be is the voice. A post
that doesn't sound like Calvin is worse than no post, so the voice gets the
most attention here: Claude learns from what he asks for, what he accepts and
changes, and what he says about how he wants to sound, and he stays the one who
decides what the rules are.

## Goals

- A place in the editor to jot a thought in one line
- Claude turns a thought into a draft for each enabled network, tailored to how
  that network reads (eg a short, punchy X post and a LinkedIn post with a hook
  before the fold)
- Claude reads new commits in Trellis and this repo and suggests what's worth
  posting about, with the commits each suggestion rests on
- Every proposal Claude makes in an editor conversation is logged with how it
  turned out, and so is everything Calvin says about how he wants to sound, each
  linked back to the thread, message and Claude session it came from
- That feedback and what Calvin actually posted go into every prompt that writes
  public text, so Claude improves straight away
- Claude proposes voice rules from patterns in the feedback, and
  `docs/voice.md` changes only when Calvin approves

## Non-goals

- Posting through APIs. Copy and paste, like the share page, until the share
  page's publishers exist (`sharing-design.md`, "Posting through APIs")
- Scheduling posts, or suggesting when to post
- X threads. One post per network
- Images and animations on standalone posts (text only, with an optional link).
  Not a priority (2026-11-28)
- The terminal. Writing happens in the editor, so no slash commands or Claude
  Code sessions outside it are part of this

## Anti-goals

- Posting anything without Calvin pressing the button
- Claude changing `docs/voice.md` without Calvin agreeing to the change
- Posts that pitch Trellis, offer access, or imply it's coming (the Trellis
  series guardrails in `docs/writing.md` apply to every post here)
- Leaking private Trellis details into this public repo (see "Files")
- Filler posts to keep up a cadence. If the commits have nothing worth saying,
  the scan suggests nothing

## The flow

1. Calvin opens the social page (`/?social`, a key on the posts page). It lists
   his thoughts, Claude's suggestions from commits, and the standalone posts
   (draft, ready, posted)
2. A thought goes in a box at the top, which writes it to `writing/thoughts.md`
3. Calvin presses a key to scan commits. Claude reads the commits since the
   last scan and adds zero to three suggestions, each with the angle, why a
   reader might care, the commits it came from and, where it helps, one question
   for Calvin (eg "what made you switch from polling to the file watcher?")
4. ↵ on a thought or a suggestion makes a standalone post and opens it on the
   share page, with Claude's first draft for each network. A one-line answer to
   the suggestion's question goes into the draft, which is how a commit summary
   becomes something with Calvin's opinion in it
5. Calvin edits each network's text, copies it, posts it and pastes the posted
   URL back, exactly like sharing a blog post
6. Dismissing a suggestion takes an optional reason (eg "too small", "too
   internal"). Reasons go to the scan's prompt next time, so its taste improves
   along with its voice
7. Every version Claude writes is logged as a proposal, and copying it settles
   it: taken as written, or edited. When enough feedback has built up, the posts
   page says so, and the voice review turns it into proposed rules

## Thoughts and suggestions are the substance; Claude shapes them

Social posts are Claude's to write (decided 2026-11-27, in the `/share` skill),
but a standalone post has no blog post behind it to keep claims honest. So the
source is the thought, the suggestion's commits and Calvin's answers, and
nothing else:

- Claude doesn't add arguments, experiences or numbers that aren't in the source.
  Anything it wants to say that isn't there goes in `claims_to_check`, as on the
  share page
- Each network's draft says the same thing. Tailoring changes length, order and
  tone, not the point
- A suggestion with nothing to say beyond "we shipped X" gets a question for
  Calvin instead of a draft. A changelog isn't a post

## Watching commits

- The repos to watch are in `writing/social/sources.json`: name, path, branch,
  and whether the repo is public. Trellis (`~/lobocv/trellis`) and this repo to
  start
- The scan reads first-parent history on each branch since the last scanned
  commit (`writing/social/scan.json`), so a merged PR counts as one change with
  its title and description, not twenty commits. Busy stretches are capped (eg
  the last 50 changes) and say so in the prompt
- Claude gets the commit subjects, bodies and file stats, and may read the repo
  to understand a change. It calls `propose_social_suggestion` once per
  suggestion, on its own MCP endpoint
- For a private repo, the prompt carries the Trellis guardrails: the idea, not
  the product; no internal package names without asking; no code pasted from
  the repo
- The scan is one use case (`app/scan-commits.ts`) that doesn't know what
  started it. It runs on a key press for now. `sources.json` has
  `"scan": "manual" | "on-open"`, and `on-open` makes the social page start a
  scan when it opens, if the last one is older than an hour. Switching is a
  one-line config change, not new code

## Learning Calvin's voice

This applies to every editor conversation where Claude writes or edits public
text: the share page, standalone posts, and suggestions on blog posts. The one
rule in `docs/writing.md` doesn't change; Claude still never writes post prose.

### What's logged

Everything goes in `writing/voice/feedback.jsonl`, one entry per line. Two kinds:

- A proposal: Calvin's message, what Claude wrote in answer, and how it turned
  out
  - On the share page, each version Claude saves with `write_social_post`. Its
    outcome comes when Calvin copies the network's text: `accepted` if he copied
    it as written, `edited` (with his text) if he changed it first. Copying again
    after more edits updates the outcome. A newer version before any copy marks
    the older one `replaced`, since his next message says what was wrong with it
  - On a blog post, each suggested edit. Accepting settles it as `accepted`,
    tweaking as `edited` (with his text), and rejecting as `rejected`. Mechanical
    fixes (typos, spacing) say nothing about voice and aren't logged
- A remark: something Calvin said about how he wants to sound that should apply
  beyond the text in hand (eg "don't call me an engineer"). Claude notes it with
  a `note_voice_feedback` tool, on both conversations' tool endpoints, and says
  in a few words that it did. The tool only takes Calvin's exact words from the
  thread, so the log never holds a paraphrase. Requests about one text (eg
  "shorter") are already covered by the proposal they lead to

Every entry links back to where it came from: the surface, the post, the thread,
the index of Calvin's message, and the Claude session. The editor names a new
session up front (`claude --session-id`), so the link is known while the turn is
still running. The thread (in `writing/threads/`) shows the conversation as Calvin
saw it; the session's transcript (in `~/.claude/projects/`) also has Claude's
tool calls.

Entries are only ever appended. An outcome is a new line with the same key, and
the latest line for a key wins.

### What goes into each prompt

`domain/voice/context.ts` builds the voice part of every prompt that writes or
edits public text:

- `docs/voice.md`, the rules Calvin has agreed to
- His remarks, newest first, up to a limit (eg 20), to follow like the rules
- How Claude's recent proposals turned out, newest first, up to a limit (eg 12):
  what he asked, what Claude wrote, and what he took or changed. Open and
  replaced proposals are left out. These work before any rule is written, which
  is why Claude improves straight away
- On the share page, a few examples of what Calvin actually posted on each
  network, read from the `posted` records in `writing/share/` (and later
  `writing/social/`). What he signed his name to is the best example of his voice
  there is

A session's first turn gets all of this. Later turns get only feedback written
since the last one, so a long session keeps learning without repeating itself.

### Turning feedback into rules

- When ten or more pieces of feedback haven't been reviewed, the posts page shows
  how many, and a key opens the voice review (`/?voice`)
- Claude reads them (following each link back to its thread when it needs the
  context) and proposes changes to `docs/voice.md` in the file's own style (eg a
  new bullet under "Where drafts drift", or a phrase for
  `shared/banned-words.json`), each one listing the feedback it came from
- Calvin accepts, tweaks or rejects each proposal. Accepting writes it to the
  file. Feedback that doesn't fit any rule can be marked as a one-off
- Reviewed feedback stops going into prompts, since the rule now covers it. It
  stays in the log
- This replaces the share page's "ask once whether that's a voice rule" after
  each rewrite. One review every so often is less interruption than a question
  per edit, and patterns across several pieces of feedback make better rules
  than one edit does
- `docs/voice.md` grows a "Networks" section for what differs between them (eg
  LinkedIn's hook before the fold, X's tighter wording), since the rules so far
  are about posts

## Architecture

New code follows the existing layers and the share page's rule that shared code
never branches on a network.

The share page today is built around a published blog post. It becomes built
around a share subject, which a blog post and a standalone post both provide:
a key, a title, the source Claude writes from, an optional link, and the figures
an image can show (none for standalone posts, for now). The networks, checks,
versions, phone previews and `write_social_post` stay as they are.

```
editor/
  domain/
    social/
      subject.ts         what the share page shares: a blog post or a standalone post
      standalone.ts      a standalone post: id, its source (thought or suggestion), answers
      suggestion.ts      what a commit scan found: angle, why, commits, question, status
      thoughts.ts        the bullets in writing/thoughts.md (like ideas.ts)
      scan-prompt.ts     what Claude is told when scanning commits
    voice/
      feedback.ts        proposals and their outcomes, remarks, and the link back to each
      context.ts         the voice part of a prompt: remarks, proposals, posted examples
      rule.ts            proposed rule changes and the feedback they came from
  app/
    thoughts.ts, open-standalone.ts, scan-commits.ts, dismiss-suggestion.ts
    voice.ts           logs feedback and builds the voice part of each prompt
    propose-voice-rules.ts, settle-voice-rule.ts
  infra/
    git-log.ts           reads first-parent history from a repo
    fs-thoughts-file.ts, fs-social-store.ts, fs-voice-log.ts
    mcp-tools.ts         note_voice_feedback on both endpoints, and propose_social_suggestion
                         on the scan endpoint
  ui/views/
    SocialView.tsx       /?social: thoughts, suggestions, standalone posts
    VoiceView.tsx        /?voice: feedback and proposed rules
```

New ports in `app/ports.ts`, each with a fake and a contract suite:

- `GitLog`: changes on a branch since a commit
- `ThoughtsFile`: `writing/thoughts.md`, like `IdeasFile`
- `SocialStore`: suggestions, scan state and standalone posts. Standalone posts
  reuse `ShareState`, so `ShareStore`'s file adapter serves them from another
  folder
- `VoiceLog`: append feedback and list it. Marking it reviewed is one more line
  per entry

`domain/suggestion.ts` already names suggested edits on posts, so commit
suggestions keep their own name in `domain/social/` and the UI can call them
whatever reads best.

## Files

Blog posts' share folders (`writing/share/`), `writing/thoughts.md` and the
standalone posts (`writing/social/<id>/`) are committed. The rest of this
feature's files are not: this repo is public and Trellis is private, so commit
summaries and the voice feedback stay on Calvin's machine, like the threads.

```
writing/thoughts.md               committed, like writing/ideas.md
writing/social/
  sources.json                    repos to watch, and the scan mode (committed)
  scan.json                       the last scanned commit per repo (gitignored)
  suggestions.json                open and dismissed suggestions, with reasons (gitignored)
  <id>/                           one standalone post: post.json (its thought), share.json,
                                  <network>.txt (committed)
writing/voice/                    gitignored
  feedback.jsonl                  proposals, outcomes and remarks, one per line, appended
docs/voice.md                     committed: the rules Calvin agreed to
```

A standalone post's id is its date and a short slug (eg
`2026-11-28-file-watcher-merge`), so the folders sort by date.

## UI

- Social page: a box for a new thought at the top, then thoughts, suggestions
  and standalone posts as lists, keyboard first like the ideas page. ↵ opens or
  makes a post, a key scans, a key dismisses
- A suggestion shows its angle, why it matters, its question with a one-line
  answer box, and its commits (short hash and subject, linked for public repos)
- A standalone post opens on the share page, with the thought or suggestion
  where a blog post shows its title and preview card
- Voice review: proposed rules one at a time, each with its feedback shown (what
  he asked, before and after, or his remark) and a link to the thread, and accept,
  tweak and reject. Follows "review one item at a
  time" from the critique protocol
- Nothing on screen that doesn't help the writing. The feedback count on the
  posts page shows only when there's a review to do

## Milestones

Each ends with something Calvin can use and a passing `make verify`.

0. X and Bluesky modules and previews (`sharing-design.md`, milestone 5). Needed
   first, since every standalone post goes to all three
1. The voice log: proposals and their outcomes on the share page and on blog
   posts, remarks through `note_voice_feedback`, links back to threads and
   sessions, and the voice part of both conversations' prompts. This improves
   the share page and the writing threads on their own, before anything else
   here exists
2. Thoughts: `writing/thoughts.md` and the social page, with a box to jot one
   down and a key (M) that moves one to `writing/ideas.md`
3. Standalone posts: the share page on a share subject, text only. ↵ on a
   thought makes a post and opens it there
4. Commit scanning: sources, `GitLog`, suggestions with questions, dismiss
   reasons, scan on a key, and `on-open` behind the config switch
5. Voice review: the review page, proposed rules, accepting into `docs/voice.md`
6. Later: scanning on open by default, images (and maybe animations) on
   standalone posts, and the publishers from `sharing-design.md`

The voice log comes before the new page on purpose. It's the part Calvin cares
most about, it works on a surface that already exists, and every post shared
from then on adds to it.

## Decided

- Feedback is logged automatically; `docs/voice.md` changes only when Calvin
  approves a proposed rule (2026-11-28)
- Commit scans run when Calvin asks, built so that scanning when the page opens
  is a config switch (2026-11-28)
- Copy and paste, no posting through APIs in this work (2026-11-28)
- `writing/voice/` and the commit scan's files are gitignored, since this repo
  is public and Trellis is private (2026-11-28)
- Standalone posts (`writing/social/<id>/`) are committed, like the blog posts'
  share folders. Calvin is fine with unposted drafts being public (2026-11-28)
- The voice log is built first, on its own (2026-11-28)
- The share page keeps asking once whether a rewrite is a voice rule until the
  voice review replaces it, so there is still a way to turn feedback into rules
  in the meantime (2026-11-28)
- The log follows editor conversations only: proposals with their outcomes
  (including Calvin's edits, as the outcome) and remarks, each linked to its
  thread and session. Hand edits that don't settle a proposal aren't logged on
  their own, and the terminal isn't part of it (2026-11-28)
- Copying the same post again updates its outcome, so a post Calvin copies twice
  teaches from his final text (2026-11-28)
- `writing/thoughts.md` is committed like `writing/ideas.md`. Unposted thoughts
  being public is fine (2026-11-28)
- Images and animations wait until after standalone posts work; text first
  (2026-11-28)
- A thought that grows past a social post moves to `writing/ideas.md` with a key
  (2026-11-28)
- ↵ on a thought makes a standalone post and takes the thought off the list; the
  post keeps the thought as its source. Claude is asked to draft straight away
  (2026-11-28)
- Standalone posts have no link for now: text only, so no pre-flight, link, image
  or link card. An optional link can come later (2026-11-28)
- The share page is wired twice (blog posts and standalone posts) rather than
  telling the two apart by key (2026-11-28)
- No slash commands for any of this. The editor still runs the writing skills
  (eg `/critique` in a thread), but nothing here adds or changes one (2026-11-28)

## Open questions

- The log, the threads and the session transcripts all live on one machine, and
  Claude Code deletes transcripts after 30 days by default (`cleanupPeriodDays`).
  Should `writing/voice/` and the threads be backed up to a private repo (eg next
  to the work journal), and the transcript cleanup be raised?

## Docs to update when this lands

- `architecture.md`: the new folders, ports and views, and the share subject
- `sharing-design.md`: the share page shares a subject, and the voice review
  replaces the ask-once
- `docs/writing.md`: the workflow gains thoughts and standalone posts, and the
  voice feedback file
- `docs/voice.md`: the "Networks" section
- `.gitignore`: `writing/social/` and `writing/voice/`
- A decision record for logging feedback automatically and approving rules
