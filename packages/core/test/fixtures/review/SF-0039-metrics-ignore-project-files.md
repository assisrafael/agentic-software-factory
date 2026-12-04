## Review

### Round 1 (2026-12-02 11:17) - approved

- Checks: `pnpm typecheck` clean, `pnpm test` 52 pass / 0 fail, `pnpm build` leaves `git status` clean (dist is committed and up to date).
- Acceptance met: new test covers a project.md event for an existing project and one for a project no longer on disk; no `removed` row, task rows unchanged, by-project counts untouched.
- nit: `packages/sf/src/metrics.ts:59` the "no task-shaped ID" regex heuristic could hide a legitimately oddly named task that only exists in events; acceptable since on-disk tasks are always kept.
- nit: dist diff also includes `dispatch.mjs`, `view.mjs`, `watch.mjs` changes (pr-state recording, conflict display) from earlier source commits whose dist was stale. It is a faithful rebuild, not scope creep.
