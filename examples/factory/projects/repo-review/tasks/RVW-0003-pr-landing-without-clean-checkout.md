---
status: todo
repo: .
depends_on: []
touches: [packages/sf/src/merge.ts, packages/sf/src/lib.ts, packages/sf/test/, packages/sf/README.md]
---

# Landing a PR does not depend on the main checkout being clean

## Goal
An approved PR is merged on GitHub even while the main checkout has uncommitted files (the dispatcher's own task files make it dirty all the time).

## Details
Review finding: `mergeApproved` in `src/merge.ts` requires the repo to be on the base branch with a clean `git status` (and waits up to 3 x 2 s per task with `sleepSync`) before it does anything, including for tasks with a PR, whose merge happens on GitHub with `gh pr merge`. A shared checkout is almost always dirty, so an approved PR can wait with no log line (see the SF-0045 stall).

- For a task with a `pr`, skip the "on the base branch" and "clean checkout" conditions; keep them for tasks without a PR (local fast-forward).
- After `gh pr merge`, the local sync (`syncBaseFromRemote`) stays best-effort and logs once when it cannot update; it never blocks `done`.
- Remove the `sleepSync` retries from the pass; a dirty checkout is reported with one `say` line per pass.

## Acceptance criteria
- A test with a dirty main checkout lands an approved PR (fake `gh`) and marks the task `done`, with a Log line that the local base was not updated.
- A task without a PR still waits for a clean checkout on the base branch.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
