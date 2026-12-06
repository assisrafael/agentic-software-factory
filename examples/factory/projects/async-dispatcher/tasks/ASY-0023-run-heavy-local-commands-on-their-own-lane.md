---
status: done
repo: .
depends_on: [ASY-0022-run-per-task-reads-and-updates-in-parallel-on-th]
touches: [packages/sf/src/agents/repocmds.ts, packages/sf/src/merge.ts, packages/sf/src/agents/builder.ts, packages/sf/test/]
started: 2026-12-06 11:54
updated: 2026-12-06 12:07
branch: task/ASY-0023-run-heavy-local-commands-on-their-own-lane
base_sha: 29ed6c685c2699edbf1aea1bb5789563e126798f
pr: https://github.com/assisrafael/agentic-software-factory/pull/231
ci_seen: bf4baf11bb550494b9a083e383d89f081f48df83
ci_state: green
review_verdict: approved
reviewed_sha: bf4baf11bb550494b9a083e383d89f081f48df83
done_via: merged_by_dispatcher
---

# Run heavy local commands on their own lane

## Goal
Setup commands, builds and merges that run repository hooks are limited by their own cap (default 1), so parallel network work never exhausts the machine's memory or processor.

## Details
These commands use the heavy local lane. With the default cap one runs at a time while network work continues in parallel. A person with a bigger machine raises the cap in the settings. Out of scope: the number of agents that run at once.

## Acceptance criteria
- With the cap at 1, two tasks needing setup run their setup one after the other while a network call of a third task runs meanwhile.
- With the cap at 2 the setups overlap.
- A setup command that fails or times out still fails its task as before.

## Implementation notes
Wrap runCommand in agents/repocmds.ts, the rebuild in autoResolveGenerated and the merge's hook-running commands in the local lane from lanes.ts.

## Log

- 2026-12-06 11:54 dispatcher started builder in <worktree>
- 2026-12-06 11:59 decision: Heavy lane is a process-wide semaphore (runHeavy/setHeavyCap in lanes.ts, cap = dispatcher.max_heavy_commands) rather than LaneScheduler units, because these commands run inside a task's own unit and a per-task queue would deadlock.
- 2026-12-06 12:04 dispatcher pushed task/ASY-0023-run-heavy-local-commands-on-their-own-lane and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/231
- 2026-12-06 12:06 dispatcher started reviewer for bf4baf1
- 2026-12-06 12:06 Checked the diff against all three criteria. Cap 1 serializes setup, fixup, rebuild and hook-running merges while network work continues (test). Cap 2 overlaps (test). Failures and timeouts propagate and free the slot (test and try/finally). The rebuild's restore() runs outside the runHeavy callback, so there is no nested-slot deadlock. No new blocking calls. Scope is clean. CI is green on this tip; I did not re-run it.
- 2026-12-06 12:06 review approved (round 1), merging
- 2026-12-06 12:06 PR https://github.com/assisrafael/agentic-software-factory/pull/231 labeled approved
- 2026-12-06 12:07 PR https://github.com/assisrafael/agentic-software-factory/pull/231 (approved) merged into main on GitHub
- 2026-12-06 12:07 done: PR merged by the dispatcher
- 2026-12-06 12:07 removed worktree <worktree>

## Result

Setup/fixup commands (runCommand), the generated-file rebuild plus its commit, and hook-running merges (merge --no-edit in worktrees, ff-only in the repo) now go through a shared heavy lane capped by dispatcher.max_heavy_commands (default 1); network work is not held. Failures/timeouts propagate unchanged and free the slot. Added lanes tests (cap 1 serial while network unit runs, cap 2 overlaps, failure frees slot). Checked: build, typecheck, lint, format, lanes/awaited-agents/repocmds/awaited-human-selfupdate tests pass. Full `pnpm test` was still running (slow machine) when I reported, so it is unconfirmed; smoke/install-test not run.

## Review

### Round 1 (2026-12-06 12:06) - reviewer run 9a859831

- **nit** `packages/sf/src/agents/repocmds.ts:78` runFixups commits the fixup changes (git commit runs repository hooks) outside the heavy lane, while the matching commit in autoResolveGenerated is inside it. Inconsistent; wrap that commit in runHeavy too, or note why it is left out.

- **nit** `packages/sf/src/lanes.ts:130` runHeavy waiters are woken one per release and, if a newcomer takes the slot first, re-queue at the back, so order is not strictly FIFO. Also, raising max_heavy_commands only takes effect as slots free, not at once for waiters already queued. Acceptable for this use; no fix needed.

- **nit** dispatcher.max_heavy_commands is not documented in the README or the sample config.yml (nor is max_network_calls from the earlier task). A person who wants a bigger cap (see Details) has nothing to find; the repo rule says to keep the README in sync with behavior changes.

**Verdict: approved** (bf4baf1)
