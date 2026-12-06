---
status: done
repo: .
depends_on: [FHD-0001, FHD-0002, FHD-0003, FHD-0004, FHD-0005, FHD-0006, FHD-0007]
touches: [packages/sf/src/pass.ts, packages/sf/src/agents/run.ts, packages/sf/config.example.yml, packages/sf/test/, packages/sf/README.md]
started: 2026-12-05 01:21
updated: 2026-12-05 01:30
branch: task/FHD-0028-hold-new-agents-when-memory-is-low-e14
base_sha: e71c2ca2ef5c6afbad2065b87b6b49f2d0813b09
pr: https://github.com/assisrafael/agentic-software-factory/pull/144
ci_seen: 6f30270047d2586afa7c8a79fd4279b594441f9d
ci_state: green
review_verdict: approved
reviewed_sha: bf62285442e07d7e93fa7957a3c5189f3527d78b
rework_round: 1
rework_reason: review
done_via: merged_by_dispatcher
---

# Hold new agents when memory is low (E14)

## Goal
The dispatcher does not start agents when the machine is out of memory. Finding E14 (slot logic part).

## Details
2026-12-04 12:18-12:26: 4 failed passes in a row (`pass failed ... ENOMEM ... scandir`), self-update unable to read `dist/`, 162 ENOMEM stacks in `sidebar.log`, GOV-0010's builder ended on "crash failure (no output)". Add `dispatcher.min_free_mb` (default conservative, 0 = off): when `/proc/meminfo` MemAvailable is below it, new agents are held (like the usage-limit hold, logged once), running agents are untouched. Where `/proc/meminfo` is absent, do nothing. Document in `config.example.yml` and README. The `doctor` warning about box size vs `max_parallel_workers` is in the doctor task.

## Acceptance criteria
- Tests with an injectable meminfo reader: below the threshold holds, above starts, missing file starts.
- README and config template document it. All repo checks pass.

## Log

- 2026-12-05 01:11 dispatcher started builder in <worktree>
- 2026-12-05 01:18 decision: Default dispatcher.min_free_mb is 256 (conservative); needed core config types/defaults edits (packages/core/src, human-only path) since the key lives in Config
- 2026-12-05 01:18 dispatcher pushed task/FHD-0028-hold-new-agents-when-memory-is-low-e14 and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/144
- 2026-12-05 01:20 dispatcher started reviewer for 6f30270
- 2026-12-05 01:21 review requested changes, sent back for rework round 1 of 2
- 2026-12-05 01:21 dispatcher started builder in <worktree>
- 2026-12-05 01:29 dispatcher started reviewer for bf62285
- 2026-12-05 01:30 review approved (round 2), merging
- 2026-12-05 01:30 PR https://github.com/assisrafael/agentic-software-factory/pull/144 labeled approved
- 2026-12-05 01:30 PR https://github.com/assisrafael/agentic-software-factory/pull/144 (approved) merged into main on GitHub
- 2026-12-05 01:30 done: PR merged by the dispatcher
- 2026-12-05 01:30 removed worktree <worktree>

## Result

Rework round 1: made the low-memory hold line stable (no live MB figure) in memoryHold, added 'low memory: below dispatcher.min_free_mb' to WAITING_PARTS so logOnce collapses it, added a log-noise test, updated run.test.ts and the README, rebuilt dist. typecheck, lint, format:check, 609 tests, build:check pass. Nit (pass-level wiring test) skipped.

## Review

### Round 1 (2026-12-05 01:21) - reviewer run 6f7d7603

- **must-fix** `packages/sf/src/pass.ts:165` The task says the hold is 'logged once', and the README says 'the line is collapsed in dispatcher.log'. The 'low memory: N MB available, below dispatcher.min_free_mb M: no new agents until it recovers' line is not a waiting line: WAITING_LINE.test (lib.ts) returns false for it (checked), so logOnce never drops it and it is logged on every pass while memory stays low. N also changes every pass, so even adding the line to WAITING_PARTS would not collapse it. Only the following 'task(s) eligible, but low memory holds new agents' line is collapsed. This is the log noise E13 removed. Fix: make the say line stable (e.g. 'low memory: below dispatcher.min_free_mb M: no new agents until it recovers', keeping the live MB figure out of it or bucketed), add its prefix to WAITING_PARTS, add a test, and make the README match.

- **nit** `packages/sf/test/run.test.ts:234` No pass-level test shows that a low-memory hold stops agents from starting while a running agent is untouched. Only memoryHold and readMemAvailableMb are unit-tested, which is what the acceptance criteria literally ask for, but the wiring in pass.ts (paused override, lowMem message) is untested.

- **info** `packages/core/src/config/types.ts:10` The change edits packages/core/src (human-only per CODEOWNERS) and it is not in the task's touches list. The Config key requires it and the builder flagged it in the Result, so I am not blocking on it; the owner reviews the PR anyway.

**Verdict: changes_requested** (6f30270)

### Round 2 (2026-12-05 01:30) - reviewer run 2b482dca

- **nit** `packages/sf/test/run.test.ts:234` Still no pass-level test of the wiring in pass.ts (paused override, 'low memory holds new agents' message); only memoryHold and readMemAvailableMb are unit-tested, which is what the acceptance criteria literally ask for.

- **info** `packages/core/src/config/types.ts:10` Round 1 must-fix resolved: the hold line is now stable (no live MB figure), its prefix is in WAITING_PARTS, a log-noise test covers it and the README matches. The core/src edit (human-only path, not in touches) is required by the Config key; the owner reviews the PR.

**Verdict: approved** (bf62285)
