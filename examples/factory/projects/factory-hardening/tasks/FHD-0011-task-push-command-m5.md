---
status: done
repo: .
depends_on: [FHD-0001, FHD-0002, FHD-0003, FHD-0004, FHD-0005, FHD-0006, FHD-0007, FHD-0010]
touches: [packages/sf/src/dispatch.ts, packages/sf/src/lib.ts, packages/sf/test/, packages/sf/README.md]
started: 2026-12-04 21:08
updated: 2026-12-04 21:15
branch: task/FHD-0011-task-push-command-m5
base_sha: ce157bca956681519e59c379f4ab9081fce6f10e
pr: https://github.com/assisrafael/agentic-software-factory/pull/127
ci_state: green
review_verdict: approved
reviewed_sha: 17344fc3fa024148452dda9a1cc2674a4701d5a7
done_via: merged_by_dispatcher
---

# task push command (M5)

## Goal
`dispatch.mjs task push <task> [--lease]` pushes a task branch to its PR. Finding M5.

## Details
Pushes the branch with the engine's `pushBranch`; `--lease` allows `--force-with-lease` pinned to the observed remote head, for `task/*` branches only (never another branch, no bare `--force`). Logs both SHAs and the result. Refuses with a live agent. Evidence: RVW-0020 Log "PR head ... is not an ancestor ... needs a person"; GOV-0008, GOV-0010, KGR-0008 blocked asking for a force-push approval. The unified diverged-branch policy is a later task; this command is the manual path it will point to under NEEDS YOU.

## Acceptance criteria
- Tests with a local bare remote: plain push, diverged branch refused without `--lease`, accepted with `--lease`, non-`task/*` branch never forced.
- README documents it. All repo checks pass.

## Log

- 2026-12-04 21:08 dispatcher started builder in <worktree>
- 2026-12-04 21:11 assumption: task push pushes from the task's worktree if present, else the repo; --lease on a non-task/* branch is refused up front
- 2026-12-04 21:11 decision: pushBranch got an opts.lease switch (default unchanged) so the manual plain push does not auto-force; only --lease allows the pinned force-with-lease
- 2026-12-04 21:13 dispatcher started reviewer for 17344fc
- 2026-12-04 21:15 Checks run in the worktree: typecheck, lint, format:check, test (541 pass), build:check all pass; git status clean afterwards. Tests use a local bare remote and cover plain push, diverged refused without --lease, accepted with --lease, non-task/* never forced (with and without --lease). README documents the command. Scope is within touches (dist/ rebuilt by the hook).
- 2026-12-04 21:15 review approved (round 1), merging
- 2026-12-04 21:15 PR https://github.com/assisrafael/agentic-software-factory/pull/127 labeled approved
- 2026-12-04 21:15 PR https://github.com/assisrafael/agentic-software-factory/pull/127 (approved) merged into main on GitHub
- 2026-12-04 21:15 done: PR merged by the dispatcher
- 2026-12-04 21:15 removed worktree <worktree>

## Result

Added dispatch.mjs task push <task> [--lease] (pushTask in projects.ts, pushBranch opts.lease, README). Tests with a local bare remote cover plain push, diverged refused without --lease, accepted with it, non-task/* never forced. typecheck, lint, format, test (541), build:check, smoke and install-test pass.

PR: https://github.com/assisrafael/agentic-software-factory/pull/127

## Review

### Round 1 (2026-12-04 21:15) - reviewer run c98b4538

- **nit** `packages/sf/src/projects.ts:281` The 'remote' SHA logged and printed is read before the push, but pushBranch pins --force-with-lease to a second ls-remote read taken after the plain push is rejected. If someone pushes in between, the log shows a different remote head than the one the lease was pinned to. Harmless (the lease still protects), only slightly inexact against 'pinned to the observed remote head'.

**Verdict: approved** (17344fc)
