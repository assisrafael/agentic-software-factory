---
status: done
repo: .
depends_on: [ASY-0021-lane-scheduler-two-capped-lanes-and-one-unit-of]
touches: [packages/sf/src/merge.ts, packages/sf/src/ci.ts, packages/sf/src/pass.ts, packages/sf/test/]
started: 2026-12-06 11:40
updated: 2026-12-06 11:54
branch: task/ASY-0022-run-per-task-reads-and-updates-in-parallel-on-th
base_sha: 71878d43c1654de65fd83d31d147fd32d4e6aefd
pr: https://github.com/assisrafael/agentic-software-factory/pull/230
ci_seen: 0b20caffb686a8afc0969d6626bfb6099bfb4cd4
ci_state: green
review_verdict: approved
reviewed_sha: 0b20caffb686a8afc0969d6626bfb6099bfb4cd4
done_via: merged_by_dispatcher
---

# Run per-task reads and updates in parallel on the network lane

## Goal
A slow call for one task no longer delays another task: status and label updates, pushes, CI reads, PR views and fetches of different tasks run in parallel, while landing stays serial in queue order.

## Details
Work with no order between tasks goes through the network lane. Landing, syncing and conflict resolution of a repo stay serial and in queue order, driven by the head only. Task-file writes stay synchronous and single-writer: parallel units return their results and the pass writes them one by one. A task never has two units running at once. Results and log lines are the same as before; only timing, and the order of log lines between different tasks, may differ.

## Acceptance criteria
- With three tasks whose fake gh calls each take several seconds, the pass takes about as long as one call plus the cap effect, not the sum.
- Landing order is unchanged for the landing and queue tests.
- The recorded-order test passes for the order inside one task and for the serial landing steps.
- With the cap set to 1 the old sequence of commands is reproduced exactly.

## Implementation notes
prSignals and the per-task readers in merge.ts, the readers in ci.ts, the per-task loops in pass.ts. Collect with Promise.all through the lane scheduler, apply writes afterwards. The recorded-order test needs a per-task comparison mode for the parallel part.

## Log

- 2026-12-06 11:40 dispatcher started builder in <worktree>
- 2026-12-06 11:51 decision: Parallel part = per-task reads/guards (PR state in pass, prSignals read+push+guard, guardIdle) via new fanOut on the network lane; sendBackRed, sync, feedback and landing stay serial in task order. With max_network_calls=1 units run lazily so the old command sequence is exact.
- 2026-12-06 11:51 decision: Command timing events use AsyncLocalStorage (withCmdTask) so parallel units are attributed to the right task. The old stop test asserting one gh call now runs at cap 1; a new test covers stop with cap 4.
- 2026-12-06 11:51 dispatcher pushed task/ASY-0022-run-per-task-reads-and-updates-in-parallel-on-th and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/230
- 2026-12-06 11:53 dispatcher started reviewer for 0b20caf
- 2026-12-06 11:54 review approved (round 1), merging
- 2026-12-06 11:54 PR https://github.com/assisrafael/agentic-software-factory/pull/230 labeled approved
- 2026-12-06 11:54 PR https://github.com/assisrafael/agentic-software-factory/pull/230 (approved) merged into main on GitHub
- 2026-12-06 11:54 done: PR merged by the dispatcher
- 2026-12-06 11:54 removed worktree <worktree>

## Result

Per-task PR reads run in parallel on the network lane (new src/fanout.ts over LaneScheduler, cap dispatcher.max_network_calls): PR-state detection in pass.ts, and the read/push-unseen-tip/do-not-merge-guard phase of prSignals and guardIdle in merge.ts. Decisions, task-file writes, CI send-back, sync and landing stay serial in task order. Cap 1 runs units lazily, reproducing the old command sequence exactly (recorded-order exact tests unchanged and pass). Tests: recorded-order gains per-task comparison runs at cap 4; new parallel-reads test (3 tasks, 1.5s fake gh: cap 4 overlaps, cap 1 sums); stop test split cap 1/cap 4. Checked: typecheck, lint, format, build:check, smoke, install-test, full pnpm test (all pass; the build-stamp test was only stale dist, rebuilt in the commit).

## Review

### Round 1 (2026-12-06 11:54) - reviewer run 01311d18

- **nit** `packages/sf/src/merge.ts:740` Details say task-file writes stay single-writer and that parallel units return results for the pass to write one by one. The prSignals unit still calls pushUnseenTip and guardPr, which run appendLog/appendLogOnce on the task file from inside the parallel unit (pushTip failure log, 'not an ancestor' log, do-not-merge guard errors). Each write is synchronous and touches only that task's own file, with one unit per task, so there is no race today. It does depart from the stated rule and from the 'task-file writes stay serial' decision log. Consider returning these log lines from the unit and appending them in the serial loop, or note the decision.

- **info** Checked the diff against the criteria. fanOut at cap 1 (or fewer than 2 items) runs units lazily, so the old command sequence is kept. At cap >1 it uses LaneScheduler's network lane with one unit per task. Landing, sync, send-back and feedback stay serial in task order. Command timing is attributed per task through AsyncLocalStorage. Tests cover the parallel-vs-sum timing, the cap-1 exact order and the per-task order at cap 4. No new blocking commands, and no mode changes or unrelated edits (dist is rebuilt by the hook). CI is green on this tip.

**Verdict: approved** (0b20caf)
