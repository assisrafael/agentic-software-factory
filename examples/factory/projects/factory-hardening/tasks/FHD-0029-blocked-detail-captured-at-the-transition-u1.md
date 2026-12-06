---
status: done
repo: .
depends_on: [FHD-0008, FHD-0009, FHD-0010, FHD-0011, FHD-0012, FHD-0013, FHD-0014, FHD-0015]
touches: [packages/sf/src/view.ts, packages/sf/src/lib.ts, packages/sf/src/pass.ts, packages/core/src/tasks/fields.ts, packages/sf/hooks/register.tsx, packages/sf/test/, docs/FIELDS.md]
started: 2026-12-05 01:43
updated: 2026-12-05 01:53
branch: task/FHD-0029-blocked-detail-captured-at-the-transition-u1
base_sha: 2da4ed11f92182768169d003a0dfab276f2b2d50
pr: https://github.com/assisrafael/agentic-software-factory/pull/145
ci_seen: ee022f1aa9003a9bf3a121f0cdab6325305be84b
ci_state: green
review_verdict: approved
reviewed_sha: ee022f1aa9003a9bf3a121f0cdab6325305be84b
rework_round: 1
rework_reason: review
conflict_round: 1
done_via: merged_by_dispatcher
---

# blocked_detail captured at the transition (U1)

## Goal
NEEDS YOU and blocked rows show the reason the task was blocked, not the last Log line. Finding U1.

## Details
`view.json` today: `GOV-0010 ... blocked (builder_failed): journal: dropped 4 entries (finding from run 5503260d...)` (`view.ts:253,316`). Store `blocked_detail` (first line of the detail, redacted and capped) in the frontmatter at the moment the engine sets `blocked` (every place that sets `blocked_reason`), register the field in `core/src/tasks/fields.ts` (and its doc), clear it when the task leaves `blocked` (also in `task retry`). NEEDS YOU, the sidebar rows, `status` and `task show` use it, falling back to the old logic for older tasks.

## Acceptance criteria
- Tests: each blocking path stores a detail; after later Log lines the view still shows the reason; clearing on retry.
- All repo checks pass.

## Log

- 2026-12-05 01:30 dispatcher started builder in <worktree>
- 2026-12-05 01:40 decision: blockedDetail lives in journal.ts (re-exported by lib.ts) to avoid a lib<->journal import cycle; cap is 200 chars, first line, redacted
- 2026-12-05 01:41 dispatcher pushed task/FHD-0029-blocked-detail-captured-at-the-transition-u1 and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/145
- 2026-12-05 01:42 dispatcher started reviewer for e7ee7c6
- 2026-12-05 01:43 review requested changes, sent back for rework round 1 of 2
- 2026-12-05 01:43 dispatcher started builder in <worktree>
- 2026-12-05 01:47 dispatcher started reviewer for b898fb2
- 2026-12-05 01:47 review approved (round 2), merging
- 2026-12-05 01:47 PR https://github.com/assisrafael/agentic-software-factory/pull/145 labeled approved
- 2026-12-05 01:47 PR https://github.com/assisrafael/agentic-software-factory/pull/145 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-05 01:47 merging the base branch conflicted in packages/sf/dist/.src-hash; started a resolver (round 1 of 5)
- 2026-12-05 01:50 Only packages/sf/dist/.src-hash conflicted (generated): took ours, ran pnpm build, staged dist. Typecheck, lint, 617 tests pass.
- 2026-12-05 01:50 conflicts resolved at ee022f1; the new tip gets a new review
- 2026-12-05 01:50 pushed task/FHD-0029-blocked-detail-captured-at-the-transition-u1 to PR https://github.com/assisrafael/agentic-software-factory/pull/145
- 2026-12-05 01:50 pushed task/FHD-0029-blocked-detail-captured-at-the-transition-u1: GitHub had b898fb2, the tip is ee022f1
- 2026-12-05 01:52 dispatcher started reviewer for ee022f1
- 2026-12-05 01:52 Round 3 reviews the new tip ee022f1, a merge of origin/main (transcripts, #146) into b898fb2 that touched only generated dist/ conflicts. The branch's own changes are unchanged from the round 2 approval. All 18 'status: blocked' writes in src store blocked_detail, the field is registered in core fields.ts and docs/FIELDS.md, and setFields and RETRY_CLEARED clear it. view, status and task show prefer it and fall back to the last Log line. The taskshow.ts merge keeps both the blocked_detail and the transcripts changes. git status is clean.
- 2026-12-05 01:52 review approved (round 2), merging
- 2026-12-05 01:52 PR https://github.com/assisrafael/agentic-software-factory/pull/145 labeled approved
- 2026-12-05 01:53 PR https://github.com/assisrafael/agentic-software-factory/pull/145 (approved) merged into main on GitHub
- 2026-12-05 01:53 done: PR merged by the dispatcher
- 2026-12-05 01:53 removed worktree <worktree>

## Result

Rework round 1: added the missing tests (test-only commit b898fb2). view.test.ts: blocked_detail wins in info/last after later Log lines, and a task without it falls back to the last Log line. status.test.ts: statusRows/formatRow prefer blocked_detail. task-show.test.ts: showTask blocked_log prefers blocked_detail. projects.test.ts: retryTask clears blocked_detail. The pass.ts 'const why' alias nit is skipped because it is optional. Full suite: 459 pass, 0 fail.

## Review

### Round 1 (2026-12-05 01:43) - reviewer run b7b69314

- **must-fix** `packages/sf/test/blocked-reason.test.ts:63` Acceptance criteria ask for tests that 'after later Log lines the view still shows the reason' and 'clearing on retry'. Neither is covered: the new test only checks the frontmatter after setFields/appendLog and never calls buildView, statusRows or showTask, and nothing in the diff touches retryTask/retryAll (projects.test.ts is unchanged, so the new 'blocked_detail' entry in RETRY_CLEARED is untested). The view/status/task show preference and the fallback to the last Log line for older tasks (no blocked_detail) are also untested. Add: a blocked task with blocked_detail plus a later Log line whose view info/last, status detail and task show blocked_log use the detail; one without blocked_detail falling back to the Log line; and a retryTask assertion that blocked_detail is removed.

- **nit** `packages/sf/src/pass.ts:287` 'const why = repoErr;' is a pointless alias; use repoErr directly.

- **nit** `packages/sf/src/lib.ts:235` setFields now reads the file on every non-blocked status change whenever either field is absent from the patch (previously only when blocked_reason was absent): same cost class, just noting the extra read is unconditional for the common case; fine to leave.

- **info** Source changes otherwise look complete: every 'status: blocked' write in builder, reviewer, merge, pass, feedback and journal stores blockedDetail (first line, redacted, 200-char cap), field is registered in core fields.ts and docs/FIELDS.md, setFields and RETRY_CLEARED clear it, view/status/taskshow prefer it with fallback. dist/ changes are the commit hook's rebuild.

**Verdict: changes_requested** (e7ee7c6)

### Round 2 (2026-12-05 01:47) - reviewer run 99bed73d

- **info** Round 1 must-fix resolved: tests now cover blocked_detail winning over later Log lines in view (info/last), statusRows/formatRow and showTask blocked_log, the fallback to the last Log line, and retryTask clearing blocked_detail. The 34 targeted tests pass locally; git status clean.

- **nit** `packages/sf/src/pass.ts:287` Optional: 'const why = repoErr;' alias from round 1 left as is; harmless.

**Verdict: approved** (b898fb2)

### Round 3 (2026-12-05 01:52) - reviewer run af327b1c

**Verdict: approved** (ee022f1)
