---
status: done
pr: https://github.com/assisrafael/agentic-software-factory/pull/2
repo: /root/workspace
depends_on: []
touches: [packages/sf/src/dispatch.mjs]
started: 2026-12-02 09:27
updated: 2026-12-02 09:37
branch: task/SF-0035-wake-on-agent-finish
worktree: /root/.worktrees/SF-0035-wake-on-agent-finish
base_sha: 4f72ee449118ce82a2ef1765a29cb2a95ddcbbe9
review_verdict: approved
reviewed_sha: 2194e09208051acc6668ec443becf91b8d899b3e
---

# Wake the dispatcher when any agent finishes

## Goal
The dispatcher starts the next stage as soon as a builder, reviewer or resolver finishes, instead of waiting for the next poll.

## Details
Retro of the NOTE and TODO projects: about 95% of a task's lead time was waiting, and many tasks sat near 10 minutes because each stage waited for the next 5-minute poll. Today the sleep loop in the dispatcher wakes early only when a scout or planner finished (`scoutsReady`, `plannersReady`), a stop is requested or the config changed. Extend the wake condition to every agent kind (`builders`, `reviewers`, `resolvers`): wake when a recorded agent's process is no longer alive. Keep the 15-second heartbeat refresh. This task runs first, on the current JavaScript `dispatch.mjs`, because it speeds up every task after it; the TypeScript conversion of the dispatcher (SF-0011) depends on it and carries the change over. The dispatcher must be restarted to load it.

## Acceptance criteria
- A test run with `node --test` (no toolchain needed yet) with a fake agent record whose pid exits shows the loop waking within one heartbeat step, not after `poll_interval_minutes`.
- With nothing finishing, the loop still sleeps up to the poll interval and keeps refreshing the heartbeat.
- Existing commands (`status`, `dry-run`, `stop`) still work.

<!-- Everything below is written by agents -->

## Log
- 2026-12-02 09:27 dispatcher started builder in /root/.worktrees/SF-0035-wake-on-agent-finish
- 2026-12-02 09:28 dispatcher started reviewer for 2194e09
- 2026-12-02 09:29 review approved (round 1), waiting for your merge
- 2026-12-02 09:37 done: PR merged
- 2026-12-02 09:37 removed worktree /root/.worktrees/SF-0035-wake-on-agent-finish

## Result
Any finished agent (builder, reviewer, scout, resolver, planner) now ends the dispatcher's sleep within one 15s heartbeat step (`agentsReady` in `lib.mjs`, loop in `src/wake.mjs`). `node --test test/` passes (wake on dead pid; keeps sleeping and beating with a live one); `status`, `dry-run` and `stop` checked on a temp factory. Restart the dispatcher to load it.
## Review

### Round 1 (2026-12-02 09:28) - approved
- Checks: `node --test test/` passes (2 tests, 0 fail). The repo has no typecheck or lint scripts. `git status` is clean after the checks.
- Acceptance criteria met: the test shows a dead pid in builders, reviewers and resolvers waking within one step. Live agents keep it sleeping with the heartbeat refreshed every step. The `status`, `dry-run` and `stop` paths are untouched, since the diff only changes the sleep loop.
- nit: `src/agents/scout.mjs:27` and `src/agents/planner.mjs:25` (`scoutsReady`, `plannersReady`) are now unused. They are dead code that `agentsReady` in `lib.mjs:323` replaces.
- nit: `src/lib.mjs:323` Dead records are removed by the collect steps, which run unconditionally every pass. A stale record therefore cannot cause a busy loop. A short comment on that dependency exists already, so no change is needed.
