---
status: done
repo: .
depends_on: [ASY-0009-add-a-non-blocking-command-runner-with-the-same]
touches: [packages/sf/src/lib.ts, packages/sf/src/ci.ts, packages/sf/test/]
started: 2026-12-05 17:14
updated: 2026-12-05 17:40
branch: task/ASY-0010-non-blocking-twins-for-the-shared-git-and-gh-hel
base_sha: 127db65f8ebf3b93b8962d993553dc6a7a831c77
pr: https://github.com/assisrafael/agentic-software-factory/pull/176
ci_seen: 455c021cc99cbd7142552b5446b883d1e654e034
ci_state: green
review_verdict: approved
reviewed_sha: d88afbc636dbcaf9abbef1b89b7d446db5481e1b
done_via: merged_by_dispatcher
---

# Non-blocking twins for the shared git and gh helpers and the CI reader

## Goal
The helpers that push a branch, set the approval label and read CI results can be called without blocking the dispatcher, with identical results.

## Details
Each helper keeps its current behaviour exactly, including the retry with a safe forced push when a branch has diverged, and "never throws" for the label helper. A non-blocking version is added beside the current one; the current ones stay in use until their callers are converted. Out of scope: converting callers.

## Acceptance criteria
- For each helper, a test runs the current and the new version against the same fake commands and gets the same result and the same sequence of commands.
- A test shows the timer still firing during a slow fake command inside the new CI reader.

## Implementation notes
In lib.ts: pushBranch, setApprovedLabel and any other helper calling run/git; in ci.ts: the gh wrapper (around line 54) and its readers. Name twins with an Async suffix; the removal task deletes the old ones.

## Log

- 2026-12-05 17:14 dispatcher started builder in <worktree>
- 2026-12-05 17:25 dispatcher pushed task/ASY-0010-non-blocking-twins-for-the-shared-git-and-gh-hel and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/176
- 2026-12-05 17:32 dispatcher started reviewer for 455c021
- 2026-12-05 17:33 Reviewed pushBranchAsync, setApprovedLabelAsync, setHoldStateAsync, gitOkAsync, baseBranchAsync, syncBaseFromRemoteAsync, startPointAsync, readViewAsync, rerunFailedAsync, ciEntryAsync against their sync originals: logic and command order identical, callers untouched, no new blocking calls. Ran async-twins.test.ts: 5/5 pass.
- 2026-12-05 17:33 review approved (round 1), merging
- 2026-12-05 17:33 PR https://github.com/assisrafael/agentic-software-factory/pull/176 labeled approved
- 2026-12-05 17:33 PR https://github.com/assisrafael/agentic-software-factory/pull/176 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-05 17:33 merged origin/main and pushed task/ASY-0010-non-blocking-twins-for-the-shared-git-and-gh-hel to PR https://github.com/assisrafael/agentic-software-factory/pull/176; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/sf/src/logline.ts, packages/sf/src/view.ts, packages/sf/src/watch.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-05 17:33 dispatcher started reviewer for 6e75013
- 2026-12-05 17:36 Round 2: the merge from origin/main only brought logline.ts, view.ts, watch.ts, hooks and dist changes; lib.ts, ci.ts and the twins test are the same as round 1. Reread the twins against their sync originals (command order, retry, never-throws): identical. typecheck, lint, format:check, build:check, all 674 tests pass; git status clean.
- 2026-12-05 17:36 review approved (round 1), merging
- 2026-12-05 17:37 PR https://github.com/assisrafael/agentic-software-factory/pull/176 labeled approved
- 2026-12-05 17:37 merged main and pushed task/ASY-0010-non-blocking-twins-for-the-shared-git-and-gh-hel to PR https://github.com/assisrafael/agentic-software-factory/pull/176; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/sf/src/view.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-05 17:37 dispatcher started reviewer for d88afbc
- 2026-12-05 17:40 Round 3: lib.ts, ci.ts and async-twins.test.ts are unchanged since round 2; the merge from main only brought view.ts and its tests. typecheck, lint, all 677 tests and build:check pass; git status clean. No new blocking calls.
- 2026-12-05 17:40 review approved (round 1), merging
- 2026-12-05 17:40 PR https://github.com/assisrafael/agentic-software-factory/pull/176 labeled approved
- 2026-12-05 17:40 PR https://github.com/assisrafael/agentic-software-factory/pull/176 (approved) merged into main on GitHub
- 2026-12-05 17:40 done: PR merged by the dispatcher
- 2026-12-05 17:40 removed worktree <worktree>

## Result

Added async twins beside the sync helpers (callers untouched): lib.ts pushBranchAsync (keeps the pinned --force-with-lease retry), setApprovedLabelAsync (never throws), setHoldStateAsync, gitOkAsync, baseBranchAsync, syncBaseFromRemoteAsync, startPointAsync; ci.ts readViewAsync (same cache), rerunFailedAsync, ciEntryAsync. New test packages/sf/test/async-twins.test.ts runs each sync/async pair against fake git/gh and compares results and command sequences, plus a timer-keeps-firing test inside ciEntryAsync. typecheck, lint, format pass; all tests pass after the commit hook rebuilt dist (the one earlier failure was the stale dist stamp).

## Review

### Round 1 (2026-12-05 17:33) - reviewer run 4e02defd

- **nit** `packages/sf/src/ci.ts:8` Unrelated reformatting of existing code (Failure and Alert types, classifyChecks return, gh wrapper options expanded to multi-line) adds diff noise to a task about twins; revert those hunks.

- **nit** `packages/sf/test/async-twins.test.ts:110` The fake git answers 'ok' to everything, so startPoint/startPointAsync and baseBranchAsync run only one path each (rev-parse values equal, no remote-ahead result). The fetch-failure and 'remote strictly ahead' branches are not compared sync vs async.

**Verdict: approved** (455c021)

### Round 2 (2026-12-05 17:36) - reviewer run fe82927f

- **nit** `packages/sf/src/ci.ts:8` Round 1 nit still open: unrelated reformatting of existing code (Failure and Alert types, classifyChecks return, gh wrapper options) adds diff noise; not blocking.

- **nit** `packages/sf/test/async-twins.test.ts:110` Round 1 nit still open: startPoint/baseBranch fetch-failure and remote-strictly-ahead paths are not compared sync vs async; not blocking.

**Verdict: approved** (6e75013)

### Round 3 (2026-12-05 17:40) - reviewer run 6635a204

- **nit** `packages/sf/src/ci.ts:8` Round 1 nit still open: unrelated reformatting of existing code adds diff noise; not blocking.

- **nit** `packages/sf/test/async-twins.test.ts:110` Round 1 nit still open: startPoint/baseBranch fetch-failure and remote-strictly-ahead paths are not compared sync vs async; not blocking.

**Verdict: approved** (d88afbc)
