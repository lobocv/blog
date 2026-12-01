# Writing editor: architecture

The writing editor is a small local app for writing posts with Claude: the post
on one side, comment threads and suggested edits in the margin, and Claude
working through the same skills as the CLI. This doc sets the structure every
change to it follows. Read it before changing anything under `editor/` or
`shared/`.

The guiding rule: keep each change small and testable without adding layers the
app doesn't need. It is a single-user tool that runs on one machine.

UI mocks: https://claude.ai/artifact/F3qTinbSA29D4t63XC9wiZ.

## Layers and what they may import

| Layer | Holds | May import |
|---|---|---|
| `domain` | The rules: anchoring, suggestions, threads, stats | `shared` only |
| `app` | Use cases and port interfaces | `domain` |
| `infra` | Adapters for files, Claude, Astro | `app` (ports), `domain`, Node APIs, libraries |
| `server` | HTTP handlers and the event stream | `app`, `protocol` |
| `ui` | Browser code | `domain`, `protocol`, `shared` |
| `protocol.ts` | Message types | `domain` |
| `main.ts` | Wiring | Everything |
| `shared` | Code the blog and editor share | Nothing in `editor/` |
| The blog (`src/`) | The site | `shared`, never `editor/` |

- `editor/architecture.test.ts` enforces this table by scanning each folder's
  imports. If a change needs to break a rule, change the design here first,
  then the table in the test
- The same test enforces the share page's no-branching rule: shared code never
  asks which network it has. Only `networks/registry.ts` imports a network
  (besides a network's own preview, which may use its helpers, eg how Bluesky
  shortens links), and outside the network folders, the registry and
  `ui/share/previews/`, no code names one
- Only `infra`, `server`, `main.ts` and `shared` may import Node built-ins
  (`node:fs`, `child_process`, ...). Tests are exempt
- The UI never imports `app` or `infra`. It talks to the server only through
  `protocol.ts`, so it never knows how saving or Claude work
- `domain` runs in the browser too, so threads re-anchor as Calvin types without
  a round trip to the server
- Ports are plain TypeScript interfaces and `main.ts` passes adapters in by hand.
  No dependency injection framework

## Testing

Tests sit next to the code as `*.test.ts` and run in the existing Vitest setup,
split into projects: `blog`, `editor-node` and `editor-dom`.

| Layer | How it's tested |
|---|---|
| `domain` | Unit tests, table-driven. Most of the tests live here, because this is where the hard logic is |
| `app` | Each use case against the fakes in `app/testing/fakes.ts`. No disk, no network, no Claude |
| `infra` | The contract suite for each port runs against both the fake and the real adapter (the filesystem one in a temp dir), so the fakes can't drift from reality. The Claude adapter is tested with recorded stream files. One live test runs only with `EDITOR_LIVE=1`. The figure renderer's tests run only when Playwright's Chromium is installed (`make verify-editor` and the pull request checks install it on macOS; the deploy doesn't) |
| `ui` | Components with Testing Library in happy-dom: the margin, thread cards, the keymap |
| End to end | One Playwright test with a scripted fake agent: type, receive a suggestion, accept it, check the file on disk. Deterministic and free |

- `make verify` runs every Vitest project. The Playwright test runs in
  `make verify-editor`, so the blog's deploy doesn't depend on it. Pull requests
  run both on macOS, in `.github/workflows/checks.yml`
- A bug fix starts with a failing test in the lowest layer that can show it

## Making a change

- A new action: one use-case file in `app/`, a message in `protocol.ts`, a key in
  `ui/keymap.ts`. Test the use case against the fakes
- A new rule (eg how anchors re-attach): `domain/`, with unit tests. Nothing else
  should need to change
- A new outside dependency (eg another way to run Claude): a new adapter in
  `infra/` that passes the existing contract suite, wired in `main.ts`
- Keep files small and named after what they do. Split a file when it holds two
  ideas, not before

## UI conventions

- The editor is keyboard first. In Preview an action is a bare letter; in Source,
  where Calvin is typing, it is the same letter with ⌥ (which works in Preview
  too). The only ⌘ shortcuts are ⌘\ (preview/source), ⌘K (comment on
  selection) and ⌘/ (page thread, also / or ⌥/). H or ⌥H (also the Keys button
  and ? in Preview) shows the shortcut sheet, which lists them from
  `ui/keymap.ts`
- The key that opens something closes it again (⌘/, ⌥/, ⌘K, ⌥R, ⌥T, ⌥H). These
  keys reach the editor from a message box too (`reachesEditor` in
  `ui/keymap.ts`); every other key typed there is text
- Don't bind shortcuts the browser or macOS keeps for itself (⌘ with T, N, W, R,
  L, P, H, 1-9 or `) or that edit text (⌘⌫). macOS takes ⌘` to switch windows before
  Chrome sees it. The sheet shows the last key the editor received, to check a
  new binding on the real machine. Match keys by `event.code`, since ⌥ plus a letter
  types a special character on macOS
- Key handlers read signals, not component state, and attach in `useLayoutEffect`,
  so a key pressed straight after another (or after the page appears) sees its
  effect
- Deleting asks first, and only drafts can be deleted. Deleted drafts go to
  `.trash/` with their brief, images and threads, so they can be moved back
- Nothing on screen that doesn't help the writing: no explanatory text, no
  counters that can't be acted on
- Colours follow the roles in `docs/figures.md`: green for Claude and accepted
  text, amber for Calvin's notes, red for deletions

## Stack

- UI: Vite, Preact with signals, CodeMirror 6
- Server: Hono on Node (server-sent events, since only the server pushes), zod (why TypeScript: the Trellis decision record 2026-11-25-write-the-editor-backend-in-typescript.md)
- Tests: Vitest (with happy-dom and Testing Library), Playwright for the one
  end-to-end test
- `make write` starts `astro dev` and the editor server and opens the editor in
  its own browser window

## Decided against, for now

- A monorepo or workspaces. One `package.json` is enough while the editor and the
  blog share a single dependency tree
- A shared component library for the blog and the editor. Astro components and
  editor components don't overlap; the colour roles are the shared part
- Real-time collaboration (CRDTs, Claude typing live). Suggestions cover the same
  need with far less code
- A database or event sourcing. Threads are one JSON file per post
- WYSIWYG editing of MDX. The source view plus the live preview avoids round-trip
  bugs with components and front matter
