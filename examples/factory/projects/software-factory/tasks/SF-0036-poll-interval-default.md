---
status: done
repo: /root/workspace
depends_on: [SF-0035]
touches: [packages/sf/config.example.yml, packages/sf/README.md, examples/factory/config.yml]
started: 2026-12-02 09:37
updated: 2026-12-02 09:47
pr: https://github.com/assisrafael/agentic-software-factory/pull/4
branch: task/SF-0036-poll-interval-default
worktree: /root/.worktrees/SF-0036-poll-interval-default
base_sha: dcb08ae155d486ccbf028b2466f75e48dcc64acc
review_verdict: approved
reviewed_sha: f0088c3df4b472453e604bd80349ecb4493cc957
---

# Lower the default poll interval

## Goal
The default `dispatcher.poll_interval_minutes` is 1, and the docs explain what it still governs.

## Details
With agents waking the dispatcher (SF-0035), the poll interval only bounds how late a change made outside the dispatcher is noticed (a human edit, a new task file, a merge by hand). Change the default in `config.example.yml` and the engine's built-in defaults from 5 to 1, update the sample factory `config.yml` and the README's description of the setting. Keep the validation that rejects values below 1.

## Acceptance criteria
- The built-in default, `config.example.yml` and the sample `config.yml` all say 1.
- The README says what the interval governs after SF-0035.
- `pnpm typecheck`, `pnpm test` and `pnpm build` pass; `dist/` is committed.

<!-- Everything below is written by agents -->

## Log
- 2026-12-02 09:37 dispatcher started builder in /root/.worktrees/SF-0036-poll-interval-default
- 2026-12-02 09:48 assumption: no dist/ exists and build is a placeholder, so nothing to commit there; sample config.yml was already 1 (comment updated)
- 2026-12-02 09:50 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/4
- 2026-12-02 09:38 dispatcher started reviewer for f0088c3
- 2026-12-02 09:39 review approved (round 1), waiting for your merge
- 2026-12-02 09:47 PR merged, but the local base branch could not be updated: Command failed: git -C /root/workspace merge --ff-only origin/main
- 2026-12-02 09:47 done: PR merged
- 2026-12-02 09:47 removed worktree /root/.worktrees/SF-0036-poll-interval-default

## Result
Default poll interval is 1 in lib.mjs, config.example.yml and the sample config; README explains what it governs. typecheck and test pass, build is a placeholder.
## Review

### Round 1 (2026-12-02 09:38) - approved
- Acceptance criteria met: default is 1 in `packages/sf/src/lib.mjs:37` and `packages/sf/config.example.yml:6`; the sample `examples/factory/config.yml` says 1 (comment reworded). The README step 5 now says what the interval governs after SF-0035 (upper bound on sleep, early wake on agent finish or config change, bounds how late outside changes are noticed). The comments match the behavior in `dispatch.mjs:121-125`.
- The validation is kept: `Math.max(1, ...)` in `packages/sf/src/dispatch.mjs:123` is untouched.
- Checks: `pnpm typecheck` passes (no output); `pnpm test` passes (1 test, 0 fail); `pnpm build` is the placeholder echo. No `dist/` is tracked and the build produces none, so there is nothing to commit (matches the builder's logged assumption). Working tree is clean.
- Scope: only the four files in `touches` changed; no unrelated edits.
- nit: `packages/sf/README.md` "Configuration" and the `config.yml` comment are fine, but the README step 5 sentence says "wakes early ... when the config changes"; this is true (`cfgStamp`) but the `config.example.yml` comment omits it. Harmless.

