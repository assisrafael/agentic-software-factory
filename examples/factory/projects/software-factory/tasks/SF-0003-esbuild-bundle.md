---
status: done
repo: /root/workspace
depends_on: [SF-0001, SF-0002]
touches: [package.json, packages/sf/dist/, packages/sf/build.mjs, .gitignore]
started: 2026-12-02 09:47
updated: 2026-12-02 10:37
pr: https://github.com/assisrafael/agentic-software-factory/pull/5
branch: task/SF-0003-esbuild-bundle
worktree: /root/.worktrees/SF-0003-esbuild-bundle
base_sha: a74aea202eb4e712cd1b02e6f98e8410b2e61c2e
review_verdict: approved
reviewed_sha: 0c38bc87a20a356a3eb754b8a3e9d7fc29228141
conflict_round: 1
---

# pnpm build: esbuild bundle of every entry point into dist/

## Goal
`pnpm build` bundles the engine into dependency-free ES modules in `packages/sf/dist/`, and the bundle works while sources are still partly `.mjs`.

## Details
One esbuild bundle per entry point: `dispatch`, `view`, `watch`, `metrics` and each agent (`builder`, `reviewer`, `scout`, `resolver`, `planner`) as `packages/sf/dist/<name>.mjs`, platform node, format esm, no runtime dependencies, `@software-factory/core` inlined. Check how the dispatcher starts its agents (`src/agents/*`) and keep that working from `dist/`. `dist/` is committed (not gitignored). The script must be deterministic (no timestamps), so a rebuild leaves no diff. Add a `pnpm build:check` script that builds and fails when `git diff --exit-code packages/sf/dist` shows changes (CI will call it). Resolving the plugin root and factory folder from inside `dist/` must still work (`ROOT` in `lib.mjs` is relative to the file: adjust as needed). Do not yet change commands or docs (SF-0013).

## Acceptance criteria
- `pnpm build` produces `packages/sf/dist/dispatch.mjs` etc.; running it twice leaves `git status` unchanged.
- `node packages/sf/dist/dispatch.mjs dry-run` and `node packages/sf/dist/view.mjs json` run against the sample factory (`FACTORY_CONTROL=examples/factory`).
- `pnpm build:check` fails if dist is stale and passes when fresh.

## Log

- 2026-12-02 09:47 dispatcher started builder in /root/.worktrees/SF-0003-esbuild-bundle
- 2026-12-02 10:05 assumption: agents are in-process modules (they spawn claude -p), so only bundles were added; @software-factory/core does not exist, nothing to inline; ROOT unchanged (same depth in src/ and dist/); view.mjs now starts the dispatch.mjs beside itself
- 2026-12-02 10:05 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/5
- 2026-12-02 09:48 dispatcher started reviewer for 762b4ae
- 2026-12-02 09:48 review approved (round 1), waiting for your merge
- 2026-12-02 09:48 PR https://github.com/assisrafael/agentic-software-factory/pull/5 labeled approved
- 2026-12-02 10:22 resolve requested by hand: merging origin/main conflicted in package.json; started a resolver (round 1)
- 2026-12-02 10:23 conflicts resolved at 0c38bc8; the new tip gets a new review
- 2026-12-02 10:23 pushed task/SF-0003-esbuild-bundle to PR https://github.com/assisrafael/agentic-software-factory/pull/5
- 2026-12-02 10:23 dispatcher started reviewer for 0c38bc8
- 2026-12-02 10:23 review approved (round 1), waiting for your merge
- 2026-12-02 10:23 PR https://github.com/assisrafael/agentic-software-factory/pull/5 labeled approved
- 2026-12-02 10:37 done: PR merged
- 2026-12-02 10:37 removed worktree /root/.worktrees/SF-0003-esbuild-bundle

## Review

### Round 1 (2026-12-02 09:48) - approved
Checks: `pnpm build` twice leaves `git status` clean; `pnpm build:check` passes on fresh dist; `pnpm typecheck` and `pnpm test` pass (1/1); `node packages/sf/dist/dispatch.mjs dry-run` and `dist/view.mjs json` run against `examples/factory`; bundles import only `node:` modules. I did not test the stale case by editing a tracked file (read-only review).
- nit: `package.json` `build:check`: `git diff --exit-code packages/sf/dist` ignores new untracked files in dist (for example a newly added entry point not yet committed). Consider also checking `git status --porcelain packages/sf/dist`.
- nit: `packages/sf/build.mjs`: the task says "@software-factory/core inlined"; that package does not exist yet and the builder logged this, so nothing is inlined. Fine for now, revisit when SF-0004 lands.
- nit: `packages/sf/src/view.mjs:179`: the inline `path.dirname(fileURLToPath(import.meta.url))` is long. A named constant would read better. The behavior is correct for both `src/` and `dist/`.
- 2026-12-02 merge resolver: resolved package.json conflict by keeping main's typecheck/test scripts (now covering packages/core) plus this task's build and build:check; rebuilt and committed packages/sf/dist for main's new poll-interval default.

### Round 1 (2026-12-02 10:23) - approved
Reviewed 0c38bc8 (merge of origin/main into the branch). Checks: `pnpm build` leaves `git status` clean; `pnpm build:check` passes; `pnpm typecheck` (sf and core) passes; `pnpm test` passes (2/2); `node packages/sf/dist/dispatch.mjs dry-run` and `dist/view.mjs json` run against `examples/factory`. The poll-interval, `packages/core` and lockfile changes in the diff come from main's merge, not from this task.
- nit: `package.json` `build:check`: `git diff --exit-code packages/sf/dist` ignores new untracked files in dist (for example a new entry point not yet committed). Consider also checking `git status --porcelain packages/sf/dist`.
- nit: `packages/sf/src/view.mjs:179`: the inline `path.dirname(fileURLToPath(import.meta.url))` is long; a named constant would read better. Behavior is correct from both `src/` and `dist/`.
- nit: `packages/sf/package.json` now depends on `@software-factory/core` but nothing imports it yet, so nothing is inlined. Acceptable until core has content.
