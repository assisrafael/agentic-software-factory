---
status: done
repo: .
depends_on: [SF-0015]
touches: [packages/sf/src/agents/builder.ts, packages/core/src/config, packages/sf/config.example.yml, examples/factory/config.yml]
started: 2026-12-02 23:55
updated: 2026-12-02 23:57
pr: https://github.com/assisrafael/agentic-software-factory/pull/36
branch: task/SF-0016-shared-worktrees
base_sha: 1298159ef5f41e64dc9a401f5a2b609c5aabf69f
review_verdict: approved
reviewed_sha: e680decede90bfdb25cde73ccf1493a53d5d0813
---

# One shared .worktrees/ at the workspace root

## Goal
Every task's worktree, for every repo, lives in `<workspace>/.worktrees/<task>`, including the monorepo's own.

## Details
Change the default of `git.worktree_dir` and the worktree path computation: a single folder at the workspace root (gitignored already), not relative to each repo. Task names are unique across projects, so no collisions. Update the template, the sample config and the README text. Existing worktree records keep working (they store the absolute path). Tests for the path.

## Acceptance criteria
- A new builder's worktree path is `<workspace>/.worktrees/<task name>` for a repo in `.repos/` and for the monorepo.
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.

## Log

- 2026-12-02 23:55 dispatcher started builder in <worktree>
- 2026-12-03 00:10 assumption: a stale `../.worktrees` in an existing config now resolves against the workspace root; old records keep their absolute paths
- 2026-12-03 00:10 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/36
- 2026-12-02 23:56 dispatcher started reviewer for e680dec
- 2026-12-02 23:56 review approved (round 1), waiting for your merge
- 2026-12-02 23:56 PR https://github.com/assisrafael/agentic-software-factory/pull/36 labeled approved
- 2026-12-02 23:57 done: PR merged
- 2026-12-02 23:57 removed worktree <worktree>

## Result
Worktrees now go to `<workspace>/.worktrees/<task>` for every repo (`worktreePlan` takes the workspace; default `.worktrees`). Typecheck, lint, format, 139 tests and build pass; dist committed.

## Review

### Round 1 (2026-12-02 23:56) - approved
- Checks: `pnpm typecheck`, `lint`, `format:check`, `test` (139 pass, 0 fail) and `build:check` (dist matches) all pass; `git status` clean afterwards.
- Acceptance met: `worktreePlan(WORKSPACE, ...)` gives `<workspace>/.worktrees/<task>` for every repo, monorepo included; default, template, sample config and README updated; dist committed; old records keep absolute paths.
- nit: `packages/sf/test/agents.test.ts:20`: the test checks the path function only, not that `startBuilder` passes `WORKSPACE` (the part that makes it repo-independent). Acceptable.
- nit: a stale `../.worktrees` in an existing config now resolves outside the workspace root; logged as an assumption by the builder.
