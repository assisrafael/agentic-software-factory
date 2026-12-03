---
status: todo
repo: .
depends_on: [RVW-0002]
touches: [packages/core/src/tasks/frontmatter.ts, packages/sf/src/merge.ts, packages/sf/src/feedback.ts, packages/sf/src/pass.ts, packages/sf/test/]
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
