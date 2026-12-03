---
status: done
repo: .
depends_on: [SF-0042, SF-0012]
touches: [packages/sf/src/view.mjs, packages/sf/src/view.ts, packages/sf/src/watch.mjs, packages/sf/src/watch.ts, packages/sf/hooks/register.tsx, packages/sf/types/index.d.ts]
started: 2026-12-02 20:11
updated: 2026-12-02 23:56
pr: https://github.com/assisrafael/agentic-software-factory/pull/33
branch: task/SF-0043-human-tasks-view
base_sha: c616cff85737459f4f14449afaab045daf626a34
review_verdict: approved
reviewed_sha: dfbea70b41c421f65fc6fc304503db71fd93292a
conflict_round: 2
---

# Show human tasks as needing you

## Goal
A human task whose dependencies are met appears in the "needs you" attention list of the sidebar and `watch`, with its title, and the task table marks its stage as yours.

## Details
A human task that is ready (status `todo`, `assignee: human`, dependencies done) adds an attention line such as `NAPD-0006 needs you: Enable GitHub Pages` (its title), with `/sf:task:done NAPD-0006` as the hint, and its `check:` result when it has one (`check failing: <first line>`). A human task still waiting for its dependencies is not in the list. In the task table the stage reads `you` instead of `todo`, with its own icon and color, and the attention list orders human tasks before the other lines. `view.mjs` exposes `assignee` on each row; `watch.mjs` shows the same; update the view's types and the sidebar's state shape. Keep the layout unchanged when there are none.

## Acceptance criteria
- A fixture factory with a ready human task, a waiting human task and an agent task yields the attention line only for the ready one; once the task is done the line disappears.
- The sidebar and `watch.mjs` show the new stage and line.
- `pnpm typecheck`, `pnpm test` and `pnpm build` pass; `dist/` is committed.

## Log

- 2026-12-02 17:48 dispatcher started builder in <worktree>
- 2026-12-02 17:49 builder hit the usage limit (You've hit your 5-hour limit · resets 8:10pm (UTC)); back to todo, new agents wait until 20:11 UTC
- 2026-12-02 20:11 dispatcher started builder in <worktree>
- 2026-12-02 20:30 builder opened PR #33, tests/typecheck/build pass; check results persisted to .dispatcher/human-check-results.json (assumption)
- 2026-12-02 20:12 dispatcher started reviewer for 7fdd5c0
- 2026-12-02 20:12 review approved (round 1), waiting for your merge
- 2026-12-02 20:12 PR https://github.com/assisrafael/agentic-software-factory/pull/33 labeled approved
- 2026-12-02 23:51 PR https://github.com/assisrafael/agentic-software-factory/pull/33 has merge conflicts with main (GitHub says CONFLICTING); merging origin/main into the branch
- 2026-12-02 23:51 merging the base branch conflicted in packages/sf/dist/dispatch.mjs, packages/sf/dist/metrics.mjs, packages/sf/dist/view.mjs, packages/sf/dist/watch.mjs; started a resolver (round 1 of 5)
- 2026-12-03 resolver: only built files conflicted (dist/dispatch, metrics, view, watch .mjs); sources merged cleanly, so I regenerated dist with `pnpm build` from the merged sources (both sides kept); typecheck, tests (138), lint, format pass.
- 2026-12-02 23:51 conflicts resolved at 0a61741; the new tip gets a new review
- 2026-12-02 23:51 pushed task/SF-0043-human-tasks-view to PR https://github.com/assisrafael/agentic-software-factory/pull/33
- 2026-12-02 23:51 dispatcher started reviewer for 0a61741
- 2026-12-02 23:52 review approved (round 1), waiting for your merge
- 2026-12-02 23:52 PR https://github.com/assisrafael/agentic-software-factory/pull/33 labeled approved
- 2026-12-02 23:54 PR https://github.com/assisrafael/agentic-software-factory/pull/33 has merge conflicts with main (GitHub says CONFLICTING); merging origin/main into the branch
- 2026-12-02 23:54 merging the base branch conflicted in packages/sf/dist/dispatch.mjs; started a resolver (round 2 of 5)
- 2026-12-02 23:55 conflicts resolved at dfbea70; the new tip gets a new review
- 2026-12-02 23:55 pushed task/SF-0043-human-tasks-view to PR https://github.com/assisrafael/agentic-software-factory/pull/33
- 2026-12-02 23:55 dispatcher started reviewer for dfbea70
- 2026-12-02 23:55 review approved (round 1), waiting for your merge
- 2026-12-02 23:55 PR https://github.com/assisrafael/agentic-software-factory/pull/33 labeled approved
- 2026-12-02 23:56 done: PR merged
- 2026-12-02 23:56 removed worktree <worktree>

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
