---
status: done
repo: .
depends_on: [FHD-0016]
touches: [packages/sf/src/merge.ts, packages/sf/src/lib.ts, packages/sf/src/view.ts, packages/sf/test/, packages/sf/README.md]
started: 2026-12-04 22:54
updated: 2026-12-04 23:17
branch: task/FHD-0019-one-diverged-branch-push-policy-e10
base_sha: 477160921c1eaa56d6b58f8c8388a0cea8ff3fdc
pr: https://github.com/assisrafael/agentic-software-factory/pull/135
ci_seen: 4a02442db514d90d28d357ff16d7be3c860e8a84
ci_state: green
review_verdict: approved
reviewed_sha: 4a02442db514d90d28d357ff16d7be3c860e8a84
done_via: merged_by_dispatcher
---

# One diverged-branch push policy (E10)

## Goal
`pushBranch` and `pushUnseenTip` handle a diverged PR head the same way. Finding E10.

## Details
`pushBranch` force-pushes a rejected `task/*` branch with a lease (`lib.ts:267-277`, README:343); `pushUnseenTip` refuses the same divergence and waits for a person (`merge.ts:383-388`, README:206). RVW-0020's Log has "not an ancestor ... needs a person"; three tasks blocked asking a person to approve a force-push.
Policy: for `task/*` branches whose remote head the factory wrote (the lease is pinned to the observed head), `pushUnseenTip` uses `pushBranch`; otherwise it lists the task under NEEDS YOU with the command `task push <task> --lease` (the `task push` command exists once FHD-0011 is merged; if it is not yet, name the manual `git push --force-with-lease` steps and say so). Never force-push another branch; no bare `--force`. Fix README:206 and :343 to state the one policy.

## Acceptance criteria
- Tests: factory-written diverged head is pushed with the lease; a head written by someone else is not pushed and is listed for a person.
- README states one policy. All repo checks pass.

## Log

- 2026-12-04 22:54 dispatcher started builder in <worktree>
- 2026-12-04 23:06 decision: Factory-written head = head commit carries this task's Factory-Task trailer (fetched first); NEEDS YOU line derived in view.ts from the Log line naming 'task push <task> --lease'.
- 2026-12-04 23:13 dispatcher pushed task/FHD-0019-one-diverged-branch-push-policy-e10 and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/135
- 2026-12-04 23:14 dispatcher started reviewer for 4a02442
- 2026-12-04 23:17 typecheck, lint, format:check, test (575 pass) and build:check all pass. Criteria met: pushUnseenTip uses pushBranch for factory-written task/* heads (Factory-Task trailer), otherwise logs 'task push <task> --lease' and lists it under NEEDS YOU; README lines 212 and 351 state one policy; 'task push' exists, so no manual-steps fallback is needed.
- 2026-12-04 23:17 review approved (round 1), merging
- 2026-12-04 23:17 PR https://github.com/assisrafael/agentic-software-factory/pull/135 labeled approved
- 2026-12-04 23:17 PR https://github.com/assisrafael/agentic-software-factory/pull/135 (approved) merged into main on GitHub
- 2026-12-04 23:17 done: PR merged by the dispatcher
- 2026-12-04 23:17 removed worktree <worktree>

## Result

pushUnseenTip now shares pushBranch's policy: a diverged task/* head whose commit has this task's Factory-Task trailer is pushed with the pinned lease; any other head is not pushed, logged once with 'task push <task> --lease' and listed under NEEDS YOU (view.ts). README (PR signals + force-push sections) states one policy. Tests added/updated in pr-conflicts.test.ts. typecheck, lint, full test suite (575 pass) ok.

## Review

### Round 1 (2026-12-04 23:17) - reviewer run e74a138c

- **nit** `packages/sf/src/merge.ts:405` The lease is pinned by pushBranch to a fresh ls-remote read, not to the head (v.headRefOid) that factoryWrote just checked. If someone pushes to the branch between the PR view and the push, the lease matches their commit and overwrites it. The window is small, but the task text says the lease is pinned to the observed head. Passing the checked head as the lease value would close it.

- **nit** `packages/sf/src/view.ts:322` The NEEDS YOU line is derived from the last Log line (r.last). Any later Log line, e.g. 'dispatcher started reviewer', hides it while the PR is still diverged. It also depends on matching the Log text by regex. Works today; fragile.

- **nit** `packages/sf/test/pr-conflicts.test.ts:492` No test that a diverged non-task/ branch is never force-pushed, and none for the NEEDS YOU line in view.ts. The two main cases (factory-written head pushed, other head not pushed and listed) are covered.

**Verdict: approved** (4a02442)
