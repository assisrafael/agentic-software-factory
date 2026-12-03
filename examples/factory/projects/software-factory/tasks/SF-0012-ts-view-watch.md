---
status: done
repo: .
depends_on: [SF-0011]
touches: [packages/sf/src/view.mjs, packages/sf/src/watch.mjs]
started: 2026-12-02 15:11
updated: 2026-12-02 16:30
pr: https://github.com/assisrafael/agentic-software-factory/pull/21
branch: task/SF-0012-ts-view-watch
base_sha: 8b483051faca3c4a27769326a7c3aeb114920a17
review_verdict: approved
reviewed_sha: 3233783464bcca5aaa20be2b9fa79589c3a84814
conflict_round: 3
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

- 2026-12-02 11:34 dispatcher started builder in <worktree>
- 2026-12-02 11:35 builder hit the usage limit (You've hit your 5-hour limit · resets 3:10pm (UTC)); back to todo, new agents wait until 15:11 UTC
- 2026-12-02 15:11 dispatcher started builder in <worktree>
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
- 2026-12-02 16:12 PR https://github.com/assisrafael/agentic-software-factory/pull/21 has merge conflicts with main (GitHub says CONFLICTING); merging origin/main into the branch
- 2026-12-02 16:12 merging the base branch conflicted in examples/factory/projects/software-factory/tasks/SF-0012-ts-view-watch.md; started a resolver (round 2 of 5)
- 2026-12-02 16:12 conflicts resolved at e4ca813; the new tip gets a new review
- 2026-12-02 16:12 pushed task/SF-0012-ts-view-watch to PR https://github.com/assisrafael/agentic-software-factory/pull/21
- 2026-12-02 16:12 dispatcher started reviewer for e4ca813
- 2026-12-02 16:13 review approved (round 1), waiting for your merge
- 2026-12-02 16:13 PR https://github.com/assisrafael/agentic-software-factory/pull/21 labeled approved
- 2026-12-02 16:15 PR https://github.com/assisrafael/agentic-software-factory/pull/21 has merge conflicts with main (GitHub says CONFLICTING); merging origin/main into the branch
- 2026-12-02 16:15 merged origin/main cleanly and pushed task/SF-0012-ts-view-watch to PR https://github.com/assisrafael/agentic-software-factory/pull/21; packages/sf/README.md, packages/sf/dist/view.mjs, packages/sf/dist/watch.mjs changed on both sides, so the new tip gets a new review
- 2026-12-02 16:15 dispatcher started reviewer for 8b40708
- 2026-12-02 16:16 review approved (round 1), waiting for your merge
- 2026-12-02 16:16 PR https://github.com/assisrafael/agentic-software-factory/pull/21 labeled approved
- 2026-12-02 16:27 PR https://github.com/assisrafael/agentic-software-factory/pull/21 has merge conflicts with main (GitHub says CONFLICTING); merging origin/main into the branch
- 2026-12-02 16:27 merging the base branch conflicted in packages/sf/README.md, packages/sf/dist/watch.mjs, packages/sf/hooks/register.tsx, packages/sf/src/view.ts, packages/sf/src/watch.ts; started a resolver (round 3 of 5)
- 2026-12-02 16:28 conflicts resolved at 3233783; the new tip gets a new review
- 2026-12-02 16:28 pushed task/SF-0012-ts-view-watch to PR https://github.com/assisrafael/agentic-software-factory/pull/21
- 2026-12-02 16:28 dispatcher started reviewer for 3233783
- 2026-12-02 16:29 review approved (round 1), waiting for your merge
- 2026-12-02 16:29 PR https://github.com/assisrafael/agentic-software-factory/pull/21 labeled approved
- 2026-12-02 16:30 PR merged, but the local base branch could not be updated: Command failed: git -C . merge --ff-only origin/main
- 2026-12-02 16:30 done: PR merged
- 2026-12-02 16:30 removed worktree <worktree>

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

### Round 1 (2026-12-02 16:12) - approved
- Checks at e4ca813: `pnpm typecheck` (strict) passes, `pnpm test` 93 pass / 0 fail, `pnpm build` passes and leaves `git status` clean (`dist/` up to date).
- Acceptance: no `.mjs` under `packages/sf/src/`; `node packages/sf/dist/view.mjs json` in `examples/factory` prints the expected shape (plus the additive `agents` field from main).
- Scope: the delta since f504fd7 is only the merge of main (event-driven wake, task state files); nothing unrelated added by this task.
- nit: `packages/sf/src/view.ts` and `watch.ts` import through the `lib.ts` re-exports rather than `@software-factory/core` directly; acceptable, core stays the only file reader.
- nit: comments in `metrics.ts`, `dispatch.ts` and `types/index.d.ts` still mention `view.mjs`/`watch.mjs` source paths.

### Round 1 (2026-12-02 16:15) - approved
- Checks at 8b40708: `pnpm typecheck` (strict) passes, `pnpm test` 99 pass / 0 fail, `pnpm build` passes and leaves `git status` clean (`dist/` up to date).
- Acceptance: no `.mjs` under `packages/sf/src/`; `node packages/sf/dist/view.mjs json` in `examples/factory` prints the expected shape (plus the additive `agents` field from main).
- Scope: the delta since e4ca813 is only the clean merge of main (human PR feedback, README/dist changes); nothing unrelated added by this task.
- nit: `view.ts` and `watch.ts` import through the `lib.ts` re-exports rather than `@software-factory/core` directly; acceptable, core stays the only file reader.
- nit: comments in `metrics.ts`, `dispatch.ts` and `types/index.d.ts` may still mention `view.mjs`/`watch.mjs` source paths.
- 2026-12-02 conflict resolver: merged origin/main (lint/format tooling #14); kept this task's src/view.ts, src/watch.ts, hooks/register.tsx and reformatted them with oxfmt, README keeps both lines, dist rebuilt with pnpm build; typecheck, lint, format:check and 99 tests pass.

### Round 1 (2026-12-02 16:28) - approved
- Checks at 3233783: `pnpm typecheck` (strict) passes, `pnpm lint` clean, `pnpm format:check` "All matched files use the correct format.", `pnpm test` pass 99 / fail 0, `pnpm build` passes and leaves `git status` clean (`dist/` up to date).
- Acceptance: no `.mjs` under `packages/sf/src/`; `node packages/sf/dist/view.mjs json` in `examples/factory` prints the expected shape (plus the additive `agents` field from main).
- Scope: the delta since 8b40708 is only the merge of main (lint/format tooling, reformatting); nothing unrelated added by this task.
- nit: `packages/sf/src/metrics.ts:8` and `packages/sf/types/index.d.ts:1` still name `src/watch.mjs` / `src/view.mjs`; the sources are `.ts` now.
- nit: `view.ts` and `watch.ts` import through the `lib.ts` re-exports rather than `@software-factory/core` directly; acceptable, core stays the only file reader.
