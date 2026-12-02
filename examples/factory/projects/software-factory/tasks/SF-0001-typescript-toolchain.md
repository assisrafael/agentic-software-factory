---
status: done
repo: /root/workspace
depends_on: []
touches: [package.json, pnpm-workspace.yaml, tsconfig.base.json, packages/sf/package.json, packages/sf/tsconfig.json]
started: 2026-12-02 09:21
updated: 2026-12-02 09:30
pr: https://github.com/assisrafael/agentic-software-factory/pull/1
branch: task/SF-0001-typescript-toolchain
worktree: /root/.worktrees/SF-0001-typescript-toolchain
base_sha: 4f72ee449118ce82a2ef1765a29cb2a95ddcbbe9
review_verdict: approved
reviewed_sha: 2bc80847816ec9aba03f03cd736d56d9b4f1c003
---

# TypeScript, esbuild and node:test toolchain

## Goal
The monorepo has the dev tooling to write, type-check, bundle and test TypeScript, with scripts at the root.

## Details
Add dev dependencies (typescript, esbuild, @types/node) at the root, a shared strict `tsconfig.base.json` and a `packages/sf/tsconfig.json` that covers `src/` (with `allowJs` or an include that tolerates the not-yet-converted `.mjs` files, so modules can be converted one at a time). Root scripts: `typecheck`, `test` (`node --test`, Node runs TypeScript directly), `build` (a placeholder until SF-0003). Add one trivial `node:test` test to prove the runner works. Dev dependencies only: nothing may be added to what the plugin ships. Dependencies stay out of `packages/sf/dist/`. Do not convert any engine file here.

## Acceptance criteria
- `pnpm install && pnpm typecheck && pnpm test` pass from the repo root.
- tsconfig has `strict: true`.
- `packages/sf/package.json` has no runtime `dependencies`.

## Log

- 2026-12-02 09:21 dispatcher started builder in /root/.worktrees/SF-0001-typescript-toolchain
- 2026-12-02 09:35 assumption: `allowBuilds: esbuild` added to pnpm-workspace.yaml, otherwise pnpm 12 fails `pnpm install` on esbuild's ignored build script
- 2026-12-02 09:36 assumption: checkJs off, so unconverted .mjs files are included (allowJs) but not type-checked
- 2026-12-02 09:40 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/1
- 2026-12-02 09:26 dispatcher started reviewer for 2bc8084
- 2026-12-02 09:27 review approved (round 1), waiting for your merge
- 2026-12-02 09:30 done: PR merged
- 2026-12-02 09:30 removed worktree /root/.worktrees/SF-0001-typescript-toolchain

## Result
Root dev deps (typescript, esbuild, @types/node), strict `tsconfig.base.json`, `packages/sf/tsconfig.json` (allowJs, `src/**/*`), root scripts `typecheck`, `test`, `build` (placeholder) and one node:test test. `pnpm install && pnpm typecheck && pnpm test` pass; `packages/sf/package.json` has no dependencies.

## Review

### Round 1 (2026-12-02 09:26) - approved
- Checks: `pnpm install` (already up to date), `pnpm typecheck` (tsc, no errors) and `pnpm test` (1 test, 1 pass, 0 fail) all pass from the repo root. No lint script exists.
- Acceptance criteria met: `strict: true` in `tsconfig.base.json`, inherited by `packages/sf/tsconfig.json`; `packages/sf/package.json` has no `dependencies`; dev deps only at the root; no engine file converted.
- nit: `tsconfig.base.json` adds `noUncheckedIndexedAccess` and `rewriteRelativeImportExtensions`, which the task did not ask for. `noUncheckedIndexedAccess` may make converting modules harder; fine to keep if intended.
- nit: `pnpm-workspace.yaml` `allowBuilds: esbuild` is outside the task's `touches` but is logged as an assumption and needed for `pnpm install`.
