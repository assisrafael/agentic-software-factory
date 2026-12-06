---
status: done
repo: .
depends_on: [FHD-0001, FHD-0002, FHD-0003, FHD-0004, FHD-0005, FHD-0006, FHD-0007]
touches: [packages/sf/src/dispatch.ts, packages/sf/src/projects.ts, packages/sf/test/, packages/sf/README.md]
started: 2026-12-04 20:28
updated: 2026-12-04 20:37
branch: task/FHD-0008-task-retry-unblock-with-reset-rounds-m1-m11
base_sha: 623801f3134d509a4b62934b3456fb8149a15362
pr: https://github.com/assisrafael/agentic-software-factory/pull/124
ci_state: green
review_verdict: approved
reviewed_sha: 97eaa53db39b41892b1ee3b727c43f9df02ee8e5
rework_round: 1
rework_reason: review
done_via: merged_by_dispatcher
---

# task retry / unblock with --reset-rounds (M1, M11)

## Goal
`dispatch.mjs task retry <task> [--reset-rounds] [--keep-branch]` (alias `unblock`) puts a blocked task back to `todo` without hand-editing the task file. Findings M1, M11.

## Details
- Goes through the writer lock (`updateTask`). Refuses while an agent of the task is live, and for a human or finished task.
- Sets `status: todo`, clears `blocked_reason`, `blocked_dep`, `retry_after`; with `--reset-rounds` also zeroes `rework_round`, `ci_round`, `conflict_round`, `merge_attempts`, `retries`; writes a Log line "retried by a person". Without `--keep-branch` behavior stays as the engine's normal retry (the branch and worktree are kept in any case unless the task has none).
- Bulk form (M11): `task retry --reason <blocked_reason> --all` retries every blocked task with that reason; and `project resume --all` is NOT required unless trivial.
- Add `/sf:task:retry` slash command (`commands/task/`) calling it, following the existing command files, and document in README ("Ambiguity and blocking" currently says to edit the task and set `todo`). Evidence: GOV-0010 Log 13:00 reset the counter by hand; a hand edit during a run is reverted.

## Acceptance criteria
- Tests: retry of a blocked task, refusal with a live agent, `--reset-rounds` zeroes the counters, `--all --reason` filters.
- README and the command list document it. All repo checks pass.

## Log

- 2026-12-04 20:18 dispatcher started builder in <worktree>
- 2026-12-04 20:23 assumption: --keep-branch is accepted but a no-op (branch and worktree are always kept); project resume --all not done; only blocked tasks can be retried
- 2026-12-04 20:25 dispatcher started reviewer for 635e9e8
- 2026-12-04 20:28 Ran pnpm typecheck, lint, format:check, test (531 pass), build:check, smoke: all pass. Code and docs (README x2, /sf:task:retry command) match the Details; only the live-agent test is missing.
- 2026-12-04 20:28 review requested changes, sent back for rework round 1 of 2
- 2026-12-04 20:28 dispatcher started builder in <worktree>
- 2026-12-04 20:33 dispatcher started reviewer for 95320e6
- 2026-12-04 20:35 Round 2: all round-1 items fixed (live-agent test, full counter assertions, status recheck under lock, --all with <task> rejected). pnpm typecheck, lint, format:check, test (531 pass), build:check all pass; tree clean.
- 2026-12-04 20:35 review approved (round 2), merging
- 2026-12-04 20:35 PR https://github.com/assisrafael/agentic-software-factory/pull/124 labeled approved
- 2026-12-04 20:35 merged main cleanly and pushed task/FHD-0008-task-retry-unblock-with-reset-rounds-m1-m11 to PR https://github.com/assisrafael/agentic-software-factory/pull/124; no file changed on both sides, so the approval carries over
- 2026-12-04 20:37 PR https://github.com/assisrafael/agentic-software-factory/pull/124 (approved) merged into main on GitHub
- 2026-12-04 20:37 done: PR merged by the dispatcher
- 2026-12-04 20:37 removed worktree <worktree>

## Result

Rework round 1: added the live-agent refusal test (alive record for the test pid; asserts /live agent/ and file unchanged); the reset test now covers conflict_round, merge_attempts and retries; retryTask re-checks status inside the locked edit; --all with a <task> is rejected. Typecheck, lint and all 531 tests pass.

PR: https://github.com/assisrafael/agentic-software-factory/pull/124

## Review

### Round 1 (2026-12-04 20:28) - reviewer run fdd96056

- **must-fix** `packages/sf/test/projects.test.ts:101` Acceptance criterion unmet: the task requires a test for 'refusal with a live agent'. The test title says 'refuses live agents' but no assertion exercises the live-agent branch of retryTask (liveAgentsOf). Add a case that writes an alive agent record for a blocked task (e.g. via the agents record helper with the test process pid) and asserts retryTask throws /live agent/ and leaves the file unchanged.

- **nit** `packages/sf/test/projects.test.ts:123` The --reset-rounds test only asserts rework_round and ci_round; the task lists conflict_round, merge_attempts and retries too. Add them to the fixture and assert they become 0.

- **nit** `packages/sf/src/projects.ts:156` The live-agent and status checks read the task before updateTask takes the writer lock, so a status change between the check and the write is overwritten with todo. Narrow window; consider re-checking status inside the edit callback and throwing.

- **nit** `packages/sf/src/dispatch.ts:336` With --all, a positional task name is silently ignored (and a --reason with no value gives 'needs --reason'). Consider rejecting <task> together with --all.

**Verdict: changes_requested** (635e9e8)

### Round 2 (2026-12-04 20:35) - reviewer run 35d85e0e

- **nit** `packages/sf/src/dispatch.ts:330` A --reason value that is itself a flag (e.g. 'task retry --reason --all') is taken as the reason, and 'task retry <task> --reason x' without --all silently ignores --reason. Harmless; could reject.

**Verdict: approved** (95320e6)
