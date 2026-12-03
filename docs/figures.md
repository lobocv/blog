# Figures: design language

How figures in posts and project pages look and behave. Read this before planning,
building or changing one (`/diagram` does). Every rule here came from a correction
Calvin made while writing a post, so following them saves a round of feedback.

The reference implementations are the figures in `src/components/post/`. For an
animated walkthrough, start from `GraphQueries`. For an interactive figure, start
from `GraphExplorer`.

## What a figure is for

- One idea per figure. If a figure needs two kinds of mark (eg service-to-database
  calls and service-to-service events), it is probably two figures, or one of
  the ideas belongs in the prose
- It replaces a paragraph; it doesn't repeat one. Don't add a figure that shows
  what the surrounding prose already says plainly
- No caption that repeats what the figure shows. No "An illustration" or "Tap a
  layer to…" lines. If an explanation is needed, put it in an `InfoTip`
- Use examples any engineer knows. The reader shouldn't need domain knowledge
  (eg equity vesting) to read the figure
- Use the post's own words for every label. Nothing the text doesn't explain
- Example inputs (eg a prompt, a query, a command) read the way a real person
  would write them for the idea shown (eg a question when the figure is about
  understanding something, not a task)
- Build figures after the structure has settled (see the Workflow in
  `docs/writing.md`). A placeholder note is fine while drafting

## Pick the form

Calvin wants figures that move or respond, not static pictures or slides.

| Form | Use it for | Example |
|---|---|---|
| Animated walkthrough (the default) | A process, a sequence, cause and effect: anything that happens over time | A request travels through three services; the slow one pulses while a timer climbs |
| Interactive | A structure the reader should explore at their own pace | Hover or tap a layer to see what it holds |
| Static | Only when Calvin asks for one | |

- A walkthrough is one scene. The same objects stay on screen the whole time
  and change: they light up, the view zooms in on them, arrows draw between
  them, items move from one place to another. Nothing is swapped out like a slide
- Don't build a sequence as separate panels shown one at a time. That reads as a
  slideshow. `Steps` is only for comparing a few separate states side by side in
  time (eg before and after), where there is no single scene to move
- Keep one scene across a post's figures when they show the same system: a later
  figure reuses the earlier one's layout and objects, so readers recognise it.
  Change the shared scene if a later figure needs it, rather than drawing a new one

## Plan it with Calvin before building

Write the plan in the thread and wait for his OK before writing code. It is much
cheaper to change a plan than a built animation. The plan covers:

- Layout: what sits where on desktop, and how it rearranges on a phone
- The scene: the objects in it, and which take part in the story and which are
  there for contrast (eg the services a request doesn't touch)
- The stages, in order. For each: what moves, what draws attention, and roughly
  how long it takes
- The end state: what the figure shows when it stops, with reduced motion and
  without JS
- Controls: play once when scrolled into view, stage dots, replay (or, for an
  interactive figure, what the reader can do)
- Open questions, at most two, each with your recommendation

Keep it to bullets. Once he approves, build exactly that, and say what you
changed from the plan if anything had to.

## Motion

- Pace for reading, not for show. Calvin found 0.3 to 0.7s moves too fast.
    - A move (a zoom, a fade, something sliding into place) takes about 0.8 to 1.2s
    - Each stage holds for 1.5 to 2.5s after it lands, longer when there is text
      to read
    - A whole walkthrough can run 12 to 20s. That's fine, because readers can
      jump with the dots
- One thing moves at a time, so the eye knows where to look. Stagger related
  moves (eg 0.2s apart) rather than starting them together
- When the same action runs over several groups (eg reading the files each of
  three modules owns), do one group at a time with a short pause between, and
  pulse the thing each group comes from while its items arrive (`groupTimes` and
  `fig-pulse`)
- Focus by zooming: move the view onto the object that matters and fade the rest
  back, then zoom back out when the story moves on (`zoomOn` and `.fig-cam`)
- Under the scene, one plain sentence says what the current stage shows
  (`Walkthrough`). It does the job a caption or legend would
- Plays once when scrolled into view and then holds the end state. The dots jump
  to any stage, and the replay button starts over. No loops, except a short
  comparison that holds its end state for several seconds and pauses off screen
- With `prefers-reduced-motion`, or without JS, show the end state. Write the
  markup on the end state, so the figure is complete before the script runs
- Hover detail must also work by tap and keyboard (`InfoTip` does both)

## Drawing

- Lines never cross over shapes or text. Route them around shapes, and give text
  on or near a line an outline in the background colour (`.fig-halo`)
- Fade things back without making them see-through, or the lines behind show
  through. Fade the outline and text, and keep the fill solid (`.fig-dim`)
- Use shades of one role colour to show degree (eg a weak match pale green, a
  strong one dark green) rather than adding colours
- No legend when the stage sentence or a label already explains the colours.
  Add a `Legend` only when the figure has no other way to say what they mean

## Colour

Use the roles, not raw tokens. `Figure` defines them, and they follow day and night:

| Role | Variable | Means |
|---|---|---|
| good | `--fig-good` (and `--fig-good-soft` for fills) | found, correct, current, the thing to look at |
| miss | `--fig-miss` | missed, wrong, outdated |
| ref | `--fig-ref` | a reference between things, or off target |
| muted | `--fig-muted` | structure: guide lines, tree lines, secondary labels |

A colour means the same thing in every figure of a post. Don't use colour for
decoration.

## Type and shapes

- Labels, file names, identifiers and code: JetBrains Mono, 11 to 14px
- Sentences inside a figure (tooltips, the stage sentence): the body font, 13.5 to 15px
- Chips (`.fig-chip`): small rounded boxes for names, files and terms. `.lit`
  for highlighted ones
- Small uppercase mono labels for kinds (eg `REQUEST`, `PROMPT`), in the role colour
- Rounded corners: 14px for the frame, 8 to 10px for panels, 6 to 7px for chips

## Layout

- Design the phone layout; don't just shrink the desktop one. Stack columns,
  move side-by-side panels above the content, and run connecting lines down an
  edge
- When a drawing (eg an SVG) would shrink so far that its text falls below
  11px on a phone, draw a separate narrow version instead of scaling it down
- No horizontal scrolling at 390px wide
- Use `minmax(0, 1fr)` grid columns so long names can't push a column wider
- Keep the figure's height fixed while it plays, so the page doesn't jump. Zoom
  inside the drawing rather than resizing the figure
- Controls sit with the figure: the replay button top right, the stage sentence
  and dots under the scene

## Shared components (`src/components/figure/`)

| Component | Use |
|---|---|
| `Figure` | The frame every figure sits in. Pass your own `class` for scoped styles, and `label` when the figure is one picture (it becomes `role="img"`) |
| `Walkthrough` | The controls under an animated walkthrough: one sentence per stage and the stage dots. `stages={['...', '...']}` |
| `walkthrough.ts` | `playStages(fig, { holds, intro, onShow })` runs the stages: it sets `data-stage` and `at-<k>` classes for your CSS, plays on scroll, and wires the dots and replay. `groupTimes` times items arriving one group at a time, `typeText` types into an element, `zoomOn` builds a camera transform |
| `ReplayButton` | Circular arrow in the top-right corner. `playStages` listens for it |
| `InfoTip` | A `?` button with a short explanation in its slot. Put it in a header with `position: relative` |
| `Legend` | A colour key: `items={[{ label, color: 'good' }]}`, `bar` for line or block marks. Only when nothing else explains the colours |
| `Steps` | Prev/next and dots over separate panels. Only for comparing a few separate states (see "Pick the form"), never for a process |

Styles live in `src/styles/figure.css` (`.fig`, `.fig-chip`, `.fig-replay`,
`.fig-info`, `.fig-pop`, `.fig-legend`, `.fig-walk-say`, `.fig-stages`,
`.fig-cam`, `.fig-dim`, `.fig-halo`, `.fig-pulse`, `.fig-pulse-box`, and
`.fig-track`, `.fig-panels`, `.fig-say` for `Steps`). Elements rendered by a
shared component don't carry your component's scope, so style them with
`:global(.fig-pop)` and the like.

When a figure needs a helper the shared ones don't cover and the next figure
would need it too (eg a new kind of move), add it to `src/components/figure/`
and this table, not to the figure.

## Before calling a figure done

- Screenshots at 1280 and 390 wide, in day and night (`?time=day`)
- Animations recorded as frames (eg a headless Chrome screencast) and checked
  stage by stage, not judged from one screenshot. Check that nothing overlaps
  mid-move, not only at rest
- `npx astro check` passes
- Alt text or `label` describes what the figure shows, including how it ends
