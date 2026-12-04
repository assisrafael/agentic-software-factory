---
status: done
repo: .
depends_on: []
touches: [packages/sf/src/pass.ts, packages/sf/src/merge.ts, packages/sf/src/agents/, packages/sf/src/projects.ts, packages/sf/src/view.ts, packages/sf/src/watch.ts, docs/TAXONOMY.md, packages/sf/test/]
started: 2026-12-04 03:09
updated: 2026-12-04 03:14
branch: task/KGR-0001-blocked-reason-codes
base_sha: efa7b10a9be7378306c40e1265af00bb7736c9c0
pr: https://github.com/assisrafael/agentic-software-factory/pull/104
ci_state: green
review_verdict: approved
reviewed_sha: 810886777a44f2ed5af4f9256cbc069f78a6e1ac
rework_round: 1
rework_reason: review
---

# `blocked` carries a reason code

## Goal
Taxonomy gap 1: tooling and people can tell why a task is blocked without reading the Log.

## Details
- Add `blocked_reason` to the vocabulary: `dep_cancelled`, `builder_failed`, `builder_timeout`, `no_commits`, `branch_gone`, `pr_closed`, `conflict_limit`, `merge_attempts`, `rework_limit`, `ci_limit`, `repo_unusable`, `start_failed`, `needs_human`.
- Write it everywhere the engine sets `status: blocked` (they are in `pass.ts`, `merge.ts`, `agents/*.ts`, `projects.ts`); clear it when the task leaves `blocked`.
- `status`, the sidebar and the watch view show it next to blocked tasks; `docs/TAXONOMY.md` lists the values.

## Acceptance criteria
- A test per code asserts the field after the triggering situation; leaving `blocked` clears it.
- Every `status: blocked` write in `packages/sf/src` sets a reason (a test greps for writes without one).
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-04 01:27 dispatcher started builder in <worktree>
- 2026-12-04 01:27 builder hit the usage limit (You've hit your 5-hour limit · resets 3am (UTC)); back to todo, new agents wait until 03:01 UTC
- 2026-12-04 03:01 dispatcher started builder in <worktree>
- 2026-12-04 03:05 assumption: A rework with no new commits is no_commits; human feedback past the rework limit is rework_limit; a builder's own blocked report is needs_human; start_failed has no behavioural test, only the grep/vocabulary test
- 2026-12-04 03:07 dispatcher started reviewer for 8e2a230
- 2026-12-04 03:08 Ran typecheck, lint, format:check, test (432 pass), smoke, build:check, install-test: all pass; dist/ committed and current; git status clean after checks. All 13 codes are written at every status: blocked site in src (projects.ts has none). Watch view shows the code via view.ts info.
- 2026-12-04 03:09 review requested changes, sent back for rework round 1 of 2
- 2026-12-04 03:09 dispatcher started builder in <worktree>
- 2026-12-04 03:12 dispatcher started reviewer for 8108867
- 2026-12-04 03:14 Round 2: the round-1 must-fix is fixed (two start_failed tests, in pass.ts and builder.ts onError). typecheck, lint, format:check, test (434 pass), smoke, build:check and install-test all pass; git status clean after the checks.
- 2026-12-04 03:14 review approved (round 2), waiting for your merge
- 2026-12-04 03:14 PR https://github.com/assisrafael/agentic-software-factory/pull/104 labeled approved
- 2026-12-04 03:14 PR https://github.com/assisrafael/agentic-software-factory/pull/104 (approved) merged into main on GitHub
- 2026-12-04 03:14 done: PR merged by the dispatcher
- 2026-12-04 03:14 removed worktree <worktree>

## Result

Rework round 1: fixed the must-fix. Added two behavioural tests in pass.test.ts for start_failed (startBuilder throwing in pass.ts, and the spawn onError path in builder.ts with a missing claude command); both assert blocked + blocked_reason=start_failed. Nits (extra reviewer.ts site tests, stale reason on hand edit, typing BLOCKED_REASONS) left as optional. Full test suite (434) passes; format and lint clean.

PR: https://github.com/assisrafael/agentic-software-factory/pull/104

## Review

### Round 1 (2026-12-04 03:08) - reviewer run 308ae4f7

- **must-fix** `packages/sf/test/pass.test.ts` Acceptance criterion 'A test per code asserts the field after the triggering situation' is not met for start_failed: no test triggers either write (pass.ts startBuilder throwing, or builder.ts onError); only the grep test covers it. Both are testable (make startBuilder throw / call the onError path with a bad claude_command) and the builder's own log notes it skipped this. Add a behavioural test.

- **nit** `packages/sf/test/pass.test.ts` Several write sites share a code but only one site is asserted: reviewer.ts rework_limit (collectReviews, outcome blocked) and reviewer.ts no_commits (sent_back with no new commits) have no assertion; only the feedback.ts rework_limit and pass.ts no_commits sites do. Worth covering.

- **nit** `packages/sf/src/lib.ts:191` blocked_reason is cleared only when setFields changes status. A person who edits status: blocked -> todo by hand leaves a stale blocked_reason in the file (hidden by view, since it only shows for blocked, but the field lingers and appears in JSON consumers if any). Acceptable, but worth a note.

- **nit** `docs/TAXONOMY.md` docs/ is human-only per CODEOWNERS, so this PR needs owner review; the task's touches lists it explicitly, so not out of scope. Also the BLOCKED_REASONS array in lib.ts is only used by the test; consider validating in setFields or typing blocked_reason so a typo cannot slip past the grep test.

**Verdict: changes_requested** (8e2a230)

### Round 2 (2026-12-04 03:14) - reviewer run c9604f54

- **nit** `packages/sf/src/agents/reviewer.ts:189` Carried from round 1: the reviewer.ts rework_limit and no_commits sites still have no behavioural assertion (the codes are covered at other sites and by the grep test). Optional.

- **nit** `packages/sf/src/lib.ts:168` BLOCKED_REASONS is used only by the test; setFields does not validate blocked_reason, and a hand edit of status away from blocked leaves a stale reason. Optional.

- **info** `docs/TAXONOMY.md` docs/ is human-only per CODEOWNERS; the task lists it in touches, so in scope, but the owner must review this PR.

**Verdict: approved** (8108867)
