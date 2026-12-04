---
status: done
repo: .
depends_on: [KGR-0001]
touches: [packages/core/src/tasks/, packages/sf/src/dispatch.ts, packages/sf/src/view.ts, packages/sf/src/watch.ts, packages/sf/hooks/register.tsx, docs/TAXONOMY.md, packages/sf/test/]
started: 2026-12-04 03:14
updated: 2026-12-04 03:21
branch: task/KGR-0002-task-phase-derivation
base_sha: 7cd11f0cc4849d7297ae96f90872ad0d466a753e
pr: https://github.com/assisrafael/agentic-software-factory/pull/105
ci_state: green
review_verdict: approved
reviewed_sha: 03df8e06f0f285e09425610697ed6d748a938828
---

# One function answers "what is this task waiting for?"

## Goal
Taxonomy gap 2: `review` and `todo` are overloaded; the views derive their own answers.

## Details
Add `taskPhase(task, context)` to core, returning one of: `waiting_deps`, `held` (with the task it overlaps), `eligible`, `building`, `awaiting_ci`, `awaiting_review`, `reviewing`, `approved_waiting_merge`, `resolving`, `rework_queued` (with reason), `human_step`, `blocked` (with `blocked_reason`), `done`, `cancelled`. The context is what the pass already reads (agent records, PR state from `pr-state.json`, `ci_state`, footprint holds).

Replace the ad hoc notes in `dispatch status`, `view.ts`, `watch.ts` and the sidebar with it. Document the phases in `docs/TAXONOMY.md`.

## Acceptance criteria
- Table-driven tests: one case per phase; the existing status/view tests keep passing or are updated to the new wording.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-04 03:14 dispatcher started builder in <worktree>
- 2026-12-04 03:17 assumption: failed review verdict maps to awaiting_review; awaiting_ci = review-status task with a PR and ci_state pending/red; watch.ts and sidebar render the view's info so they inherit the phase wording
- 2026-12-04 03:19 dispatcher started reviewer for 03df8e0
- 2026-12-04 03:21 Ran typecheck, lint, format:check, test (452 pass), build:check, smoke, install-test: all pass; git status clean. All 14 phases have a table-driven case; TAXONOMY.md documents them; dist/ committed.
- 2026-12-04 03:21 review approved (round 1), waiting for your merge
- 2026-12-04 03:21 PR https://github.com/assisrafael/agentic-software-factory/pull/105 labeled approved
- 2026-12-04 03:21 PR https://github.com/assisrafael/agentic-software-factory/pull/105 (approved) merged into main on GitHub
- 2026-12-04 03:21 done: PR merged by the dispatcher
- 2026-12-04 03:21 removed worktree <worktree>

## Result

Added taskPhase(task, context) to core (14 phases, table-driven tests, one per phase) and packages/sf/src/phase.ts to build its context; dispatch status, view.ts (hence watch and sidebar) and the task detail now use it. Documented in docs/TAXONOMY.md. lint, format:check, typecheck, test (452), smoke, build:check and install-test pass; dist/ committed.

PR: https://github.com/assisrafael/agentic-software-factory/pull/105

## Review

### Round 1 (2026-12-04 03:21) - reviewer run bf799c53

- **nit** `packages/sf/src/phase.ts:41` phaseOf runs inflightFootprints/blockedBy (several git calls per in-flight and per ready todo task: merge-base, diff, status, check-attr) on every buildView, which the watch pane and sidebar poll every few seconds; the view did no git before. taskDetail also recomputes inflight for one task. Consider caching or computing the held hold only in the dispatcher pass.

- **nit** `packages/sf/src/dispatch.ts:168` The branch 'else if (p.phase === waiting_deps || eligible) note = ""' is redundant (note already ''), and the status note chain re-derives wording per phase next to phaseLabel; could be simplified to use phaseLabel for all non-special phases.

- **nit** `packages/core/src/tasks/phase.ts:76` An approved review task whose ci_state turns red is reported approved_waiting_merge, not awaiting_ci (awaiting_ci only applies when no verdict). Probably intended, but the TAXONOMY row for awaiting_ci does not say so.

- **info** view.ts still computes its own 'unmet' dependency string (view.ts:210) next to phaseOf's unmetDeps; watch.ts and the sidebar were not edited and inherit the view's info, as the builder noted. Acceptable for this task.

**Verdict: approved** (03df8e0)
