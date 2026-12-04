---
status: done
repo: .
depends_on: [RVW-0002]
touches: [packages/core/src/tasks/frontmatter.ts, packages/sf/src/merge.ts, packages/sf/src/feedback.ts, packages/sf/src/pass.ts, packages/sf/test/]
started: 2026-12-03 17:44
updated: 2026-12-03 17:49
pr: https://github.com/assisrafael/agentic-software-factory/pull/83
branch: task/RVW-0008-log-once-for-repeated-failures
base_sha: 7071725b33808ef0aa4ae66253831b919e2d4c4e
ci_state: green
review_verdict: approved
reviewed_sha: 0e0f4335a047c97dc70f42777183c5fd2829cf8b
---

# A repeating failure writes one Log line, not one per minute

## Goal
A persistent problem (a rejected push, an unreachable PR) does not fill the task's Log with the same line every pass.

## Details
Review finding: `syncPr` and similar paths in `merge.ts` and `feedback.ts` call `appendLog` for every failed pass (`PR pass failed: ...`, `could not reply on PR ...`), so a stuck task accumulates a line a minute. `guardPr` already has a private "skip a line already in the Log" check.

- Add `appendLogOnce(file, line)` to core (skips when the latest Log line, ignoring its timestamp, is the same) and use it for repeated-failure messages in `merge.ts`, `feedback.ts`, `pass.ts` and the guard; replace the private helper in `guardPr`.
- The `say` line in the pass report stays per pass.

## Acceptance criteria
- A test calls the failing path three times and finds one Log line; a different message or an intervening line writes again.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-03 17:44 dispatcher started builder in <worktree>
- 2026-12-03 17:55 PR opened; guard logs a pass's errors as one line; adjusted guard and pr-conflicts tests for latest-line semantics
- 2026-12-03 17:48 dispatcher started reviewer for 0e0f433
- 2026-12-03 17:49 review approved (round 1), waiting for your merge
- 2026-12-03 17:49 PR https://github.com/assisrafael/agentic-software-factory/pull/83 labeled approved
- 2026-12-03 17:49 PR https://github.com/assisrafael/agentic-software-factory/pull/83 (approved) merged into main on GitHub
- 2026-12-03 17:49 done: PR merged by the dispatcher
- 2026-12-03 17:49 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 17:48) - approved

Checks, all run in the task worktree at 0e0f433: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` (305 pass, 0 fail), `pnpm smoke` and `pnpm build:check` all exit 0. `dist/` is committed and current. No must-fix findings.

- nit: `packages/sf/test/pr-conflicts.test.ts:411`. The existing "failing push is logged once" test was loosened from 1 to 2 matches, because the first pass writes a clean-merge line between two push failures and the latest-line rule then writes the failure again. The count is bounded (later passes add nothing), and the task prescribes latest-line semantics, so this is acceptable. The test title still says "once"; rename it or keep the comment.
- nit: `packages/sf/test/log-once.test.ts`. It covers `appendLogOnce` directly (3 repeats give 1 line, a different message or an intervening line writes again), and the guard and push paths are covered by the adjusted tests. No test calls a `merge.ts` or `feedback.ts` failing path 3 times, such as `PR pass failed` or `could not reply`. The criterion is met through the unit test, so this is optional.
- nit: `packages/sf/src/pass.ts:229, 261, 288`. `appendLogOnce` is used for one-shot transitions (the task goes `blocked`, the scout flag is set). These never repeat, so plain `appendLog` would do. It is harmless but adds no value.
- nit: `packages/sf/src/merge.ts:449`. `guardPr` now joins all errors of a pass into one line with `; `, which is what makes the latest-line check work. This is a deliberate format change, and the guard test was updated to match.
- nit: failure lines left on plain `appendLog` (`merge.ts:510` fast-forward attempts, `resolver.ts:167` push, `lib.ts:350` worktree removal) are either terminal or not per-pass loops, so leaving them is consistent with the task.

Scope: all changes are in the task's `touches` plus `lib.ts` (re-export), `core/tasks/index.ts` and `write.ts` (export and wrapper), and the rebuilt `dist/`. None is out of scope.
