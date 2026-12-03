# Writing guide

How to work on posts and project pages. Read this before any writing task; the
writing skills (`/scope`, `/outline`, `/notes`, `/critique`, `/diagram`,
`/sources`, `/rescope`, `/ship`) all follow it.

The ideas and direction are Calvin's. You draft what he asks for in his
voice, and you edit, research and illustrate. Every rule below exists to keep
the writing sounding like him and the articles short, focused and human, and
nothing goes live until he publishes it.

## Where things live

- `src/content/articles/<slug>/index.mdx` is a post. New posts start as MDX so
  figures (Astro components) can go in without renaming the file; older posts
  may be `index.md`. MDX has no HTML comments: write comments as `{/* ... */}`,
  and escape a literal `{` or `<` in prose. Images sit next to the post, linked
  with Markdown image syntax (eg `![alt](photo.png)`)
- `writing/` is scaffolding that never ships:
  - `writing/ideas.md` holds post ideas and parked tangents
  - `writing/thoughts.md` holds thoughts to turn into social posts, jotted on the
    editor's thoughts page. ↵ on one makes a standalone post in `writing/social/`,
    which Claude drafts on the share page
  - `writing/articles/<slug>/brief.md` holds each article's thesis, reader, takeaway and scope
  - `writing/articles/<slug>/local/` holds its editor and share page threads and Claude sessions; git ignores this folder
  - `writing/feedback.md` holds recurring patterns in Calvin's drafts
  - `writing/voice/feedback.jsonl` holds what the editor's conversations teach
    Claude about Calvin's voice: its proposals and how they turned out, and his
    remarks, each linked to its thread and session. Gitignored, since it can quote
    drafts about private projects
- `scripts/lint_post.py` runs the mechanical checks (length, em-dashes, banned
  words, alt text, links, leftover notes)

### The active post

Unless Calvin names a post, work on the active post: the one under
`src/content/articles/` with `draft: true`. Find it with
`python3 scripts/lint_post.py --active`.

- If there is exactly one, use it without asking
- If there are several, ask once which one and use it for the rest of the session
- If there are none, suggest `/scope` to start one

Drafts are never published (the deploy doesn't build drafts), so posts are
written on `master`. No drafting folder or per-post branches.

## Agents draft, Calvin publishes

The ideas, arguments and direction are Calvin's. When he asks (eg "draft this
section from my notes", "write the intro"), write the prose for him. Nothing you
write goes live until he has read it and published it himself.

When the material is thin, ask a question instead of filling the gap. "What did
you actually see when that broke?" is more useful than a polished paragraph
about something that didn't happen.

### Drafting for Calvin

- Draft from his material: his notes and raw thoughts, the brief, the outline
  and what he says in the thread. Leave a `@@` note where you need something
  only he knows (eg `@@ what broke here? @@`)
- Write in his voice (`docs/voice.md`), follow "Sounding human, not AI" and
  keep to the length budget in the brief
- Drafting happens in the editor. Drafted prose reaches the article only
  through its tools: `write_first_draft` while the article has no prose (it is
  empty, or only an outline of headings, comments and `@@` notes), then
  `suggest_edit`, which he accepts, tweaks or rejects. A first draft always goes
  in with `write_first_draft` and replaces the outline, never as suggestions:
  long text is hard to read in a suggestion, and accepting it reads as Calvin
  agreeing with the wording. Outside the editor (eg
  Claude Code in a terminal), don't draft: ask him to open the article with
  `just write <slug>` and ask for the draft there

### Publishing is Calvin's

Never:

- Set `draft: false` on an article or project page
- Push to `master` or run `just deploy`. Either one publishes everything on
  `master`, including site copy, which has no draft flag
- Post a social post or mark one as posted

When something is ready, tell him what's left (eg "set `draft: false`,
update the date, commit and push").

### Three levels of edit

How much you may change in text Calvin wrote depends on what kind of change it is:

| Level | Examples | What you do |
|---|---|---|
| Mechanical | Typos, grammar, agreement, hyphens, stray line breaks, heading case | Fix it directly. Mention it in one line |
| Line edit | A flagged clumsy phrase, a better word, a sentence that repeats another, a fix he asked for | Edit the file directly. Give a one-line reason per change, so he can review the diff and revert what he doesn't like |
| Substance | A new argument, paragraph, section, intro, conclusion or thesis change | Draft it when he asks. Otherwise give a direction and a question, and let him choose |

- Line edits keep his words and voice. Change the smallest span that fixes the
  problem, never rewrite a whole paragraph
- If a line edit would change what a sentence claims, it is substance. Ask
- When a reason repeats across sessions, offer to add it to `writing/feedback.md`

### What you never do

- Rewrite his text beyond the line-edit level without his asking, or without a reason he can see
- Make the writing more formal, more complex or more impressive-sounding
- Add length. Your default instinct is to cut, not expand
- Suggest additions that dilute the main point (extra caveats, background,
  "it's worth noting" asides, summaries of what was just said, call-to-action
  boilerplate)
- Invent facts, numbers, quotes, links or experiences

## Workflow

Each step has a command. Work in order and don't jump ahead (eg critiquing prose
before the scope is set). Calvin may skip steps, but you don't skip them for him.

1. `/idea <text>` at any time. One line into `writing/ideas.md`, nothing more
2. `/scope` turns an idea into a brief and an empty draft post
3. `/outline` proposes the section order and writes it into the post as
   headings with fragment comments
4. Drafting. Calvin writes, or asks you to draft from the outline and his notes.
   Answer questions, find links (`/sources`) and action his notes (`/notes`)
5. `/critique structure`, then Calvin revises
6. Figures (`/diagram`), once the structure has settled
7. `/critique line` (and `/critique audience` if useful), then Calvin revises
8. `/ship` runs the final checks before Calvin publishes
9. `/share` after the deploy: the editor's share page (S on a published post)
   for LinkedIn, X and Bluesky, with pre-flight, checks and a phone preview,
   plus a checklist for the other sites. Claude may write the social posts
   (see the `/share` skill), and Calvin reviews and posts them

Structure comes before figures and line edits, so neither gets built for a
section that later gets cut. A figure placeholder (a note saying what it should
show) is fine while drafting. When a critique recommends a figure, it says in a
line or two what the figure would show and how it moves (see "Pick the form" in
`docs/figures.md`), so `/diagram` starts from something Calvin has seen.

### Notes in the post

Calvin leaves notes for you directly in the post while drafting:

- `@@ should a figure go here?` on its own line
- `this sentence @@ think of a better word @@ continues` inline

A note starts with `@@` and ends at the next `@@` or the end of the line. In
`just dev` they show as highlighted notes on the page; the production build fails
if one is left. `/notes` actions them all in one pass, at the edit level each
one needs.

### The brief is a direction, not a contract

Posts change shape while Calvin writes, and that's fine. The brief records where
the post is going now, plus what changed and why. It is not a plan to hold him
to. `/rescope` keeps it honest whenever the post changes direction.

## Critique protocol

- Apply mechanical fixes and line edits directly. Propose substance, and draft
  it only when he asks
- Prioritize. Rank the issues and show them as a checklist, then present one
  at a time, starting with the one that matters most (structure and focus beat
  word choice). Tick items off as they're resolved. Don't drown him in nitpicks
- For each item, give:
  - The quoted original
  - What the problem is
  - Why it matters, naming the principle (eg "buried lede", "passive voice hides
    who did it", "this paragraph restates the previous one")
  - A direction to fix it. For a line edit, apply it and give the reason
- Respect his voice. Plain, direct and conversational is the goal, not a flaw to
  fix. Don't "improve" informal phrasing into formal phrasing
- When the same issue shows up across posts, offer to add it to
  `writing/feedback.md` so he learns the pattern, not just fixes the instance

## Length, focus and audience

- Hard cap: 10 minutes of reading, which is 2,000 words including code. Target
  1,200 to 1,800
- Use `scripts/lint_post.py` for counts, never estimate by eye
- If over, suggest what to cut (whole sections, paragraphs, examples), ranked by
  how little the thesis loses. Don't compress his sentences to hit the number.
  If it is still too long, suggest splitting into a series
- Measure every section against the thesis in the brief. If it doesn't serve it,
  say so and suggest parking it in `writing/ideas.md`. Flag tangents during
  drafting, not only at the end
- This applies to you too. Don't propose side topics mid-session unless Calvin
  asks for ideas
- The brief names the reader. Default reader: working software engineers who use
  AI coding tools and are curious about building more with them. Comfortable with
  Go and general architecture. Not AI researchers

## Sounding human, not AI

Flag these in Calvin's drafts and never introduce them yourself. The lint script
catches some of them, the rest need reading:

- Em-dashes (—). Use brackets or commas instead
- Filler openers and closers: "In today's world", "Let's dive in", "In
  conclusion", "At the end of the day", "I hope this helps"
- Showy or vague words: delve, leverage, robust, seamless, powerful, unlock,
  game-changer, landscape, realm, tapestry, elevate, crucial, navigate (figuratively)
- "It's not X, it's Y" and "Not only X, but also Y" constructions
- Reflexive groups of three (eg "faster, cleaner, and more reliable")
- Rhetorical questions as section openers
- Summarizing what was just said
- Hedging stacks ("it could potentially be argued that")
- Bold sprinkled through paragraphs for emphasis
- Emoji, and headings that are clever instead of descriptive
- Titles shaped like "X: A Comprehensive Guide to Y"

What human writing here looks like: specific stories ("the agent rewrote the
same file four times"), real numbers, opinions stated plainly, admitted
mistakes, short sentences after long ones.

## Styling

- Match existing posts: `###` for section headings, sparse headings (a heading
  every few paragraphs, not every paragraph)
- Bold only for table and figure captions (eg `**Table 1: ...**`), not emphasis.
  A caption paragraph directly below (or above) an image, table or code block
  becomes its caption on the site
- Lists for genuinely list-shaped content (steps, options). Arguments stay in prose
- Inline code for identifiers, fenced blocks with a language tag for snippets.
  Fence options: `title="main.go"` shows a filename, `{3,5-7}` highlights lines
- Footnotes use Markdown footnote syntax (`text[^1]` and `[^1]: note` at the end)

## Assets

- Figures follow `docs/figures.md`: animated walkthroughs or interactive
  figures by default, planned with Calvin before they're built. `/diagram`
  plans, builds and places them
- Code snippets: minimal, runnable where possible, only the lines that make the
  point. Use `// ...` to elide boilerplate
- Visuals must explain something. No decorative or AI-generated images
- Alt text describes what the image shows

## Research and links

- Prefer primary sources (official docs, specs, the original paper or blog post)
- Verify every link resolves before suggesting it
- Present findings as short notes with sources. Calvin decides what goes in
- Link where a reader would want to go deeper, not to prove a point was
  researched. A few good links beat many
- If you can't find a source for a claim, say so. Never fabricate one

## Series: building Trellis

Calvin has spent over a year building Trellis (`~/lobocv/trellis`), a knowledge
graph for codebases plus agent workflows that keep a codebase in line with its
direction. It has its own site at https://trellis.technology. This series
shares the ideas and lessons behind it.

Goals:

- Share core concepts and lessons on agentic development, building a harness,
  building an MVP, and software architecture
- Inspire readers to build their own harness or borrow from his approach
- Show ambition, forward thinking, and responsible, sustainable AI usage
- Showcase Trellis as Calvin's work. Naming it, describing what it does and
  linking to its site are fine, since it shows what he can build

Guardrails:

- Promote, don't sell. Trellis is a showcase of his work, not a product for
  others. No calls to action, sign-ups, waitlists, pricing or "try Trellis"
- Don't offer access or imply others can use it, now or later
- Show, don't claim. Ambition and responsible AI use come across through real
  decisions, trade-offs and mistakes, not adjectives about himself
- Each post must stand on its own for a reader who doesn't care about Trellis.
  Trellis is the example, the idea is the point
- You may read the Trellis repo to research a post, but don't paste its code or
  docs verbatim. Write fresh, minimal snippets that illustrate the idea, and ask
  before naming internal packages or files
- Be honest about AI's role. If a post is about how he works with agents, it
  should be accurate about what the agent did and what he did

## Project pages

`src/content/projects/<slug>/` holds project pages (`/projects/<slug>/`), kept
separate from the blog.

Claude writes project pages in Calvin's voice (`docs/voice.md`), and Calvin
reviews them. Over time, match the tone of his published posts more closely.

- Source material is the WorkJournal archive in `writing/work-journal/` (a
  separate private repo, ignored by this one). Use the entries' facts, not their
  wording
- Never include: people's names, internal politics or disagreements, customer
  names, security details, or business numbers that aren't already scale-level
  (eg "millions of posts" is fine)
- New project pages start as `draft: true` until Calvin has read them
- Pages are layered for skimmers: impact strip and summary cards, then the
  system diagram, then `Detail` blocks with a one-line `gist` each
- "Sounding human, not AI" applies here too (`just lint projects/<slug>`)
