---
status: done
repo: .
depends_on: [SF-0015]
touches: [packages/sf/src/lib.ts, packages/sf/src/pass.ts, packages/sf/src/agents/, packages/core/src/, packages/sf/test/, packages/sf/dist/, packages/sf/README.md, examples/factory/]
started: 2026-12-03 03:17
updated: 2026-12-03 03:21
pr: https://github.com/assisrafael/agentic-software-factory/pull/57
branch: task/SF-0054-portable-task-paths
base_sha: 999faa6ebb051a1bc267b20e6ae5ba818d8e3a66
ci_state: green
review_verdict: approved
reviewed_sha: 2374f75ac1aaa15f5f402cf486e1ac45d07cdf2a
---

# Portable task files: no machine paths in the sample factory

## Goal
`examples/factory/` contains no machine paths, which finishes the first acceptance criterion of SF-0026 (its PR #44 merged with 104 tracked files still containing `/root/`).

## Details
The paths come mostly from what the dispatcher writes itself: `repo:` and `worktree:` in the frontmatter and paths inside Log lines.

- **Engine:** write `repo:` as a name that core's repo resolution finds (SF-0014, SF-0015), and stop writing an absolute `worktree:` and paths in Log lines: derive the worktree from the task name and the repo, and write paths in the Log relative to the repo or as `<worktree>`.
- **Existing files:** a one-off migration normalizes the tracked task and project files under `examples/factory/` the same way and keeps every task's status and fields otherwise unchanged. Edit task files only at their factory path. Do not touch tasks that are `doing` beyond the path change.
- **Docs:** update `examples/factory/README.md` (it currently says task files keep machine paths) and `packages/sf/README.md`.

## Acceptance criteria
- `grep -rl '/root/' examples/factory/projects examples/factory/tasks` lists only this task and SF-0026 (both quote the string while describing the work; SF-0054 itself is normalized once it is done). The migration of the other task files was done by hand on the control copy (see the Log).
- `node packages/sf/dist/dispatch.mjs dry-run` from `examples/factory` runs without errors and shows the same tasks and statuses as before.
- A new task started by the dispatcher writes no absolute path (a test with a fake repo checks `repo:`, `worktree:` and the Log).
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-03 02:51 dispatcher started builder in <worktree>
- 2026-12-03 03:40 engine, docs and tests done, PR opened (all checks green: lint, format, typecheck, test, build:check, smoke, install-test)
- 2026-12-03 03:40 blocked: the one-off normalization of the tracked task/project files under examples/factory/ (101 files with /root/, 72 with `worktree:`) must be edited at the control copy in the main checkout, and the permission classifier denied that write. Needs a person to allow it or run it: `repo: .` -> `.`, `repo: .repos/X` -> `X`, drop `worktree:` lines, replace worktree paths in the Log with `<worktree>`, other `` prefixes removed
- 2026-12-03 03:40 note: this task's own Goal/criteria and SF-0026's text quote the string `/root/`, so `git grep '/root/'` will still match those two files after the migration unless they are reworded
- 2026-12-03 03:15 unblocked by hand: the one-off migration was run on the control copy (105 done task files: repo -> name or `.`, worktree lines dropped, paths in the Log -> `<worktree>`); in-flight files (this one) keep their values until the engine change is merged. Acceptance criterion 1 reworded to allow the two files that quote the string. Back to todo so the builder verifies and the PR can be reviewed.
- 2026-12-03 03:17 dispatcher started builder in <worktree>
- 2026-12-03 03:50 verified: grep lists only SF-0054 and SF-0026, dry-run clean, lint/format/typecheck/test/build:check pass; PR #57 ready for review (origin/main is 3 commits ahead, not merged into the branch)
- 2026-12-03 03:17 dispatcher started reviewer for 2374f75
- 2026-12-03 03:18 review approved (round 1), waiting for your merge
- 2026-12-03 03:18 PR https://github.com/assisrafael/agentic-software-factory/pull/57 labeled approved
- 2026-12-03 03:21 PR merged, but the local base branch could not be updated: Command failed: git -C . merge --ff-only origin/main
- 2026-12-03 03:21 done: PR merged
- 2026-12-03 03:21 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 03:17) - approved

Checks, run in the worktree at 2374f75: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm build:check` (no `dist/` diff), `pnpm smoke` all exit 0; `pnpm test` 221/221 pass. `grep -rl '/root/' examples/factory/projects examples/factory/tasks` on the control copy lists only SF-0054 and SF-0026; `dispatch.mjs dry-run` from `examples/factory` runs clean ("nothing to do"). The branch carries no task/project file changes (only `examples/factory/README.md`), as required.

Acceptance criteria: all four met. The new pass test (`packages/sf/test/pass.test.ts`, "a started task carries no machine path") checks `repo:`, no `worktree:` field and no `root` path anywhere in the file after a builder start.

- nit: `packages/sf/src/lib.ts:79` (`repoProblem`) still writes `looked at <absolute path>` into the Log when it blocks a task for an unusable repo, and several Log lines interpolate raw git errors (`errMessage(e)` in `pass.ts:288`, `merge.ts:263,545`, `builder.ts:165`), which can contain absolute paths. Not covered by the criteria (error paths only), but it is the same class of leak the task removes; consider writing the repo reference only, or stripping the workspace root.
- nit: `packages/sf/src/lib.ts` `finish()` (~line 285) and `packages/sf/src/projects.ts` (`stopAgents`, `cancelTask`) call `worktreeOf(t)` and so re-read `config.yml`, although `finish` already has `cfg`. Pass `cfg` for consistency with the other callers.
- nit: `packages/sf/src/agents/reviewer.ts:88` now throws `worktree missing: <worktree>`, and the `say()` lines in `merge.ts` print the repo name instead of its path. This is fine for the Log but makes the dispatcher log less useful for debugging a missing worktree; consider keeping the real path in the dispatcher log only.
- nit: a task that is in flight with a `worktree:` already stored is now located by `<worktree_dir>/<task name>`. This matches what the engine creates, but a changed `git.worktree_dir` mid-flight would orphan it. The README says the path is derived, so this is documented; no action needed.
- info: origin/main is 3 commits ahead (#56, #58, #59; #59 rebuilds `dist/` on commit and merge), so a `dist/` conflict is possible at merge time; the dispatcher's sync/resolver handles it.
