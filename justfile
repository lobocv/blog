# Common tasks for the blog. Run `just` to list them.
set default-list

# Install dependencies when package.json or package-lock.json changed since the last install.
[private]
deps:
    #!/usr/bin/env bash
    set -euo pipefail
    if [[ ! -d node_modules || package.json -nt node_modules || package-lock.json -nt node_modules ]]; then
        npm ci
        touch node_modules
    fi

# Install dependencies (npm ci) when they changed
install: deps

# Serve on http://localhost:4321 with drafts and live reload
dev: deps
    npm run dev

# Clean production build into dist/ (drafts left out)
build: deps
    rm -rf node_modules/.astro  # Astro caches rendered posts; stale after plugin changes
    npm run build

# Build, then serve the production build
preview: build
    npm run preview

# Unit tests
test: deps
    npm test

# Type-check the Astro and TypeScript sources
typecheck: deps
    npm run check

# Check every old Hugo URL still exists in dist/
check-urls:
    npm run check:urls

# Check internal links in dist/
check-links:
    npm run check:links

# Lint the site, editor and shared code (ESLint)
lint-code: deps
    npm run lint:code

# Everything the deploy checks, plus the type check
verify: test typecheck lint-code build check-urls check-links

# The editor's unit tests and its end-to-end test
verify-editor: test typecheck
    npx playwright install chromium
    npx playwright test

# Open the writing editor on the posts page, or on one article: just write <slug>. Runs under Infisical for the Buffer key
write slug="": deps
    infisical run -- node editor/main.ts --open {{ if slug == "" { "" } else { "--post " + quote(slug) } }}

# Lint the active draft, or one article or project page: just lint <slug>, just lint projects/<slug>
lint slug="":
    python3 scripts/lint_post.py {{ if slug == "" { "" } else { quote(slug) } }}

# Remove build output and caches
clean:
    rm -rf dist .astro node_modules/.astro

# Verify, then push master (GitHub Actions deploys it)
deploy:
    #!/usr/bin/env bash
    set -euo pipefail
    [[ "$(git rev-parse --abbrev-ref HEAD)" == master ]] || { echo "Not on master"; exit 1; }
    git diff --quiet && git diff --cached --quiet || { echo "Uncommitted changes; commit first"; exit 1; }
    just verify
    git push origin master

# The blog's Trellis server. Set TRELLIS_ENDPOINT to sync from another one.
trellis_endpoint := env("TRELLIS_ENDPOINT", "http://127.0.0.1:5125/mcp")

# Refresh this repo's Trellis skills, vision, rules, explanations and architecture from the blog's Trellis server.
sync:
    trellis sync --project . --endpoint {{ quote(trellis_endpoint) }}

# Sync Trellis, then start Claude Code with any arguments. A failed sync (eg the Trellis server is down) doesn't stop the session.
[positional-arguments]
claude *args:
    -@just sync
    @claude "$@"
