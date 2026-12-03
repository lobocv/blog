---
name: diagram
description: Plan, build and insert a figure for the active post, as an animated walkthrough or an interactive figure. Use when Calvin says /diagram or asks for a diagram, figure, animation or visual of a concept.
argument-hint: "<what the figure should show>"
---

# Figure for the active post

Find the active post and read its brief (see "Where things live" in `docs/writing.md`).
Read `docs/figures.md` before anything else. It holds the design language, the
forms a figure can take, the pacing rules and the shared components.

## Decide whether it earns its place

A figure should replace or clarify a paragraph, not repeat it. If the thing
asked for is better as a table, a code snippet or a sentence, say so in one line
and ask before going ahead.

## Plan it

Pick the form (see "Pick the form" in `docs/figures.md`): an animated
walkthrough for anything that happens over time, an interactive figure for a
structure to explore. Build a static figure only when Calvin asks for one.

Write the plan in the reply, following "Plan it with Calvin before building":
layout on desktop and phone, the scene, each stage with what moves and how
long, the end state, controls, and at most two questions. Then stop and wait for
his OK. Skip the plan only when he has already approved one for this figure (eg
in a critique) or asks you to just build it.

If another figure in the post shows the same system, reuse its scene and say so
in the plan.

## Build it

- An Astro component in `src/components/post/<Name>.astro`, inside `Figure`,
  using the shared pieces in `src/components/figure/` (`Walkthrough` and
  `playStages` for a walkthrough)
- Anything two figures in the post share (eg the scene's layout and data) goes in
  one file next to them, so they can't drift apart
- A helper the next figure would need too goes in `src/components/figure/` and
  the table in `docs/figures.md`
- Run the checks in "Before calling a figure done", including recording the
  animation and checking it stage by stage

A static figure, when Calvin asks for one, goes in D2: source in
`src/content/articles/<slug>/<name>.d2`, rendered with
`d2 --theme 0 --dark-theme 200 --pad 20 <name>.d2 <name>.svg` (or a hand-written
SVG if `d2` isn't installed), and linked with `![<alt text>](<name>.svg)`.

## Insert it

Place it where the reader first needs it: right after the paragraph that
introduces the concept, before any text that relies on it. Don't put it at the
top of a section by default, and don't add prose around it.

- Components need an `index.mdx` post. If the post is still `index.md`, ask
  Calvin to rename it (the editor keeps its threads, which are stored by slug),
  and convert any `<!-- -->` comments to `{/* */}`
- Add the import below the front matter and the component where it goes. In the
  editor, both go in as suggestions

Report where you put it in one line, so Calvin can move it. Then run
`python3 scripts/lint_post.py <path>`.
