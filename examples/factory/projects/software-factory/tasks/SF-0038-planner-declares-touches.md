---
status: done
repo: /root/workspace
depends_on: [SF-0009]
touches: [packages/sf/src/agents/planner.mjs, packages/sf/src/agents/planner.ts]
started: 2026-12-02 11:17
updated: 2026-12-02 11:20
pr: https://github.com/assisrafael/agentic-software-factory/pull/15
branch: task/SF-0038-planner-declares-touches
worktree: /root/.worktrees/SF-0038-planner-declares-touches
base_sha: 807fd17aba8a2a57162ea904fc7aa7b9c896f515
review_verdict: approved
reviewed_sha: 26d6ddecbb64d9edf5aa45d00ee4f5e37388d7aa
conflict_round: 1
---

# Planner declares touches for shared files

## Goal
The planner's prompt makes it declare `touches` for tasks that edit files other tasks also edit, so the dispatcher serializes only those tasks.

## Details
Retro: the NOTE plan left `touches` off tasks that shared `package.json` and a types file, so the dispatcher logged 107 `held, overlaps` lines and some tasks queued for over an hour. The planner prompt already asks for `touches` on shared files; make the rule explicit and checkable: list the files that usually collide (`package.json`, the lockfile, shared type or index files, the app shell) and require `touches` on every task that edits one. Also tell the planner to prefer splitting work so independent tasks own separate files. This is a deliberate change of planner behavior (see milestone 10 of the plan).

## Acceptance criteria
- A test of the prompt builder shows the shared-file rule and the list of usual collision files in the prompt.
- No other part of the prompt changes.
- `pnpm typecheck`, `pnpm test` and `pnpm build` pass; `dist/` is committed.

<!-- Everything below is written by agents -->

## Log
- 2026-12-02 11:17 dispatcher started builder in /root/.worktrees/SF-0038-planner-declares-touches

- 2026-12-02 11:40 assumption: planner is still planner.mjs (no planner.ts), so edited that
- 2026-12-02 11:40 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/15
- 2026-12-02 11:17 dispatcher started reviewer for 3776fd0
- 2026-12-02 11:18 review approved (round 1), waiting for your merge
- 2026-12-02 11:18 PR https://github.com/assisrafael/agentic-software-factory/pull/15 labeled approved
- 2026-12-02 11:18 PR https://github.com/assisrafael/agentic-software-factory/pull/15 has merge conflicts with main (GitHub says CONFLICTING); merging origin/main into the branch
- 2026-12-02 11:18 merging the base branch conflicted in packages/sf/dist/planner.mjs, packages/sf/src/agents/planner.ts; started a resolver (round 1 of 5)
- 2026-12-02 11:19 conflicts resolved at 26d6dde; the new tip gets a new review
- 2026-12-02 11:19 pushed task/SF-0038-planner-declares-touches to PR https://github.com/assisrafael/agentic-software-factory/pull/15
- 2026-12-02 11:19 dispatcher started reviewer for 26d6dde
- 2026-12-02 11:19 review approved (round 1), waiting for your merge
- 2026-12-02 11:19 PR https://github.com/assisrafael/agentic-software-factory/pull/15 labeled approved
- 2026-12-02 11:20 PR merged, but the local base branch could not be updated: Command failed: git -C /root/workspace merge --ff-only origin/main
- 2026-12-02 11:20 done: PR merged
- 2026-12-02 11:20 removed worktree /root/.worktrees/SF-0038-planner-declares-touches

## Result
Planner prompt lists the usual collision files and requires `touches` on tasks editing them; prefer-split line added; test in packages/sf/test/planner.test.ts; dist rebuilt.

## Review
### Round 1 (2026-12-02 11:17) - approved
- Checks: `pnpm typecheck`, `pnpm test` (52 pass, 0 fail) and `pnpm build` pass; rebuilding leaves `git status` clean, so `dist/` is committed and current.
- Acceptance criteria met: `packages/sf/test/planner.test.ts` asserts the MUST-list rule, the four collision-file categories and the prefer-split line; the existing `touches` line is unchanged.
- nit: `packages/sf/dist/dispatch.mjs`, `view.mjs`, `watch.mjs` carry unrelated changes (pr-state / conflict display from d444d03). `dist/` was stale on main and the rebuild picked it up. It matches `src/`, so harmless, but mention it in the PR.
- nit: `packages/sf/src/agents/planner.mjs:28` exports `SHARED_FILES` only so the test could use it; the test does not import it. Could be unexported.
- nit: `touches` in the task frontmatter names a nonexistent `planner.ts`; the builder logged the assumption.
- 2026-12-02T11:18:48Z conflict resolver: merged main; planner.ts keeps SHARED_FILES rule + exported typed plannerPrompt, dist/planner.mjs rebuilt, planner.test.ts now imports planner.ts; tests and typecheck pass.

### Round 1 (2026-12-02 11:19) - approved
- Reviewed tip 26d6dde (after the conflict merge). `pnpm typecheck`, `pnpm test` (68 pass, 0 fail) and `pnpm build` pass; rebuild leaves `git status` clean, so `dist/` is committed and current.
- Acceptance met: `packages/sf/test/planner.test.ts` asserts the MUST rule, the collision-file list and the prefer-split line against `plannerPrompt` in `planner.ts`; the pre-existing prompt lines (README read, format, `touches` rule) are unchanged.
- nit: `packages/sf/src/agents/planner.ts` exports `SHARED_FILES` but the test does not use it; could be unexported.
- nit: the diff from base also contains the SF-0009/SF-0010 TypeScript conversions and unrelated dist changes merged from main; harmless, but the PR will look larger than the task.
