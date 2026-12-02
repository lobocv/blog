# lobocv.com

Source for [www.lobocv.com](https://www.lobocv.com), Calvin's blog and projects. This README covers
running and publishing the site, and where the agents' writing rules live.

## Running the site

The site is built with [Astro](https://astro.build). It needs Node 23 or later
and [just](https://just.systems) (`brew install just`).

```bash
just               # lists every command
just dev           # serves on http://localhost:4321, drafts included (installs dependencies first)
just build         # clean production build into dist/, drafts left out
just preview       # builds, then serves the production build
just verify        # everything the deploy checks: tests, type check, lint, build, old URLs, links
just lint          # lints the active draft (or just lint <slug>)
just lint-code     # lints the site, editor and shared code (ESLint)
just deploy        # verify, then push master
just sync          # refreshes the Trellis skills and guidance from the blog's Trellis server
just claude        # syncs, then starts Claude Code
```

Syncing needs the `trellis` command on `PATH`. If the sync fails, `just claude` still starts Claude Code.

## Publishing

Pushing to `master` deploys to GitHub Pages through the workflow in
`.github/workflows/`. The deploy doesn't build drafts, so a post with
`draft: true` can sit on `master` safely. To publish, set `draft: false`,
update the date, make sure it has a `summary`, commit and push. The deploy
runs the tests and checks that no old URL or internal link broke.

## Writing with agents

Agents help with articles through slash commands (eg `/scope`, `/critique`,
`/ship`) in `.agents/skills/`. The rules every agent follows are in
[AGENTS.md](AGENTS.md), which Claude Code loads through `CLAUDE.md` and other
agents (eg Codex) read directly. The writing workflow is in
[docs/writing.md](docs/writing.md).
