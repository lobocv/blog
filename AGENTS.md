# AGENTS.md

Calvin's personal site (www.lobocv.com): blog posts, project pages, the Astro
site that builds them, and the writing editor in `editor/`.

## Read the guide for the task first

Work here is either writing content or building software. Read the guide that
matches the task before starting, and both when a task spans two.

| Task | Guide |
|---|---|
| Posts, briefs, ideas, and the writing skills (`/scope`, `/notes`, `/critique`, `/ship`, ...) | `docs/writing.md` |
| Project pages (`src/content/projects/`) | `docs/writing.md`, "Project pages" |
| Anything in Calvin's voice: posts, project pages, home and journey copy, bios | `docs/voice.md` |
| Figures and diagrams, for posts or project pages | `docs/figures.md` |
| The Astro site: `src/` outside content, `astro.config.mjs`, `scripts/` | `docs/site.md` |
| The writing editor: `editor/`, `shared/` | `docs/editor/architecture.md` |
| Architecture, why a choice was made, and how each part works | Trellis: the `trellis-context` skill, or the synced copies in `.trellis/architecture/`, `.trellis/decisions/` and `.trellis/explanations/` |

## Rules for every task

- Agents draft content when Calvin asks, and only he publishes it (see "Agents
  draft, Calvin publishes" in `docs/writing.md`): never set `draft: false`, push
  to `master`, run `just deploy`, or post a social post
- Code work never writes or rewrites content as a side effect (eg use existing
  text for test fixtures)
- No em-dashes in anything that ships: posts, pages, UI copy, docs
- Run `just verify` before pushing. Pull requests into `master` must pass the
  `verify` check (`.github/workflows/checks.yml`), which runs
  `just verify verify-editor`

## Commands

Run `just` to list the commands. The common ones:

- `just dev`: local server on http://localhost:4321, drafts included
- `just verify`: everything the deploy checks (unit tests, `astro check`, ESLint,
  clean build, old-URL check, link check)
- `just deploy`: refuses off `master` or with uncommitted changes, runs `verify`,
  then pushes
- `just write` / `just write <slug>`: open the writing editor on the posts
  page, or straight on a post. `just verify-editor` runs its tests, including the browser test
- `just lint` / `just lint <slug>`: mechanical checks on a post
  (`scripts/lint_post.py`)
- `just sync`: refresh the Trellis skills and guidance copies from the blog's
  Trellis server. `just claude` syncs, then starts Claude Code with any arguments
- `just lint-code`: ESLint on the site, editor and shared code (`eslint.config.js`)
- Single test file: `npx vitest run src/lib/markdown/rehype.test.ts`; single test: add
  `-t "<test name>"`

Node 23 or later is required: `scripts/check-urls.mjs` imports `src/lib/urls.ts`
directly.
