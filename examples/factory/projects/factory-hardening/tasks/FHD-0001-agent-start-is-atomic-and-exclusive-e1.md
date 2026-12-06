---
status: done
repo: .
depends_on: []
touches: [packages/sf/src/lib.ts, packages/sf/src/agents/run.ts, packages/sf/src/agents/reviewer.ts, packages/sf/src/agents/resolver.ts, packages/sf/src/agents/planner.ts, packages/sf/test/]
started: 2026-12-04 18:08
updated: 2026-12-04 18:18
branch: task/FHD-0001-agent-start-is-atomic-and-exclusive-e1
base_sha: 80d8d458f2c7c9673f3eac7335686ba0b5bd28bd
pr: https://github.com/assisrafael/agentic-software-factory/pull/116
ci_state: green
review_verdict: approved
reviewed_sha: 52c40ab21311ff9ef8fba11008d3ae35f045d0a9
rework_round: 1
rework_reason: review
done_via: merged_by_dispatcher
---

# Agent start is atomic and exclusive (E1)

## Goal
No agent starts while another agent of the same task is alive, an agent start either fully succeeds (snapshot, lock, record) or leaves no running child, and snapshot failures are loud. Finding E1 of `projects/factory-hardening/review-report.md`.

## Details
Bug (high, live twice: KGR-0009 04:11, GOV-0010 16:49 on 2026-12-04): `sf-builder result` is applied at the start of a pass (`pass.ts:63`) while the builder process still runs and the task becomes `review`. `startReviews` checks only reviewer and resolver records (`agents/reviewer.ts:244`), so a reviewer starts. `spawnClaude` spawns the child before `snapshotTask`/`lockTask` and before writing the record (`agents/run.ts:138-151` vs `152`). `snapshotTask`/`refreshSnapshot` use `fs.copyFileSync`, which copies the 444 mode onto the snapshot, and the next copy over a 444 file fails with EACCES on this mount (`lib.ts:162,616`). `refreshSnapshot` swallows that (`lib.ts:159-166`), so the snapshot goes stale; `restoreAgentEdits` (`lib.ts:648-692`) then reverts the dispatcher's own writes, the reviewer keeps running untracked and its journal is dropped ("a run the dispatcher did not start").

Required changes (from the report's fix):
- `startReviews`, `startPlanner` and `startResolver` refuse while any agent record for the task is alive (builder included).
- In `spawnClaude`, snapshot and lock before `spawn`; if the spawn or the record write fails, kill the child (`process.kill(-pid)`) and leave no record.
- Write snapshots with `writeFileSync(..., { mode: 0o644 })` after `rmSync`, never `copyFileSync`.
- `refreshSnapshot` failures are loud: an event plus a say line.
- `restoreAgentEdits` compares against a hash of the last factory write stored in the agent record instead of a copy that can go stale.
- Tests (O3): a reviewer is not started while a builder record is live; a `snapshotTask` failure inside `spawnClaude` leaves no running child and no record; a 444 snapshot can be refreshed.
Update the README sections that describe the control folder guard if behavior wording changes. `pnpm build` and commit `dist/` as the repo rules require.

## Acceptance criteria
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test`, `pnpm build:check` pass.
- New tests cover the live-builder start refusal and the snapshot-failure path and fail on the old code.
- After a simulated 444 snapshot, a second refresh succeeds and the snapshot is not stale.

## Log

- 2026-12-04 18:00 dispatcher started builder in <worktree>
- 2026-12-04 18:05 assumption: No new event type (core/src is human-only): a snapshot refresh failure reuses task_edit_reverted with an error field
- 2026-12-04 18:05 decision: startResolver/startPlanner throw when an agent of the task is alive (callers already handle throws); startReviews skips
- 2026-12-04 18:06 dispatcher started reviewer for 48eb2d6
- 2026-12-04 18:08 Checks run on tip 48eb2d6: typecheck, lint, format:check, test (509 pass), build:check all pass. Scope is fine (touches match the task, README updated, dist rebuilt). One must-fix: failed snapshot refresh still lets restoreAgentEdits revert factory writes.
- 2026-12-04 18:08 review requested changes, sent back for rework round 1 of 2
- 2026-12-04 18:08 dispatcher started builder in <worktree>
- 2026-12-04 18:16 dispatcher started reviewer for 52c40ab
- 2026-12-04 18:18 Checks on tip 52c40ab: typecheck, lint, format:check, test (510 pass), build:check all pass; git status clean. Round-1 must-fix is fixed: refreshSnapshot stores the hash in the agent records before the snapshot write, restoreAgentEdits sees a stale copy and keeps the factory write; new test covers it. Scope matches touches.
- 2026-12-04 18:18 review approved (round 2), waiting for your merge
- 2026-12-04 18:18 PR https://github.com/assisrafael/agentic-software-factory/pull/116 labeled approved
- 2026-12-04 18:18 PR https://github.com/assisrafael/agentic-software-factory/pull/116 (approved) merged into main on GitHub
- 2026-12-04 18:18 done: PR merged by the dispatcher
- 2026-12-04 18:18 removed worktree <worktree>

## Result

Rework round 1: refreshSnapshot now stores the new hash in the agent records before the snapshot write, so a failed refresh leaves the snapshot detectably stale and restoreAgentEdits keeps the factory write. Added a test (stubbed EACCES on the snapshot; fails on the old ordering) and a uid-independent 0o644 mode assertion in the 444 test. Nits on merge.ts and the spawn try/catch not done. typecheck, lint, format:check, test (510), build:check pass.

PR: https://github.com/assisrafael/agentic-software-factory/pull/116

## Review

### Round 1 (2026-12-04 18:08) - reviewer run 5e4c2d38

- **must-fix** `packages/sf/src/lib.ts:182` refreshSnapshot updates the agent record's snapHash only after writeSnapshot succeeds (same try block). When the snapshot write fails, the record keeps the OLD hash and the snapshot keeps the OLD content, so in restoreAgentEdits `hashOf(snap) === expected` still holds, the stale-snapshot branch is skipped and the dispatcher's own write is reverted. That is exactly the E1 failure the task wants removed ("compares against a hash of the last factory write stored in the agent record instead of a copy that can go stale"). Reproduced with a temporary test (removed): agent record with snapHash of the original file, snapshot refresh fails (a directory at the snapshot path), then setFields(updated: FACTORY-WRITE) and restoreAgentEdits -> the file is reverted to `updated: x` and the Log says "reverted a direct edit of the task file by a builder (frontmatter: updated)". Fix: hash the file text and store it in the agent records first (independent of the snapshot write), then try to write the snapshot; if only the snapshot is stale, restoreAgentEdits then sees hashOf(snap) !== expected and takes the file. Add a test for this path (failed refresh, then restoreAgentEdits keeps the factory write).

- **nit** `packages/sf/test/control-guard.test.ts:236` The 444 test cannot fail on the old code when run as root (the sandbox runs as uid 0, and root ignores mode bits), so it does not show 'fails on old code' as the acceptance criteria ask. It does assert that the snapshot is current and non-stale, which is fine, but consider making it independent of the uid (for example make the snapshot path unwritable in a way root also fails, or assert the snapshot file mode is 0o644 after a refresh).

- **nit** `packages/sf/test/control-guard.test.ts:252` The snapshot-failure spawnClaude test asserts the marker file does not exist right after the throw. On the old code the child is spawned before the snapshot, but it runs asynchronously, so the marker may not exist yet and the test may pass on old code. Prefer asserting no record and that no child was spawned another way (for example a command that writes its pid synchronously is not possible; a cheaper check is that the old ordering is gone, such as a short wait before the marker check).

- **nit** `packages/sf/src/merge.ts:98` startResolver now throws when any agent of the task is alive, but both callers have already bumped conflict_round, written the Log line, emitted the 'conflict' event and decremented the budget before calling it. A refusal aborts the merge but still burns one of merge.max_conflict_rounds. Consider checking taskAgentAlive before those side effects (or skipping quietly).

- **nit** `packages/sf/src/agents/run.ts:150` If spawn itself throws synchronously after snapshotTask/lockTask succeeded, the task stays locked with a snapshot and no record (the fds are not closed either). The next pass's unlockIdleTasks recovers the mode; this is minor, but a try/catch around spawn that calls the same cleanup as the record-write failure would make 'leaves no running child, no record' fully symmetric.

**Verdict: changes_requested** (48eb2d6)

### Round 2 (2026-12-04 18:18) - reviewer run c1d1329c

- **nit** `packages/sf/src/merge.ts:98` Carried over from round 1 (not done, accepted): startResolver now throws when any agent of the task is alive, after the callers bumped conflict_round, logged, emitted 'conflict' and decremented the budget, so a refusal burns a merge.max_conflict_rounds round. Checking taskAgentAlive before those side effects would avoid it. Rare in practice.

- **nit** `packages/sf/src/agents/run.ts:150` Carried over from round 1 (not done, accepted): if spawn() itself throws synchronously after snapshotTask/lockTask, the task stays locked with a snapshot and no record (fds not closed). The next pass's unlockIdleTasks recovers the mode; a try/catch with the same cleanup as the record-write failure would make 'no child, no record' fully symmetric.

**Verdict: approved** (52c40ab)
