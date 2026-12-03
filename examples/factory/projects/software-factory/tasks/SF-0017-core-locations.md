---
status: done
repo: .
depends_on: [SF-0013]
touches: [packages/core/src/, packages/sf/src/lib.ts]
started: 2026-12-02 17:48
updated: 2026-12-02 23:49
pr: https://github.com/assisrafael/agentic-software-factory/pull/32
branch: task/SF-0017-core-locations
base_sha: c616cff85737459f4f14449afaab045daf626a34
review_verdict: approved
reviewed_sha: 1b7e4e5e3699d67316baad875dc70087f6cb42da
conflict_round: 1
---

# Core: locate the workspace, plugin root and factory folder

## Goal
One tested function finds the plugin root, the workspace root and the factory folder.

## Details
Factory folder: `$FACTORY_CONTROL`, else the current folder when it has `config.yml` and `projects/`, else the monorepo's `examples/factory/` (keep that order and behavior). Workspace root: the folder holding `.repos/` (from the factory folder's parent chain, or `$FACTORY_WORKSPACE`). Plugin root: `$CLAUDE_PLUGIN_ROOT`, else derived from the bundle's own location. Replace the equivalents in `lib.ts`. Tests with temp folders for each branch.

## Acceptance criteria
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.
- Running the built dispatcher from an empty folder with `FACTORY_CONTROL` set uses that folder.

## Log

- 2026-12-02 17:48 dispatcher started builder in <worktree>
- 2026-12-02 18:05 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/32 (typecheck, test 102/102, build pass; dist committed)
- 2026-12-02 18:05 assumption: kept the sibling `factory-control/` step in the factory order; plugin root honors $CLAUDE_PLUGIN_ROOT; workspace null when no `.repos/` found
- 2026-12-02 17:49 dispatcher started reviewer for 909e2eb
- 2026-12-02 17:49 reviewer hit the usage limit (You've hit your 5-hour limit · resets 8:10pm (UTC)); new agents wait until 20:11 UTC
- 2026-12-02 20:11 dispatcher started reviewer for 909e2eb
- 2026-12-02 20:11 review approved (round 1), waiting for your merge
- 2026-12-02 20:11 PR https://github.com/assisrafael/agentic-software-factory/pull/32 labeled approved
- 2026-12-02 20:11 PR https://github.com/assisrafael/agentic-software-factory/pull/32 has merge conflicts with main (GitHub says CONFLICTING); merging origin/main into the branch
- 2026-12-02 20:11 merging the base branch conflicted in packages/core/src/index.ts, packages/sf/dist/builder.mjs, packages/sf/dist/dispatch.mjs, packages/sf/dist/planner.mjs, packages/sf/dist/resolver.mjs, packages/sf/dist/reviewer.mjs, packages/sf/dist/scout.mjs, packages/sf/dist/view.mjs, packages/sf/dist/watch.mjs, packages/sf/src/lib.ts; started a resolver (round 1 of 5)
- 2026-12-02 20:12 conflicts resolved at 1b7e4e5; the new tip gets a new review
- 2026-12-02 20:12 pushed task/SF-0017-core-locations to PR https://github.com/assisrafael/agentic-software-factory/pull/32
- 2026-12-02 20:12 dispatcher started reviewer for 1b7e4e5
- 2026-12-02 20:13 review approved (round 1), waiting for your merge
- 2026-12-02 20:13 PR https://github.com/assisrafael/agentic-software-factory/pull/32 labeled approved
- 2026-12-02 23:49 PR merged, but the local base branch could not be updated: Command failed: git -C . merge --ff-only origin/main
- 2026-12-02 23:49 done: PR merged
- 2026-12-02 23:49 removed worktree <worktree>

## Review

### Round 1 (2026-12-02 20:11) - approved
Checks: `pnpm typecheck` clean, `pnpm test` 102/102 pass, `pnpm build` leaves `git status` clean (dist is current). Running `dist/dispatch.mjs status` from an empty folder with `FACTORY_CONTROL` set to it works without error and writes nothing.
- nit: `packages/core/src/locations/index.ts:31` - the factory order includes the sibling `factory-control/` step, which the task text omits. Matches the old `lib.ts` behavior, documented in the log; fine.
- nit: `packages/sf/src/lib.ts:27` - `WORKSPACE` is exported but nothing uses it yet; acceptable as groundwork.
- nit: `packages/sf/src/errorlog.ts:19` - the `config.yml || FACTORY_CONTROL` fallback test is subtle; a short comment on why the root fallback must map to tmpdir would help.
- nit: `locateFactory` computes `locatePluginRoot` before the `FACTORY_CONTROL` early return (wasted work, no effect).
- 2026-12-02T20:12Z conflict resolver: core/src/index.ts exports both repos/ and locations/; sf/src/lib.ts takes main's oxfmt style plus this task's locate() import and CONTROL/ROOT/WORKSPACE from it; dist/*.mjs regenerated with pnpm build; typecheck, lint, format and 137 tests pass.

### Round 1 (2026-12-02 20:12) - approved
Review of tip 1b7e4e5 (after the merge of main). Checks: `pnpm typecheck`, `pnpm lint`, `pnpm format:check` clean; `pnpm test` 137/137 pass; `pnpm build` leaves `git status` clean (dist current). `dist/dispatch.mjs status` from an empty folder with `FACTORY_CONTROL` set to it runs and writes nothing. Acceptance criteria and Details met; `lib.ts` now uses `locate()`; `packages/core/test/locations.test.ts` covers the branches.
- nit: `packages/core/src/locations/index.ts:31` - `locateFactory` calls `locatePluginRoot` before the `FACTORY_CONTROL` early return (wasted work, no effect).
- nit: `packages/sf/src/lib.ts:28` - `WORKSPACE` is exported but unused so far; acceptable as groundwork.
- nit: the diff against the base includes much unrelated content (docs, CI, lint config, view/watch TS port) but that comes from the merge of main, not from this task's own commits.
