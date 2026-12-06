---
status: done
repo: .
depends_on: [FHD-0001, FHD-0002, FHD-0003, FHD-0004, FHD-0005, FHD-0006, FHD-0007, FHD-0008]
touches: [packages/sf/src/dispatch.ts, packages/sf/src/lib.ts, packages/core/src/tasks/fields.ts, packages/sf/test/, packages/sf/README.md]
started: 2026-12-04 20:57
updated: 2026-12-04 21:08
branch: task/FHD-0010-task-set-and-task-review-m2-m4
base_sha: bf7e3021cded8c6c2df2ee655a9733e4d059056e
pr: https://github.com/assisrafael/agentic-software-factory/pull/126
ci_state: green
review_verdict: approved
reviewed_sha: 3226f5485a9de20cbf35effc18484d9b9a6380ee
done_via: merged_by_dispatcher
---

# task set and task review (M2, M4)

## Goal
Safe hand edits of task fields and a way to re-queue a failed review, as commands. Findings M2, M4.

## Details
- `dispatch.mjs task set <task> key=value...`: edits registry fields only (validated against `core/src/tasks/fields.ts`: known key, value type, enums), via `updateTask`, refreshing the agent snapshot so the edit is not reverted; refuses while an agent of the task is live and refuses status changes (retry/cancel/done have commands). Writes a Log line naming the fields. Typical uses: rework counters, `touches`, `merge`, `overlap`.
- `dispatch.mjs task review <task>`: re-queues a review: clears `review_verdict: failed` and `reviewed_sha` for a `review` task with no live agent, Log line. README:167 says a failed review is "not retried, you decide" without a command to decide.
Document both in README.

## Acceptance criteria
- Tests: valid set, unknown key and bad value refused, live agent refused, snapshot refreshed; review clears the fields only for a `review` task.
- README documents them. All repo checks pass.

## Log

- 2026-12-04 20:57 dispatcher started builder in <worktree>
- 2026-12-04 21:04 assumption: task set accepts any task-scope registry field except status; empty value clears; lists as [a, b]
- 2026-12-04 21:05 dispatcher started reviewer for 3226f54
- 2026-12-04 21:07 Checked: pnpm typecheck, lint, format:check, test (537 pass, 0 fail), build:check all pass; git status clean. Implementation matches Goal/Details: registry-validated set via updateTask (lock + snapshot refresh), status refused, live agent refused, Log line; review clears review_verdict/reviewed_sha only for a review task with a failed verdict and no live agent. README updated at both places. Scope is limited to dispatch.ts, projects.ts, tests, README, dist.
- 2026-12-04 21:07 review approved (round 1), merging
- 2026-12-04 21:08 PR https://github.com/assisrafael/agentic-software-factory/pull/126 labeled approved
- 2026-12-04 21:08 PR https://github.com/assisrafael/agentic-software-factory/pull/126 (approved) merged into main on GitHub
- 2026-12-04 21:08 done: PR merged by the dispatcher
- 2026-12-04 21:08 removed worktree <worktree>

## Result

Added dispatch.mjs task set (registry-validated, refuses status and live agents, snapshot refreshed via updateTask, Log line) and task review (clears failed review_verdict/reviewed_sha only for a review task). README documented; two new tests in projects.test.ts. Checks: test (537 pass), typecheck, lint, format:check, build:check, smoke, install-test all pass.

PR: https://github.com/assisrafael/agentic-software-factory/pull/126

## Review

### Round 1 (2026-12-04 21:07) - reviewer run c40127ec

- **nit** `packages/sf/src/projects.ts:183` README and the Log assumption say an empty value clears a field, but parseSetValue only accepts it for string and list fields: 'rework_round=' (number), 'merge=' (enum) and boolean fields throw ('must be a non-negative integer', 'is one of ...'). Either say in the README that only string and list fields can be cleared, or handle '' for the other types. Also untested.

- **nit** `packages/sf/test/projects.test.ts:142` No test for the empty-value case, a bad list/timestamp/boolean value, or a task set on a task that does not exist; acceptance criteria are covered (valid set, unknown key, bad value, live agent, snapshot, review only for a review task), but requeueReview's live-agent refusal is also untested.

**Verdict: approved** (3226f54)
