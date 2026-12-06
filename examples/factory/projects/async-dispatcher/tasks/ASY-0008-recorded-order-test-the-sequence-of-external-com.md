---
status: done
repo: .
depends_on: [FHD-0046-land-approved-prs-through-an-ordered-queue-one-a]
touches: [packages/sf/test/]
started: 2026-12-05 16:50
updated: 2026-12-05 17:03
branch: task/ASY-0008-recorded-order-test-the-sequence-of-external-com
base_sha: f492fb35baa8bf6584570aea4e5a5df92d1c83f4
pr: https://github.com/assisrafael/agentic-software-factory/pull/173
ci_seen: f2d423c50e4e2f20c3cac17c36b0da4b55ef8186
ci_state: green
review_verdict: approved
reviewed_sha: cc4b900abef4fa8f3fe0bb4fd418172f946da8ed
done_via: merged_by_dispatcher
---

# Recorded-order test: the sequence of external commands a pass runs

## Goal
Before any command is made non-blocking, a test records which external commands the dispatcher runs, and in which order, for typical situations, so later steps are proven to change timing only.

## Details
The test runs the dispatcher's pass against fake git and gh programs that log every call, for: a task with an open PR waiting on CI, an approved PR that lands, an approved PR behind in its repo's queue, a PR with a conflict that is synced and handed to a resolver, a task whose CI is red and is sent back, and a task whose branch needs a push. The recorded sequences are stored as expected files and compared exactly. Out of scope: any change to engine behaviour.

## Acceptance criteria
Running the test on the current code passes for every listed situation. Changing the order of two commands in the pass makes the test fail and shows both sequences. The test needs no network and uses only a temporary folder.

## Log

- 2026-12-05 16:50 dispatcher started builder in <worktree>
- 2026-12-05 16:58 decision: Fake git is a logging wrapper that runs the real git (so worktrees, merges and pushes really happen); fake gh answers a canned PR view. Paths and 40-hex ids are normalised; UPDATE_RECORDED=1 regenerates the expected files.
- 2026-12-05 16:58 dispatcher pushed task/ASY-0008-recorded-order-test-the-sequence-of-external-com and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/173
- 2026-12-05 17:00 dispatcher started reviewer for f2d423c
- 2026-12-05 17:00 Ran the new test file on the tip: 6/6 pass; the failure output prints expected and actual sequences. No engine changes; diff is test + expected files only (no new blocking engine calls). Acceptance criteria met.
- 2026-12-05 17:00 review approved (round 1), merging
- 2026-12-05 17:00 PR https://github.com/assisrafael/agentic-software-factory/pull/173 labeled approved
- 2026-12-05 17:00 merged main cleanly and pushed task/ASY-0008-recorded-order-test-the-sequence-of-external-com to PR https://github.com/assisrafael/agentic-software-factory/pull/173; no file changed on both sides, so the approval carries over
- 2026-12-05 17:03 PR https://github.com/assisrafael/agentic-software-factory/pull/173 (approved) merged into main on GitHub
- 2026-12-05 17:03 done: PR merged by the dispatcher
- 2026-12-05 17:03 removed worktree <worktree>

## Result

Added packages/sf/test/recorded-order.test.ts and six expected files in test/recorded-order/ (ci-pending, approved-lands, approved-queued-behind, conflict-synced-to-resolver, ci-red-sent-back, branch-needs-push). Each runs a real pass in a temp folder with PATH wrappers for git/gh that log every call; sequences compared exactly, and a mismatch prints expected and actual. Deterministic over repeat runs; a deliberate reorder/extra call in merge.ts made it fail with both sequences. No engine changes. pnpm typecheck, lint, format:check and test (658 pass) are green.

## Review

### Round 1 (2026-12-05 17:00) - reviewer run ba7faef0

- **nit** `packages/sf/test/recorded-order.test.ts:49` Expected files depend on a global counter (repo/task numbering r1..r6, P-0001..P-0007 baked into the .txt files), so a scenario only passes when all run in file order. Reproduced: 'node --test --test-name-pattern=ci-red test/recorded-order.test.ts' fails on ci-red-sent-back (expected r5/P-0006, actual r1/P-0001); adding or reordering a scenario also invalidates every later expected file. Use a per-scenario name/folder (e.g. repo and task ids derived from the scenario name) so each scenario is independent.

- **nit** `packages/sf/test/recorded-order.test.ts:13` The mkdtemp folder is never removed (no after() hook / rmSync), so every run leaves an sf-rec-* folder with repos and worktrees in the OS tmp dir. Add cleanup in an after() hook.

**Verdict: approved** (f2d423c)
