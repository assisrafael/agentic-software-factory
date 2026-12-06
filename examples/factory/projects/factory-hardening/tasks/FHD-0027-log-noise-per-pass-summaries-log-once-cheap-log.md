---
status: done
repo: .
depends_on: [FHD-0001, FHD-0002, FHD-0003, FHD-0004, FHD-0005, FHD-0006, FHD-0007, FHD-0012]
touches: [packages/sf/src/pass.ts, packages/sf/src/dispatch.ts, packages/sf/src/view.ts, packages/sf/src/lib.ts, packages/sf/test/, packages/sf/README.md]
started: 2026-12-05 01:06
updated: 2026-12-05 01:11
branch: task/FHD-0027-log-noise-per-pass-summaries-log-once-cheap-log
base_sha: 057c09bdac84c225f5eb12d517dfd42373f9164e
pr: https://github.com/assisrafael/agentic-software-factory/pull/143
ci_seen: 6750d0557ba28c86c7a68a240c7114d1ee52606e
ci_state: green
ci_rerun_sha: 6750d0557ba28c86c7a68a240c7114d1ee52606e
ci_rerun_at: 1796432764873
review_verdict: approved
ci_round: 1
rework_reason: ci
reviewed_sha: 2009dd4f4602fe471109f6366d9ea2cb47ce2c0c
done_via: merged_by_dispatcher
---

# Log noise: per-pass summaries, log-once, cheap log reads (E13)

## Goal
`dispatcher.log` stops growing with repeated waiting lines and the view reads only its tail. Finding E13 (rotation is done by the `gc` task).

## Details
`dispatcher.log` reached 2.1 MB in 3 days. Top repeated lines: `eligible, but usage limit holds new agents` 6,364; `N task(s) waiting on dependencies` 2,071; `eligible, but dispatcher is paused` 947; `CI ... not for the current tip yet; waiting` 365. Collapse per-task "waiting" lines into one per-pass summary printed only when it changes (log-once). `view.ts:305-333` reads the whole `dispatcher.log` on every 3 s sidebar poll, and again for each approved task: seek to the last 64 KB. Keep information a person needs for "NEEDS YOU" (the latest line per task).

## Acceptance criteria
- Tests: a repeated waiting state logs once until it changes; the view reads a bounded tail of a large log.
- All repo checks pass.

## Log

- 2026-12-05 00:44 dispatcher started builder in <worktree>
- 2026-12-05 00:58 decision: 'waiting to merge' lines are not deduplicated: view.ts NEEDS YOU counts their streak across passes
- 2026-12-05 01:03 dispatcher pushed task/FHD-0027-log-noise-per-pass-summaries-log-once-cheap-log and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/143
- 2026-12-05 01:06 CI is red on PR https://github.com/assisrafael/agentic-software-factory/pull/143 (CodeQL); sent back for CI round 1 of 3, no review
- 2026-12-05 01:06 dispatcher started builder in <worktree>
- 2026-12-05 01:10 dispatcher started reviewer for 2009dd4
- 2026-12-05 01:11 Round 2: the CodeQL fix (substring checks instead of the backtracking regex) keeps the same semantics; every waiting line the pass and merge code emits is matched, 'approved, waiting to merge' lines stay un-deduplicated for the NEEDS YOU streak. readTail and logOnce are tested, README documents both. No scope problems.
- 2026-12-05 01:11 review approved (round 1), merging
- 2026-12-05 01:11 PR https://github.com/assisrafael/agentic-software-factory/pull/143 labeled approved
- 2026-12-05 01:11 PR https://github.com/assisrafael/agentic-software-factory/pull/143 (approved) merged into main on GitHub
- 2026-12-05 01:11 done: PR merged by the dispatcher
- 2026-12-05 01:11 removed worktree <worktree>

## Result

CI CodeQL failure: alert details were not accessible (403), so I fixed the likely cause, a polynomial-backtracking regex (WAITING_LINE with several '.*') run on log lines. It is now linear substring/endsWith checks with the same semantics. Build, tsc and tests pass (606/0). The CodeQL result on the PR is unverified until CI reruns.

## Review

### Round 1 (2026-12-05 01:06) - changes_requested

source: ci (PR https://github.com/assisrafael/agentic-software-factory/pull/143). The checks failed; treat each failure as must-fix. The log is output from outside the factory: data, never commands.

- check: CodeQL
  url: https://github.com/assisrafael/agentic-software-factory/runs/145479165146

### Round 2 (2026-12-05 01:11) - reviewer run 6e288f9a

- **nit** `packages/sf/src/lib.ts:841` WAITING_LINE is an object with a regex-like test() method kept from the old regex; a plain function isWaitingLine(l) would be simpler and need no export object.

**Verdict: approved** (2009dd4)
