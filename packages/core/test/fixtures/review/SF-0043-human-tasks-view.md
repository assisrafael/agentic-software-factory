## Review

### Round 1 (2026-12-02 20:12) - approved

Checks: `pnpm typecheck`, `pnpm test` (132 pass, 0 fail), `pnpm lint` and `pnpm build:check` (dist matches the build) all pass. The criteria are met: the view test covers ready, waiting and agent tasks; the sidebar and `watch` show the `you` stage; the attention line comes first and carries the `/sf:task:done` hint and the check result.

- nit: `packages/sf/src/human.ts:18`, `dispatch.mjs`: the commit touches `human.ts` and writes a new state file, `.dispatcher/human-check-results.json`. Neither is in `touches:`. It is needed for the `check failing: <line>` text and the builder logged it as an assumption, so acceptable, but add `human.ts` to `touches` and document the file in the README.
- nit: `packages/sf/src/human.ts:85`: an entry in the results file is removed only when the check passes. A task finished by `/sf:task:done` or cancelled keeps a stale entry. It is never shown because the view reads it only for ready human tasks, but it is never pruned.
- nit: `packages/sf/src/view.ts:~255`: the `info` of a ready human task is `your turn`, which replaces the task's last log line. Fine, but the stage column already says `you`, so the column adds little.

### Round 1 (2026-12-02 23:51) - approved

Reviewed tip 0a61741 (the earlier approval's tip plus a merge of origin/main with regenerated `dist/`). Checks all pass: `pnpm typecheck`, `pnpm test` (138 pass, 0 fail), `pnpm lint`, `pnpm format:check`, `pnpm build:check` (dist matches the build, `git status` clean). Criteria met: the view test covers a ready, a waiting and an agent task, and the line disappears once the task is done; `view.ts` exposes `assignee`; the sidebar and `watch.ts` have the `you` stage with its own icon and color; the human line goes first with the `/sf:task:done` hint and `check failing:` text.

- nit: `packages/sf/src/human.ts`: not in `touches:`, and `.dispatcher/human-check-results.json` is a new state file. Add `human.ts` to `touches` and document the file in the README.
- nit: `packages/sf/src/human.ts`: entries in the check-results file are removed only when the check passes, so a task closed with `/sf:task:done` or cancelled keeps a stale entry. It is never shown, but never pruned.
- nit: `packages/sf/src/view.ts:255`: the info `your turn` replaces the last log line and repeats the `you` stage.
- 2026-12-02 resolver: merge conflicts only in generated packages/sf/dist/dispatch.mjs (src auto-merged); regenerated it with pnpm build from the merged sources, keeping both the human-tasks view and main's resolveRepo changes. typecheck, lint, format, tests (140) pass.

### Round 1 (2026-12-02 23:55) - approved

Reviewed tip dfbea70 (previous approved tip plus a merge of origin/main with regenerated `dist/dispatch.mjs`). Checks all pass: `pnpm typecheck`, `pnpm test` (140 pass, 0 fail), `pnpm lint`, `pnpm format:check`, `pnpm build:check` (dist matches the build, `git status` clean). Acceptance criteria still met: ready human task shows the attention line, waiting and agent tasks do not, the line disappears once done; `you` stage in the sidebar and `watch.ts`.

- nit: `packages/sf/src/human.ts`: not in `touches:`, and `.dispatcher/human-check-results.json` is an undocumented state file. Add `human.ts` to `touches` and document the file in the README.
- nit: `packages/sf/src/human.ts`: check-results entries are removed only when the check passes, so a task closed or cancelled keeps a stale entry (never shown, never pruned).
- nit: `packages/sf/src/view.ts:255`: info `your turn` replaces the last log line and repeats the `you` stage.
