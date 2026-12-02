---
status: todo
priority: high
repo: /root/workspace
depends_on: [SF-0048]
touches: [.github/workflows/ci.yml]
---

# CI: quality checks on every push and pull request

## Goal
Every pull request and every push to `main` runs lint, format check, typecheck, tests and the dist freshness check, and a failure is visible on the PR.

## Details
Add `.github/workflows/ci.yml` using the commands that already exist: pnpm (version from `packageManager`) and Node 26, `pnpm install --frozen-lockfile`, then `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` and `pnpm build:check`, each its own named step so the failing one is clear. Triggers: `pull_request` and `push` to `main`. Minimal permissions (`contents: read`), a concurrency group that cancels superseded runs, the pnpm store cached. No deploy, release or secrets. Validate the file with `actionlint` if available, and run each command locally.

## Acceptance criteria
- The workflow parses, lists the five checks as separate steps, and each command passes locally.
- The Result says how to make the checks required for merging (branch protection is a human step in the repo settings).
