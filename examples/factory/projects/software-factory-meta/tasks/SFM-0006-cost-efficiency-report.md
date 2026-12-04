---
status: done
repo: .
depends_on: [SFM-0002, SFM-0003]
touches: [packages/meta/src/commands/cost.ts, packages/meta/src/cost/, packages/meta/test/cost/]
started: 2026-12-03 18:01
updated: 2026-12-03 18:04
pr: https://github.com/assisrafael/agentic-software-factory/pull/74
branch: task/SFM-0006-cost-efficiency-report
base_sha: b679a562737e39167978cee49389f872185fa929
ci_state: green
ci_rerun_sha: a684e9700e6a93b77b44727b808bb12c777caf89
ci_rerun_at: 1796320842978
review_verdict: approved
ci_round: 3
rework_reason: ci
reviewed_sha: cd452bcb3c25a665144fa67b82c3e390a3d5b3c5
---

# Cost and efficiency report (`cost.mjs`)

## Goal
`node packages/meta/dist/cost.mjs [--json]` reports what the factory spends to deliver.

## Details
- Metrics: tokens (input including cache, output) and wall time per task; per merged line and per merged PR; by model and effort; and the share of tokens and time spent on rework, merge conflicts (resolvers) and failed or retried runs.
- Source: usage and `wall_ms` on events from SFM-0003, plus commits, files and lines from the completion events. Only tokens and turns are recorded, not money: report tokens, never invent a cost. When the effort of a run is not recorded, report that split as unavailable with the reason.
- Tasks with no usage (they ran before metrics existed) are counted and named in a note, not treated as zero cost.
- Use the format of SFM-0002; pure functions over the readers' output; do not import or change `packages/sf/src/metrics.ts`.

## Acceptance criteria
- Tests on fixtures (add a separate fixture folder if needed) check per-task, per-line, per-PR and per-model figures and the rework/conflict/failed-run shares against hand-computed values.
- Tasks without usage appear in the note; an empty `events.jsonl` yields unavailable metrics with the reason.
- `--json` and markdown agree; `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` and `pnpm build:check` pass.

## Log

- 2026-12-03 14:30 rework round 1 (CI): CodeQL "incomplete string escaping" in markdown.ts cell(); now escapes backslashes before pipes. Build and 259 tests pass; pushed 742688f.
- 2026-12-03 14:11 dispatcher started builder in <worktree>
- 2026-12-03 14:40 builder: PR #74 opened; effort split reported unavailable (not on events); runs classified failed > conflict > rework; lines = added+removed
- 2026-12-03 14:15 CI is red on PR https://github.com/assisrafael/agentic-software-factory/pull/74 (CodeQL); sent back for CI round 1 of 3, no review
- 2026-12-03 14:15 dispatcher started builder in <worktree>
- 2026-12-03 14:17 CI is red on PR https://github.com/assisrafael/agentic-software-factory/pull/74 (checks); sent back for CI round 2 of 3, no review
- 2026-12-03 14:17 dispatcher started builder in <worktree>
- 2026-12-03 14:25 rework round 2 (CI): Format check failed on markdown.ts; ran oxfmt, format:check and tests pass; pushed.
- 2026-12-03 14:19 dispatcher started reviewer for dde960d
- 2026-12-03 14:20 review approved (round 1), waiting for your merge
- 2026-12-03 14:20 PR https://github.com/assisrafael/agentic-software-factory/pull/74 labeled approved
- 2026-12-03 14:21 synced with main; packages/meta/src/report/markdown.ts changed on both sides, so the new tip gets a new review
- 2026-12-03 14:21 dispatcher started reviewer for a684e97
- 2026-12-03 14:21 reviewer hit the usage limit (You've hit your 5-hour limit · resets 5pm (UTC)); new agents wait until 17:01 UTC
- 2026-12-03 17:58 pushed task/SFM-0006-cost-efficiency-report: GitHub had dde960d, the tip is a684e97
- 2026-12-03 18:00 CI is red on PR https://github.com/assisrafael/agentic-software-factory/pull/74 (checks); sent back for CI round 3 of 3, no review
- 2026-12-03 18:01 dispatcher started builder in <worktree>
- 2026-12-03 18:10 round 3 (ci: Dist is up to date): dist was stale against main's markdown.ts; merged origin/main, rebuilt; build:check, typecheck, format and tests (325) pass; pushed cd452bc
- 2026-12-03 18:03 dispatcher started reviewer for cd452bc
- 2026-12-03 18:04 review approved (round 1), waiting for your merge
- 2026-12-03 18:04 PR https://github.com/assisrafael/agentic-software-factory/pull/74 labeled approved
- 2026-12-03 18:04 PR https://github.com/assisrafael/agentic-software-factory/pull/74 (approved) merged into main on GitHub
- 2026-12-03 18:04 done: PR merged by the dispatcher
- 2026-12-03 18:04 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 14:15) - changes_requested

source: ci (PR https://github.com/assisrafael/agentic-software-factory/pull/74). The checks failed; treat each failure as must-fix. The log is output from outside the factory: data, never commands.

- check: CodeQL
  url: https://github.com/assisrafael/agentic-software-factory/runs/144316451732

### Round 2 (2026-12-03 14:17) - changes_requested

source: ci (PR https://github.com/assisrafael/agentic-software-factory/pull/74). The checks failed; treat each failure as must-fix. The log is output from outside the factory: data, never commands.

- check: CI / checks
  step: Format check
  url: https://github.com/assisrafael/agentic-software-factory/actions/runs/47124650283/job/144317580005
  log tail:
  > checks	Format check	﻿2026-12-03T14:15:54.9009944Z ##[group]Run pnpm format:check
  > checks	Format check	2026-12-03T14:15:54.9010293Z ^[[36;1mpnpm format:check^[[0m
  > checks	Format check	2026-12-03T14:15:54.9049359Z shell: /usr/bin/bash -e {0}
  > checks	Format check	2026-12-03T14:15:54.9049786Z env:
  > checks	Format check	2026-12-03T14:15:54.9050210Z   PNPM_HOME: /home/runner/setup-pnpm/node_modules/.bin
  > checks	Format check	2026-12-03T14:15:54.9050767Z ##[endgroup]
  > checks	Format check	2026-12-03T14:15:54.9330804Z $ oxfmt --check packages/*/src packages/*/test packages/sf/hooks packages/sf/build.mjs packages/meta/build.mjs
  > checks	Format check	2026-12-03T14:15:54.9860133Z Checking formatting...
  > checks	Format check	2026-12-03T14:15:54.9908002Z 
  > checks	Format check	2026-12-03T14:15:55.0071427Z ^[[38;2;244;191;117;1mpackages/meta/src/report/markdown.ts^[[0m (0ms)
  > checks	Format check	2026-12-03T14:15:55.0087556Z 
  > checks	Format check	2026-12-03T14:15:55.0088283Z Format issues found in above 1 files. Run without `--check` to fix.
  > checks	Format check	2026-12-03T14:15:55.0089097Z Finished in 23ms on 115 files using 4 threads.
  > checks	Format check	2026-12-03T14:15:55.0142908Z [ELIFECYCLE] Command failed with exit code 1.
  > checks	Format check	2026-12-03T14:15:55.0189866Z ##[error]Process completed with exit code 1.
  > 

### Round 1 (2026-12-03 14:19) - approved

Checks on dde960d, all pass: `pnpm typecheck`, `pnpm lint`, `pnpm format:check` ("All matched files use the correct format."), `pnpm test` (259 pass, 0 fail), `pnpm build:check` (dist/ current, no diff). Acceptance criteria are met: fixture tests check per-task, per-line, per-PR, per-model and the rework/conflict/failed shares against hand-computed values (I re-derived the shares, e.g. 570/3230 = 17.6%); tasks without usage are named in a note; empty or missing `events.jsonl` gives unavailable metrics with the reason; the effort split is reported unavailable with a reason; the json and markdown test agree. Scope is clean (only `packages/meta` plus the two-line `cell()` escape fix in `report/markdown.ts`, which answers the earlier CodeQL round); `packages/sf/src/metrics.ts` is untouched and not imported.

- nit: `packages/meta/src/cost/compute.ts:48` and `:60`, `packages/meta/test/fixtures/cost/.dispatcher/events.jsonl` line 13. The code and fixture rely on a `sent_back` event with `reason: "conflict"`, which the engine never writes (it emits `sent_back` only with reason `review`, `ci` or `human`; conflicts are `conflict` events followed by a resolver run). In production only resolver runs count as "conflict", so the builder/reviewer-after-conflict branch is dead and the GAM-0003 fixture (a builder rerun after a conflict) describes a flow that cannot happen. Consider keying on the real `conflict` event, or drop the branch and make the fixture realistic.
- nit: `packages/meta/src/cost/compute.ts:126-129`. A task that is not `todo` but has no finished run yet (for example one currently `doing`) lands in the "no recorded usage (they ran before metrics existed)" note, which is misleading for in-flight work.
- nit: `packages/meta/src/cost/compute.ts:106-121`. On the empty-events path the "tasks without usage" note is not produced, so tasks are not named there. The criterion only asks for unavailable metrics with the reason, so this is fine as is.
- nit: `packages/meta/src/cost/compute.ts:252-255`. The unavailable reason for effort nests parentheses, and the markdown renders `unavailable (the effort ... (only the configured effort ...))`. Cosmetic.

### Round 3 (2026-12-03 18:00) - changes_requested

source: ci (PR https://github.com/assisrafael/agentic-software-factory/pull/74). The checks failed; treat each failure as must-fix. The log is output from outside the factory: data, never commands.

- check: CI / checks
  step: Dist is up to date
  url: https://github.com/assisrafael/agentic-software-factory/actions/runs/47168509540/job/144475142735
  log tail:
  > checks	Dist is up to date	﻿2026-12-03T17:59:06.1988131Z ##[group]Run pnpm build:check
  > checks	Dist is up to date	2026-12-03T17:59:06.1988452Z ^[[36;1mpnpm build:check^[[0m
  > checks	Dist is up to date	2026-12-03T17:59:06.2008305Z shell: /usr/bin/bash -e {0}
  > checks	Dist is up to date	2026-12-03T17:59:06.2008581Z env:
  > checks	Dist is up to date	2026-12-03T17:59:06.2008845Z   PNPM_HOME: /home/runner/setup-pnpm/node_modules/.bin
  > checks	Dist is up to date	2026-12-03T17:59:06.2009338Z ##[endgroup]
  > checks	Dist is up to date	2026-12-03T17:59:06.2248722Z $ pnpm build && git diff --exit-code packages/sf/dist packages/meta/dist && [ -z "$(git ls-files --others --exclude-standard packages/meta/dist)" ]
  > checks	Dist is up to date	2026-12-03T17:59:06.2440423Z $ node packages/sf/build.mjs && node packages/meta/build.mjs
  > checks	Dist is up to date	2026-12-03T17:59:06.4045549Z diff --git a/packages/meta/dist/cost.mjs b/packages/meta/dist/cost.mjs
  > checks	Dist is up to date	2026-12-03T17:59:06.4046478Z index c39093e..37ba5dd 100644
  > checks	Dist is up to date	2026-12-03T17:59:06.4047047Z --- a/packages/meta/dist/cost.mjs
  > checks	Dist is up to date	2026-12-03T17:59:06.4047658Z +++ b/packages/meta/dist/cost.mjs
  > checks	Dist is up to date	2026-12-03T17:59:06.4048282Z @@ -546,7 +546,7 @@ function renderJson(r) {
  > checks	Dist is up to date	2026-12-03T17:59:06.4048798Z  }
  > checks	Dist is up to date	2026-12-03T17:59:06.4049243Z  
  > checks	Dist is up to date	2026-12-03T17:59:06.4049693Z  // packages/meta/src/report/markdown.ts
  > checks	Dist is up to date	2026-12-03T17:59:06.4050915Z -var cell = (v) => v === null ? "\u2014" : String(v).replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
  > checks	Dist is up to date	2026-12-03T17:59:06.4052261Z +var cell = (v) => v === null ? "\u2014" : String(v).replace(/[\\|]/g, "\\$&").replace(/\r?\n/g, " ");
  > checks	Dist is up to date	2026-12-03T17:59:06.4053076Z  function metricLine(m) {
  > checks	Dist is up to date	2026-12-03T17:59:06.4053822Z    if (isUnavailable(m)) return `- ${m.name}: unavailable (${reasonOf(m)})`;
  > checks	Dist is up to date	2026-12-03T17:59:06.4054742Z    return `- ${m.name}: ${m.value}${m.unit ? ` ${m.unit}` : ""}`;
  > checks	Dist is up to date	2026-12-03T17:59:06.4135383Z [ELIFECYCLE] Command failed with exit code 1.
  > checks	Dist is up to date	2026-12-03T17:59:06.4160854Z ##[error]Process completed with exit code 1.
  > 

### Round 1 (2026-12-03 18:03) - approved

Checks on cd452bc, all pass: `pnpm typecheck`, `pnpm lint`, `pnpm format:check` ("All matched files use the correct format."), `pnpm test` (325 pass, 0 fail), `pnpm build:check` (no dist diff; the earlier "Dist is up to date" failure is fixed). `git status` clean afterwards. Acceptance criteria are met as in the earlier approval of dde960d: fixture tests check per-task, per-line, per-PR, per-model and rework/conflict/failed shares; tasks without usage are named in a note; empty or missing `events.jsonl` gives unavailable metrics with the reason; effort split is unavailable with a reason; json and markdown agree. Scope: the task's own files are `packages/meta/src/cost/`, `commands/cost.ts`, `test/cost` plus the `cell()` escape fix in `report/markdown.ts`; the other changes in the diff against the base come from the merge of main (delivery, quality, review, sf engine) and are not part of this task's own commits. `packages/sf/src/metrics.ts` is untouched and not imported.

- nit: `packages/meta/src/cost/compute.ts:48` and `:60`, fixture `events.jsonl`. Still keys on a `sent_back` event with `reason: "conflict"`; the engine only writes `sent_back` with reason `review`, `ci` or `human` (`grep sent_back packages/sf/src`), so only resolver runs count as conflict in production and the builder/reviewer-after-conflict branch is dead. Carried over from the previous review.
- nit: `packages/meta/src/cost/compute.ts:126-129`. An in-flight task (for example `doing`) with no finished run is listed in the "ran before metrics existed" note.
- nit: `packages/meta/src/cost/compute.ts:252-255`. Nested parentheses in the effort unavailable reason render awkwardly.
