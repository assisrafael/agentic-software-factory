---
status: done
repo: .
depends_on: [SF-0012]
touches: [packages/sf/src/view.mjs, packages/sf/src/view.ts, packages/sf/src/watch.mjs, packages/sf/src/watch.ts, packages/sf/hooks/register.tsx, packages/sf/types/index.d.ts]
started: 2026-12-02 17:28
updated: 2026-12-02 17:48
pr: https://github.com/assisrafael/agentic-software-factory/pull/28
branch: task/SF-0037-project-complete-hint
base_sha: c616cff85737459f4f14449afaab045daf626a34
review_verdict: approved
reviewed_sha: 0b11c23f4f4f2d28b4591b7877df5538bc79aec6
conflict_round: 1
---

# Flag a project whose tasks are all done

## Goal
A project that is `active` with every task `done` (and at least one task) shows up in the view's `attention` list as ready to close, in both the sidebar and `watch`.

## Details
Retro: NOTE and TODO sat finished for 1h41m and about 3.5 hours before anyone closed them, because nothing prompts for it. Add to `buildView` an attention line such as `NOTE complete: close it with /sf:project:done NOTE`, shown by the sidebar and by `watch.mjs` like the other attention lines. Do not close projects automatically.

## Acceptance criteria
- A fixture factory with one active project whose tasks are all done produces the attention line; a project with a todo, doing, review or blocked task, a paused or draft project, and a project with no tasks produce none.
- The sidebar and `watch.mjs` show it with no layout change when there is no such project.
- `pnpm typecheck`, `pnpm test` and `pnpm build` pass; `dist/` is committed.

<!-- Everything below is written by agents -->

## Log
- 2026-12-02 17:40 builder: PR #28 opened; cancelled tasks are ignored when judging a project complete; only view.mjs changed (no view.ts/watch.ts/register.tsx change needed)
- 2026-12-02 17:28 dispatcher started builder in <worktree>
- 2026-12-02 17:29 dispatcher started reviewer for 309c21d
- 2026-12-02 17:30 review approved (round 1), waiting for your merge
- 2026-12-02 17:30 PR https://github.com/assisrafael/agentic-software-factory/pull/28 labeled approved
- 2026-12-02 17:30 PR https://github.com/assisrafael/agentic-software-factory/pull/28 has merge conflicts with main (GitHub says CONFLICTING); merging origin/main into the branch
- 2026-12-02 17:30 merging the base branch conflicted in packages/sf/dist/view.mjs, packages/sf/dist/watch.mjs, packages/sf/src/view.mjs, packages/sf/test/view.test.ts; started a resolver (round 1 of 5)
- 2026-12-02 17:45 resolver: merged main (view.mjs became view.ts there): re-applied the complete-project attention line in src/view.ts, kept main's view.test.ts and appended this task's test (using buildView(Date.now())), dropped src/view.mjs, regenerated dist with `pnpm build`; typecheck, lint, format and 116 tests pass.
- 2026-12-02 17:31 conflicts resolved at 0b11c23; the new tip gets a new review
- 2026-12-02 17:31 pushed task/SF-0037-project-complete-hint to PR https://github.com/assisrafael/agentic-software-factory/pull/28
- 2026-12-02 17:31 dispatcher started reviewer for 0b11c23
- 2026-12-02 17:32 review approved (round 1), waiting for your merge
- 2026-12-02 17:32 PR https://github.com/assisrafael/agentic-software-factory/pull/28 labeled approved
- 2026-12-02 17:47 resolve requested by hand: merged origin/main cleanly into the branch (016becf); the new tip gets a new review
- 2026-12-02 17:47 pushed task/SF-0037-project-complete-hint; the approved label is off until the new tip is approved
- 2026-12-02 17:48 PR merged, but the local base branch could not be updated: Command failed: git -C . merge --ff-only origin/main
- 2026-12-02 17:48 done: PR merged
- 2026-12-02 17:48 removed worktree <worktree>

## Result
An active project whose tasks are all done (cancelled ones ignored, at least one task) now adds `<name> complete: close it with /sf:project:done <ID>` to the attention list. Test: test/view.test.ts.
## Review

### Round 1 (2026-12-02 17:29) - approved
- Checks: `pnpm typecheck`, `pnpm test` (97 pass, 0 fail) and `pnpm build:check` (dist matches the build) all pass.
- Acceptance: the attention line is added in `packages/sf/src/view.mjs:164-167` for active projects with at least one non-cancelled task and all of them done. The test covers todo, doing, review, blocked, paused, draft and empty projects, plus a project with a cancelled task. No attention line is added when no project qualifies, so the layout is unchanged, and `watch.mjs` picks the line up via the shared view (dist updated).
- nit: `packages/sf/test/view.test.ts:7` sets `FACTORY_CONTROL` at module level and never cleans up the temp dir. Harmless.
- nit: the task's `touches` lists files that were not changed, and the Log entry says 17:40 although the task started at 17:28. Cosmetic.

### Round 1 (2026-12-02 17:31) - approved
- Checks at 0b11c23: `pnpm typecheck`, `pnpm lint`, `pnpm test` (116 pass, 0 fail) and `pnpm build:check` (dist matches the build) all pass.
- Acceptance: `packages/sf/src/view.ts` adds `<name> complete: close it with /sf:project:done <ID>` for an active project with `counts.total > 0` and all done. The test in `test/view.test.ts` covers the non-qualifying cases. No line is added otherwise, so no layout change; sidebar and `watch` share the view; `dist/` is committed and current.
- nit: `touches` still lists `view.mjs`/`watch.mjs`/`register.tsx`/`types/index.d.ts`, but only `view.ts` changed. Cosmetic.
- nit: the diff against the old base is large (main merged in); the task's own change is confined to `view.ts`, its test and `dist/`.
