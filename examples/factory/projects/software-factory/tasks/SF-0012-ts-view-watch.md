---
status: review
repo: /root/workspace
depends_on: [SF-0011]
touches: [packages/sf/src/view.mjs, packages/sf/src/watch.mjs]
started: 2026-12-02 15:11
updated: 2026-12-02 15:13
pr: https://github.com/assisrafael/agentic-software-factory/pull/21
branch: task/SF-0012-ts-view-watch
worktree: /root/.worktrees/SF-0012-ts-view-watch
base_sha: 8b483051faca3c4a27769326a7c3aeb114920a17
review_verdict: approved
reviewed_sha: f504fd7ccdd77a8d293f525e7e5a48fc51200fba
conflict_round: 1
---

# Convert view and watch to TypeScript on core

## Goal
`view` and `watch` are TypeScript and read files only through `@software-factory/core`.

## Details
Convert both; use core for task, project and config access. The type check is now strict across `packages/sf/src/`; drop any `allowJs` leniency from SF-0001. Unit-test `buildView` on a fixture factory and the control-character stripping.

## Acceptance criteria
- No `.mjs` file remains under `packages/sf/src/`; `pnpm typecheck` strict passes.
- `pnpm test`, `pnpm build` pass; `node packages/sf/dist/view.mjs json` outputs the same shape as before.

## Log

- 2026-12-02 11:34 dispatcher started builder in /root/.worktrees/SF-0012-ts-view-watch
- 2026-12-02 11:35 builder hit the usage limit (You've hit your 5-hour limit · resets 3:10pm (UTC)); back to todo, new agents wait until 15:11 UTC
- 2026-12-02 15:11 dispatcher started builder in /root/.worktrees/SF-0012-ts-view-watch
- 2026-12-02 merge resolver: resolved packages/sf/src/view.ts and watch.ts by keeping the TS typed versions and adding main's agentsLine/liveAgentCounts (typed); rebuilt dist; typecheck and tests pass
- 2026-12-02 15:40 builder: view/watch converted to TS, tests added (fixture buildView, clean), typecheck/test/build pass; PR opened. Assumption: docs now reference .ts sources.
- 2026-12-02 15:11 dispatcher started reviewer for 089f257
- 2026-12-02 15:12 review approved (round 1), waiting for your merge
- 2026-12-02 15:12 PR https://github.com/assisrafael/agentic-software-factory/pull/21 labeled approved
- 2026-12-02 15:12 PR https://github.com/assisrafael/agentic-software-factory/pull/21 has merge conflicts with main (GitHub says CONFLICTING); merging origin/main into the branch
- 2026-12-02 15:12 merging the base branch conflicted in packages/sf/src/view.ts, packages/sf/src/watch.ts; started a resolver (round 1 of 5)
- 2026-12-02 15:13 conflicts resolved at f504fd7; the new tip gets a new review
- 2026-12-02 15:13 pushed task/SF-0012-ts-view-watch to PR https://github.com/assisrafael/agentic-software-factory/pull/21
- 2026-12-02 15:13 dispatcher started reviewer for f504fd7
- 2026-12-02 15:13 review approved (round 1), waiting for your merge
- 2026-12-02 15:14 PR https://github.com/assisrafael/agentic-software-factory/pull/21 labeled approved
- 2026-12-02 merge resolver: merged main (d9722e2, 6846092); only conflict was this task file's Log, kept both sides' lines

## Review

### Round 1 (2026-12-02 15:11) - approved
- Checks: `pnpm typecheck` (strict, `allowJs`/`checkJs` removed from `packages/sf/tsconfig.json`), `pnpm test` (83 pass, 0 fail) and `pnpm build` all pass; `dist/` is unchanged after the build. `node packages/sf/dist/view.mjs json` run in `examples/factory` outputs the expected shape.
- Acceptance: no `.mjs` is left under `packages/sf/src/`; `buildView` fixture test and control-character stripping test added (`packages/sf/test/view.test.ts`). Docs, hooks and `build.mjs` references updated consistently.
- nit: `packages/sf/src/view.ts` and `watch.ts` read tasks, projects and config through the `lib.ts` wrappers, which re-export `@software-factory/core`, rather than importing core directly. Acceptable as core stays the single file reader.
- nit: `packages/sf/src/watch.ts` uses several `Record<string, ...>` casts and `pick` helpers to satisfy strict typing. Works, slightly noisy.

### Round 1 (2026-12-02 15:13) - approved
- Checks at f504fd7: `pnpm typecheck` passes (strict, no `allowJs`), `pnpm test` 84 pass / 0 fail, `pnpm build` passes and leaves `git status` clean (`dist/` up to date).
- Acceptance: no `.mjs` under `packages/sf/src/`; `node packages/sf/dist/view.mjs json` in `examples/factory` prints the previous shape plus the additive `agents` field that came in with the merged main change; `buildView` fixture and control-character tests present.
- nit: `packages/sf/src/metrics.ts:8`, `packages/sf/src/dispatch.ts:61` and `packages/sf/types/index.d.ts:1,57` still mention `watch.mjs` / `view.mjs` source paths in comments (sources are `.ts` now).
- nit: `packages/sf/src/view.ts:36` keeps a direct `fs.readFileSync` helper (for the log/stop files) next to the lib/core readers; acceptable, those are runtime-state files, not task/project/config.
- nit: `view.ts` and `watch.ts` import through `lib.ts` re-exports instead of `@software-factory/core` directly.
