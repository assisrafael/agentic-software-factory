---
status: done
repo: /root/workspace
depends_on: [SF-0004]
touches: [packages/core/src/, packages/sf/src/lib.mjs]
started: 2026-12-02 10:37
updated: 2026-12-02 10:42
pr: https://github.com/assisrafael/agentic-software-factory/pull/7
branch: task/SF-0005-core-task-project-files
worktree: /root/.worktrees/SF-0005-core-task-project-files
base_sha: e5f76ebe75b6d178c8b8164c8cdc5e10378e07af
review_verdict: approved
reviewed_sha: 61854a05f8728d5d412f29c52f9986de78d6a1ef
---

# Core: task and project file access

## Goal
Reading and writing task and project files lives in `@software-factory/core`.

## Details
Move the frontmatter parser and writer, `listProjects`, `listTasks`, `readTask`, `setFields`, `appendLog`, `depRefs`, `resolveDep`, `findTask`, `priorityOf`, `runnable`, `fmtValue`, `PRIORITIES` and `PROJECT_STATUSES` from `lib.mjs` into typed modules in core, with `Task` and `Project` interfaces. The factory folder is passed in (a small context object), not read from a global. Behavior and file format are unchanged (README, "Task file format"); `lib.mjs` imports from core. Unit tests with temp folders: frontmatter round trip, field update preserving unknown fields and comments, log append, dependency resolution by full name and by id alone, projects with and without tasks.

## Acceptance criteria
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.
- `node packages/sf/dist/dispatch.mjs status` lists the sample factory's tasks as before.

## Log

- 2026-12-02 10:37 dispatcher started builder in /root/.worktrees/SF-0005-core-task-project-files
- 2026-12-02 11:00 assumption: core setFields is pure; the status metrics event stays in a lib.mjs wrapper; lib.mjs keeps zero-arg listTasks/listProjects/findTask by binding the context to CONTROL
- 2026-12-02 11:00 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/7; typecheck, test (16 pass), build pass; status lists tasks as before
- 2026-12-02 10:38 dispatcher started reviewer for 61854a0
- 2026-12-02 10:39 review approved (round 1), waiting for your merge
- 2026-12-02 10:39 PR https://github.com/assisrafael/agentic-software-factory/pull/7 labeled approved
- 2026-12-02 10:42 PR merged, but the local base branch could not be updated: Command failed: git -C /root/workspace merge --ff-only origin/main
- 2026-12-02 10:42 done: PR merged
- 2026-12-02 10:42 removed worktree /root/.worktrees/SF-0005-core-task-project-files

## Review

### Round 1 (2026-12-02 10:38) - approved

Checks: `pnpm typecheck` clean; `pnpm test` 16/16 pass; `pnpm build:check` (build, then `git diff --exit-code packages/sf/dist`) clean, so `dist/` is committed and current; `node packages/sf/dist/dispatch.mjs status` lists the sample factory's tasks. Worktree `git status` clean.

Acceptance: all moved functions and constants are in `packages/core/src/tasks/` with `Task`/`Project` interfaces and a `FactoryContext`; `lib.mjs` imports from core and binds the context to `CONTROL`; the status-event side effect stays in the `lib.mjs` `setFields` wrapper. Tests cover round trip, unknown fields/comments, log append, dependency resolution by name and id, projects with and without tasks. No out-of-scope changes.

- nit: `packages/core/src/tasks/frontmatter.ts` (`setFields`): the key is interpolated into a `RegExp` unescaped. Same as before the move; harmless for current keys.
- nit: `packages/core/src/tasks/files.ts` (`listProjects`): `String(fm.priority)` for a missing priority gives "undefined", which falls back to `medium` correctly, but a direct `fm.priority ?? ""` would be clearer.
