---
status: todo
repo: .
depends_on: []
touches: [packages/sf/src/lib.ts, packages/sf/src/ci.ts, packages/sf/src/feedback.ts, packages/sf/src/merge.ts, packages/sf/src/pass.ts, packages/sf/src/projects.ts, packages/core/src/config/, packages/sf/config.example.yml, packages/sf/README.md, packages/sf/test/]
---

# Every git and gh call in the engine has a timeout

## Goal
A hung `gh` or `git push` (network stall, credential prompt) can no longer freeze the single-threaded dispatcher.

## Details
Review finding: `execFileSync` calls in `lib.ts`, `ci.ts`, `feedback.ts`, `merge.ts`, `pass.ts` and `projects.ts` have no `timeout` (only the human check and the self-update build do), and the dispatcher runs them synchronously inside its pass, so one stalled call stops scheduling, merging and reaping for good.

- Add one shared helper (`run`/`gh`/`git` wrapper in `lib.ts`) that passes `timeout` and `killSignal`, and use it everywhere an engine file calls `git` or `gh`.
- New setting `dispatcher.command_timeout_seconds` (default 120; `git push`, `gh pr merge` and `gh run view --log-failed` may use a longer one) in `config.yml`, `config.example.yml` and the core defaults/types.
- A timeout is an ordinary failure of that call: it is caught where the call already is caught, logged once, and never leaves a half-written state (a merge in progress is aborted).

## Acceptance criteria
- A test with a fake `gh`/`git` that sleeps shows a pass returns within the timeout and logs the failure instead of hanging.
- No `execFileSync` of `git` or `gh` without a timeout remains in `packages/sf/src` (a test greps for it).
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
