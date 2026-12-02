---
status: done
pr: https://github.com/assisrafael/agentic-software-factory/pull/17
repo: /root/workspace
depends_on: [SF-0008, SF-0009, SF-0010, SF-0035, SF-0041]
touches: [packages/sf/src/projects.mjs, packages/sf/src/merge.mjs, packages/sf/src/pass.mjs, packages/sf/src/dispatch.mjs]
started: 2026-12-02 11:20
updated: 2026-12-02 11:26
branch: task/SF-0011-ts-engine
worktree: /root/.worktrees/SF-0011-ts-engine
base_sha: 807fd17aba8a2a57162ea904fc7aa7b9c896f515
review_verdict: approved
reviewed_sha: 49c6331dd39278d646ff3a9d96cc096b5230b3a1
rework_round: 1
rework_reason: review
---

# Convert projects, merge, pass and dispatch to TypeScript

## Goal
The scheduling core and CLI are TypeScript; no `.mjs` is left under `packages/sf/src/` except `view`/`watch`.

## Details
Convert `projects`, `merge`, `pass` and `dispatch`. Keep CLI commands and output text. Unit-test project lifecycle transitions (approve refused with open questions, done/cancel refused with unfinished tasks, pause/resume) on a temp factory folder.

## Acceptance criteria
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.
- `node packages/sf/dist/dispatch.mjs dry-run` and `project list` match their previous output on the sample factory.

## Log
- 2026-12-02 11:40 rework 1: converted wake and errorlog to TypeScript (test/wake.test.ts); errorlog is now a build entry (dist/errorlog.mjs) and the sidebar hook runs it from dist; typecheck, build, 76 tests pass.

- 2026-12-02 11:17 dispatcher started builder in /root/.worktrees/SF-0011-ts-engine
- 2026-12-02 12:10 assumption: plugin commands and README now call `src/dispatch.ts` (Node runs it natively); `view.mjs` starts `dispatch.mjs` or `dispatch.ts`, whichever sits beside it
- 2026-12-02 12:10 fixed a single-quoted `'${hold.why}...'` in pass that printed the placeholder literally during a usage-limit hold
- 2026-12-02 12:10 merged origin/main (agents now TypeScript) into the branch; typecheck, 74 tests and build pass; dry-run, project list and status output identical to before
- 2026-12-02 12:10 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/17
- 2026-12-02 11:19 dispatcher started reviewer for 8cca294
- 2026-12-02 11:20 review requested changes, sent back for rework round 1 of 2
- 2026-12-02 11:20 dispatcher started builder in /root/.worktrees/SF-0011-ts-engine
- 2026-12-02 11:20 dispatcher started reviewer for 49c6331
- 2026-12-02 11:21 review approved (round 2), waiting for your merge
- 2026-12-02 11:21 PR https://github.com/assisrafael/agentic-software-factory/pull/17 labeled approved
- 2026-12-02 11:26 done: PR merged
- 2026-12-02 11:26 removed worktree /root/.worktrees/SF-0011-ts-engine

## Result
`projects`, `merge`, `pass` and `dispatch` are TypeScript (`.ts`); `dist/` rebuilt. New `test/projects.test.ts` covers the project lifecycle.

## Review

### Round 1 (2026-12-02 11:19) - changes_requested
- **must-fix** `packages/sf/src/wake.mjs`, `packages/sf/src/errorlog.mjs` (imported at `packages/sf/src/dispatch.ts:19`): the Goal says no `.mjs` is left under `packages/sf/src/` except `view`/`watch`, but these two remain. Convert them to TypeScript (with a test for the pure parts if any) and rebuild `dist/`, or get the Goal amended if they are meant to stay.
- Checks: `pnpm typecheck` passes; `pnpm test` 74/74 pass; `pnpm build` passes and leaves `packages/sf/dist` identical to the committed one (no diff).
- Acceptance: `dispatch.mjs dry-run` and `project list` run correctly on the sample factory and give the expected output; `project.test.ts` covers approve/done/cancel/pause/resume as required.
- nit: the SF-0009 and SF-0010 task files differ from the base, but those changes come from PRs already merged on `origin/main`, so they are not a scope problem.

### Round 2 (2026-12-02 11:20) - approved
- Round 1 must-fix resolved: `wake` and `errorlog` are now `.ts`; only `view.mjs` and `watch.mjs` remain `.mjs` under `packages/sf/src/`. `errorlog` is a build entry and the sidebar hook runs `dist/errorlog.mjs`.
- Checks: `pnpm typecheck` passes; `pnpm test` 76/76 pass; `pnpm build` passes and leaves `packages/sf/dist` identical to the committed one (clean `git status`).
- Acceptance: `dist/dispatch.mjs` `dry-run`, `project list` and `status` output on the sample factory is identical to the pre-task dist (diffed against 807fd17). `test/projects.test.ts` covers approve/done/cancel/pause/resume.
- nit: `packages/sf/src/errorlog.ts:3,16,50` comments and the usage string still mention `lib.mjs` / `errorlog.mjs`; `lib` is now `lib.ts`.
- nit: `packages/sf/build.mjs:9` `tsAgents` now contains every agent, so the `.ts`/`.mjs` conditional on the agent entries is dead and can be removed.
