---
status: done
repo: .
depends_on: []
touches: [packages/sf/src/lib.ts, packages/sf/src/pass.ts, packages/sf/src/merge.ts, packages/sf/src/human.ts, packages/sf/src/dispatch.ts, docs/TAXONOMY.md, packages/sf/test/]
started: 2026-12-04 03:38
updated: 2026-12-04 03:48
branch: task/KGR-0006-done-via-and-history
base_sha: a0febefcf83bf09cfce14047a015d8296236a305
pr: https://github.com/assisrafael/agentic-software-factory/pull/108
ci_state: green
review_verdict: approved
reviewed_sha: 62d5cd3f662d918c655fbc16431f65b42f3e27b6
---

# Why a task is done is recorded, and its history is one command

## Goal
Taxonomy gap 3 and ontology gap 5: `done` means merged or delivered, and current-state-only fields lose history.

## Details
- `done_via` (`merged_by_dispatcher`, `merged_by_person`, `delivered` for non-repo tasks, `check_passed`, `done_by_hand`) set by `finish()` and the human-task paths; documented in `docs/TAXONOMY.md`. `merged_by_person` when the PR was merged on GitHub by someone else than the dispatcher (the dispatcher knows its own merges).
- `dispatch history <task>`: a timeline from `events.jsonl` (status changes, runs with their models and tokens, conflicts, CI rounds, sent-back reasons) merged with the task's Log lines, oldest first.

## Acceptance criteria
- Tests: each `done_via` value, and a history of a fixture task with events and Log lines in the right order.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-04 03:38 dispatcher started builder in <worktree>
- 2026-12-04 03:45 assumption: core/src (field registry: done_via, done event text) and docs/TAXONOMY.md are human-only paths but the task needs both: the registry test fails on an unregistered field
- 2026-12-04 03:45 assumption: Dispatcher merges call finish() directly, so a PR seen as MERGED (or a branch already in the base) by the pass is merged_by_person
- 2026-12-04 03:46 dispatcher started reviewer for 62d5cd3
- 2026-12-04 03:48 Ran pnpm lint, format:check, typecheck, test (467 pass), smoke, build:check: all pass, dist/ current, git status clean.
- 2026-12-04 03:48 review approved (round 1), waiting for your merge
- 2026-12-04 03:48 PR https://github.com/assisrafael/agentic-software-factory/pull/108 labeled approved
- 2026-12-04 03:48 PR https://github.com/assisrafael/agentic-software-factory/pull/108 (approved) merged into main on GitHub
- 2026-12-04 03:48 done: PR merged by the dispatcher
- 2026-12-04 03:48 removed worktree <worktree>

## Result

Added done_via (5 values) set by finish(), the journal result for non-repo tasks and the human-task paths, also on the done event; registered it in core and documented it in docs/TAXONOMY.md and FIELDS.md. Added 'dispatch history <task>' (src/history.ts) merging events.jsonl and Log lines oldest first. New tests in test/done-via.test.ts (each done_via value, history ordering); fixed a journal test that matched 'one' inside 'done_via'. lint, format:check, typecheck, test (467 pass), smoke and build:check pass; dist/ committed.

PR: https://github.com/assisrafael/agentic-software-factory/pull/108

## Review

### Round 1 (2026-12-04 03:48) - reviewer run c8cda893

- **info** `packages/core/src/tasks/fields.ts:225` Touches human-only paths (packages/core/src, docs/) as the builder logged; needed (the registry test fails on an unregistered field, taskfile touches lists docs/TAXONOMY.md). The owner reviews these in the PR.

- **nit** `packages/sf/src/history.ts:129` history() with no argument reports 'no task "undefined"' (String(ref)); a usage message like the 'task done' command has would be clearer.

- **nit** `packages/sf/src/pass.ts:87` merged_by_person is inferred: if the dispatcher merged a PR on GitHub but crashed before finish() in landPr, the next pass records merged_by_person. Rare; acceptable, but worth knowing.

**Verdict: approved** (62d5cd3)
