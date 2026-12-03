---
status: done
pr: https://github.com/assisrafael/agentic-software-factory/pull/34
repo: .
depends_on: [SF-0014]
touches: [packages/sf/src/agents/builder.ts, packages/sf/src/agents/planner.ts, packages/sf/src/pass.ts, packages/sf/src/overlap.ts]
started: 2026-12-02 20:11
updated: 2026-12-02 23:54
branch: task/SF-0015-engine-repo-resolution
base_sha: c616cff85737459f4f14449afaab045daf626a34
review_verdict: approved
reviewed_sha: 64d31619e3824c9092e336473a870ca8a5f57a91
conflict_round: 1
---

# Engine: use repo resolution, block tasks with a missing repo

## Goal
Builders, scouts, reviewers, the planner and the overlap check use resolved repo paths, and a missing repo blocks the task clearly.

## Details
Everywhere the engine reads `t.fm.repo` as a path, resolve it with core's `resolveRepo`. A task whose repo does not exist is set `blocked` with a Log line naming the reference, the path looked at and how to fix it (clone into `.repos/`). The engine never clones at run time (check there is no clone code). The planner's allowed directories use resolved repos from `repos:`. Absolute paths keep working. Tests: a task with a missing repo becomes blocked; a name resolves under `.repos/`.

## Acceptance criteria
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.
- A dry-run against a task with `repo: nonexistent` reports it blocked with the message.

## Log

- 2026-12-02 17:48 dispatcher started builder in <worktree>
- 2026-12-02 17:49 builder hit the usage limit (You've hit your 5-hour limit · resets 8:10pm (UTC)); back to todo, new agents wait until 20:11 UTC
- 2026-12-02 20:11 dispatcher started builder in <worktree>
- 2026-12-02 20:30 assumption: bare relative names in the planner's `repos:` now resolve under `.repos/`; WORKSPACE is not added to the planner's allowed dirs
- 2026-12-02 20:30 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/34; typecheck, test (133), lint, build pass; dry-run with `repo: nonexistent` reports it blocked
- 2026-12-02 20:12 dispatcher started reviewer for 370cec3
- 2026-12-02 20:12 review approved (round 1), waiting for your merge
- 2026-12-02 20:12 PR https://github.com/assisrafael/agentic-software-factory/pull/34 labeled approved
- 2026-12-02 23:51 PR https://github.com/assisrafael/agentic-software-factory/pull/34 has merge conflicts with main (GitHub says CONFLICTING); merging origin/main into the branch
- 2026-12-02 23:51 merging the base branch conflicted in packages/sf/dist/builder.mjs, packages/sf/dist/dispatch.mjs, packages/sf/dist/metrics.mjs, packages/sf/dist/planner.mjs, packages/sf/dist/resolver.mjs, packages/sf/dist/reviewer.mjs, packages/sf/dist/scout.mjs, packages/sf/dist/view.mjs, packages/sf/dist/watch.mjs, packages/sf/src/lib.ts; started a resolver (round 1 of 5)
- 2026-12-03 resolver: lib.ts keeps both imports (resolveRepo, locate) and takes main's `locate()` for ROOT/WORKSPACE/CONTROL, with WORKSPACE falling back to the factory's parent when locate finds none (type fix); dist/*.mjs regenerated with `pnpm build`, not hand-merged; typecheck, lint, format and tests (139) pass
- 2026-12-02 23:51 conflicts resolved at 64d3161; the new tip gets a new review
- 2026-12-02 23:51 pushed task/SF-0015-engine-repo-resolution to PR https://github.com/assisrafael/agentic-software-factory/pull/34
- 2026-12-02 23:52 dispatcher started reviewer for 64d3161
- 2026-12-02 23:52 review approved (round 1), waiting for your merge
- 2026-12-02 23:52 PR https://github.com/assisrafael/agentic-software-factory/pull/34 labeled approved
- 2026-12-02 23:54 done: PR merged
- 2026-12-02 23:54 removed worktree <worktree>

## Review

### Round 1 (2026-12-02 20:12) - approved
Reviewed the task's own commit (`git diff c616cff..HEAD` also shows earlier main commits, because the base_sha is behind; the change is `HEAD~1..HEAD`).
- Checks: `pnpm typecheck`, `pnpm test` (133 pass, 0 fail), `pnpm lint`, `pnpm build:check` (dist up to date) all pass; no stray files left.
- Acceptance: a todo task with `repo: nonexistent` becomes blocked with a Log line naming the reference, the path looked at and the `.repos/` clone fix (tested in `human.test.ts`); names resolve under `.repos/` (`lib.test.ts`); no clone code added.
- nit: `packages/sf/src/lib.ts` `repoOf` falls back to the raw reference when unresolvable, so `repoOf(t) as string` casts in `reviewer.ts`, `overlap.ts` and `pass.ts` are safe only because those paths come after `t.fm.repo` is checked; fine, but a non-null return type would drop the casts.
- nit: `packages/sf/test/human.test.ts` adds `fs.mkdirSync(root/.git)` to the shared fixture so the workspace looks valid; a comment would explain why.

### Round 1 (2026-12-02 23:52) - approved
Reviewed the merge tip 64d3161 (the new work since the approved 370cec3 is the merge of main plus the `lib.ts` change to `locate()`).
- Checks: `pnpm typecheck`, `pnpm test` (139 pass, 0 fail), `pnpm lint`, `pnpm format:check`, `pnpm build:check` (dist matches source) all pass; `git status` clean.
- Acceptance: missing repo blocks the task with a Log line (tested in `human.test.ts`); names resolve under `.repos/` (`lib.test.ts`); no clone code in `packages/sf/src`; dist committed.
- `lib.ts` now takes ROOT/WORKSPACE/CONTROL from core's `locate()`, with WORKSPACE falling back to the factory's parent; this matches main's intent and removes duplicated logic.
- nit: `repoOf` in `packages/sf/src/lib.ts` returns the raw reference when unresolvable, so `as string` casts remain in `reviewer.ts`, `overlap.ts`, `pass.ts` (carried from the earlier round).
- nit: `packages/sf/test/human.test.ts` creates `root/.git` in the shared fixture without a comment explaining why.
