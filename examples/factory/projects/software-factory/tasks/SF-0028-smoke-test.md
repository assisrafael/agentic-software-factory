---
status: todo
repo: /root/workspace
depends_on: [SF-0026, SF-0027]
touches: [packages/sf/test/, package.json]
---

# Smoke test: dry-run and a pass with a fake agent on the sample factory

## Goal
One command proves the built engine works end to end against the sample factory without calling Claude.

## Details
`pnpm smoke` copies `examples/factory/` into a temp folder, with a tiny local git repo as target, runs the built `dist/dispatch.mjs dry-run`, then one `once` pass with a fake agent command (a script set through `builders.command` or equivalent that commits a file and sets the task to `review`), and checks the task moved to `doing`/`review` and the worktree is under the shared `.worktrees/`. Deterministic, no network, finishes in under a minute. Add a non-interactive way to override the agent command if none exists (an environment variable or config key), documented in the template.

## Acceptance criteria
- `pnpm smoke` exits 0 on a clean checkout after `pnpm build`, and non-zero when the dist is broken.
- No real `claude` process is started.
