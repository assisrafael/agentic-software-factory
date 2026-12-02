---
status: done
repo: /root/workspace
depends_on: [SF-0008]
touches: [packages/sf/src/metrics.mjs, packages/sf/src/metrics.ts]
started: 2026-12-02 11:17
updated: 2026-12-02 11:22
pr: https://github.com/assisrafael/agentic-software-factory/pull/16
branch: task/SF-0039-metrics-ignore-project-files
worktree: /root/.worktrees/SF-0039-metrics-ignore-project-files
base_sha: 807fd17aba8a2a57162ea904fc7aa7b9c896f515
review_verdict: approved
reviewed_sha: c29c890b0058fd570e7623bb798be376ce70fc69
---

# Metrics ignores project.md status events

## Goal
`metrics` no longer lists project names as tasks with status `removed`.

## Details
The per-task table in the metrics report contains rows such as `notes-app-poc | removed`: the status events written for `project.md` files are read as tasks. Skip events whose subject is a project file (the engine already writes them with the project's name and `project.md`'s status), and keep project-level counts in the `By project` table.

## Acceptance criteria
- A fixture `events.jsonl` with project status events produces no `removed` row; task rows and the `By project` table are unchanged.
- `pnpm typecheck`, `pnpm test` and `pnpm build` pass; `dist/` is committed.

<!-- Everything below is written by agents -->

## Log
- 2026-12-02 11:17 dispatcher started builder in /root/.worktrees/SF-0039-metrics-ignore-project-files

- 2026-12-02 11:30 implemented, PR opened; typecheck, 52 tests and build pass
- 2026-12-02 11:17 dispatcher started reviewer for c29c890
- 2026-12-02 11:18 review approved (round 1), waiting for your merge
- 2026-12-02 11:18 PR https://github.com/assisrafael/agentic-software-factory/pull/16 labeled approved
- 2026-12-02 11:22 PR merged, but the local base branch could not be updated: Command failed: git -C /root/workspace merge --ff-only origin/main
- 2026-12-02 11:22 done: PR merged
- 2026-12-02 11:22 removed worktree /root/.worktrees/SF-0039-metrics-ignore-project-files

## Result
Project status events (known project names, or names without a task-shaped ID) are skipped in the per-task table. PR: https://github.com/assisrafael/agentic-software-factory/pull/16
## Review

### Round 1 (2026-12-02 11:17) - approved
- Checks: `pnpm typecheck` clean, `pnpm test` 52 pass / 0 fail, `pnpm build` leaves `git status` clean (dist is committed and up to date).
- Acceptance met: new test covers a project.md event for an existing project and one for a project no longer on disk; no `removed` row, task rows unchanged, by-project counts untouched.
- nit: `packages/sf/src/metrics.ts:59` the "no task-shaped ID" regex heuristic could hide a legitimately oddly named task that only exists in events; acceptable since on-disk tasks are always kept.
- nit: dist diff also includes `dispatch.mjs`, `view.mjs`, `watch.mjs` changes (pr-state recording, conflict display) from earlier source commits whose dist was stale. It is a faithful rebuild, not scope creep.
